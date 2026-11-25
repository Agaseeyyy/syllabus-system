"use strict";

// §138 Phase 2 — shared bounded-concurrency section executor.
//
// Contract (design §138 B1):
//   runSectionPasses(passes, { concurrency, onProgress, onEvent, onSettle,
//     signal, settle, parallelStrike, degradeOnTtfb, retryBackoffMs, route })
//   passes: [{ id, label, run: () => Promise<value>, deps?: string[] }]
//   returns: [{ id, status: "fulfilled"|"rejected", value?, reason?, ms, index }]
//            in INPUT order.
//
// Invariants:
//  - bounded worker pool; results are assembled by input index, never by
//    completion order, so proposal/review ordering stays deterministic;
//  - all-settled by default: one section failing never cancels its siblings;
//  - a rate-limit / timeout gets exactly one backoff retry, and permanently
//    degrades the remaining queue to one slot at a time. No section is dropped:
//    a still-failing pass is reported as `rejected`, never silently omitted;
//  - concurrency=1 is byte-inert legacy sequential: no retry, no strike, no
//    global TTFB override (the caller does not set one on this path);
//  - passes receive no injected shared state. Any context snapshot, tool
//    budget or collector is built by the caller per pass.

const { isProviderBusyError, sleep } = require("../llm/retry");

const SECTION_CONCURRENCY_DEFAULT = 2;
const SECTION_CONCURRENCY_MIN = 1;
const SECTION_CONCURRENCY_MAX = 3;
const SECTION_RETRY_BACKOFF_MS_RAW = Number(process.env.AI_SECTION_RETRY_BACKOFF_MS);
const SECTION_RETRY_BACKOFF_MS = Number.isFinite(SECTION_RETRY_BACKOFF_MS_RAW) && SECTION_RETRY_BACKOFF_MS_RAW >= 0
  ? SECTION_RETRY_BACKOFF_MS_RAW : 250;
const TTFB_PATTERN = /LLM TTFB timeout/i;

function normalizeSectionConcurrency(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= SECTION_CONCURRENCY_MIN && n <= SECTION_CONCURRENCY_MAX
    ? n : SECTION_CONCURRENCY_DEFAULT;
}
function sectionConcurrency(envValue = process.env.AI_SECTION_CONCURRENCY) {
  if (envValue === undefined || envValue === null || envValue === "") return SECTION_CONCURRENCY_DEFAULT;
  return normalizeSectionConcurrency(envValue);
}
// §138 Phase 2: split is OFF in code until the A/B verification decides.
function sectionSplitEnabled(envValue = process.env.AI_SECTION_SPLIT) {
  return typeof envValue === "string" && /^(?:1|true|yes|on)$/i.test(envValue.trim());
}

function isRateLimit(error) {
  if (isProviderBusyError(error)) return true;
  const status = error?.statusCode ?? error?.status;
  return status === 429 || /429|rate.?limit|too many requests/i.test(String(error?.message ?? ""));
}
function isTimeout(error, ttfbPattern) {
  const text = String(error?.message ?? "");
  return error?.name === "TimeoutError" || error?.name === "AbortError" ||
    ttfbPattern.test(text) || /timed?\s*out/i.test(text);
}

// Dynamic slot gate: workers hold a slot while a pass runs. When a 429/TTFB
// flips the strike, the cap drops to 1; already-running passes finish, but no
// new pair starts. Hand-off keeps the active count exact under degradation.
function createSlotGate(initialLimit) {
  let active = 0;
  let max = initialLimit;
  const waiting = [];
  const acquire = (signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    if (active < max) { active++; resolve(); return; }
    const waiter = { resolve, reject, signal, onAbort: null };
    waiter.onAbort = () => {
      const index = waiting.indexOf(waiter);
      if (index >= 0) { waiting.splice(index, 1); reject(signal.reason); }
    };
    waiter.signal?.addEventListener("abort", waiter.onAbort, { once: true });
    waiting.push(waiter);
  });
  const release = () => {
    while (waiting.length > 0) {
      const waiter = waiting.shift();
      waiter.signal?.removeEventListener("abort", waiter.onAbort);
      if (waiter.signal?.aborted) continue;
      waiter.resolve(); // the released slot is handed straight to this waiter
      return;
    }
    active--;
  };
  const setLimit = (next) => {
    max = Math.max(1, Math.min(next, initialLimit));
    while (waiting.length > 0 && active < max) {
      const waiter = waiting.shift();
      waiter.signal?.removeEventListener("abort", waiter.onAbort);
      if (waiter.signal?.aborted) continue;
      active++;
      waiter.resolve();
    }
  };
  return { acquire, release, setLimit, stats: () => ({ active, max }) };
}

/**
 * Run independent section passes with a bounded worker pool.
 * @param {Array<{id: string, label?: string, run: Function, deps?: string[]}>} passes
 * @param {object} [options]
 * @param {number} [options.concurrency] - 1..3; 1 = legacy sequential
 * @param {Function} [options.onProgress] - receives a section progress entry
 * @param {Function} [options.onEvent] - (type, payload) pipeline event sink
 * @param {Function} [options.onSettle] - receives each entry in COMPLETION order
 * @param {AbortSignal} [options.signal]
 * @param {"all"|"fail-fast"} [options.settle]
 * @param {{hit: boolean}} [options.parallelStrike] - shared TTFB degrade flag
 * @param {boolean} [options.degradeOnTtfb] - enable 429/TTFB degrade (parallel only)
 * @param {number} [options.retryBackoffMs] - one 429/timeout backoff (0 = immediate)
 * @param {string} [options.route] - phase_timing route tag
 * @returns {Promise<Array<{id: string, index: number, status: string, value?: any, reason?: any, ms: number}>>}
 */
async function runSectionPasses(passes, options = {}) {
  const {
    concurrency = sectionConcurrency(),
    onProgress,
    onEvent,
    onSettle,
    signal,
    settle = "all",
    parallelStrike = null,
    degradeOnTtfb = false,
    retryBackoffMs = SECTION_RETRY_BACKOFF_MS,
    route = "section",
    ttfbPattern = TTFB_PATTERN,
  } = options;
  const limit = normalizeSectionConcurrency(concurrency);
  const list = Array.isArray(passes) ? passes : [];
  const total = list.length;
  const results = new Array(total);
  const gate = createSlotGate(limit);
  const settledIds = new Set();
  const done = new Set();
  let degraded = false;
  let failFast = false;

  const emit = (type, payload) => { try { onEvent?.(type, payload); } catch (_) {} };
  const progress = (entry) => { try { onProgress?.(entry); } catch (_) {} };
  const degrade = (reason, id) => {
    if (degraded) return;
    degraded = true;
    gate.setLimit(1);
    if (parallelStrike) parallelStrike.hit = true;
    const message = `Section concurrency degraded to sequential after ${reason} on ${id ?? "a section"}.`;
    console.warn(`[ai/section-passes] parallelStrike: ${message}`);
    emit("parallel_strike", message);
  };

  const nextIndex = () => {
    for (let i = 0; i < total; i++) {
      if (done.has(i)) continue;
      const deps = Array.isArray(list[i]?.deps) ? list[i].deps : [];
      if (deps.every(dep => settledIds.has(dep))) return i;
    }
    return -1;
  };

  const worker = async () => {
    while (true) {
      signal?.throwIfAborted();
      if (settle === "fail-fast" && failFast) return;
      const index = nextIndex();
      if (index === -1) return;
      done.add(index);
      await gate.acquire(signal);
      try {
        signal?.throwIfAborted();
        const pass = list[index] ?? {};
        const id = pass.id ?? String(index);
        const label = pass.label ?? id;
        const startedAt = Date.now();
        progress({ type: "section_start", id, label, index, total, startedAt });
        let outcome;
        let attempt = 0;
        while (true) {
          try {
            outcome = { status: "fulfilled", value: await pass.run() };
            break;
          } catch (error) {
            signal?.throwIfAborted();
            const rateLimited = isRateLimit(error);
            const timedOut = isTimeout(error, ttfbPattern);
            const retryable = degradeOnTtfb && limit > 1 && attempt === 0 && (rateLimited || timedOut);
            if (retryable) {
              attempt++;
              degrade(rateLimited ? "rate_limit" : "timeout", id);
              const backoff = Number(retryBackoffMs) > 0 ? Number(retryBackoffMs) : 0;
              if (backoff > 0) await sleep(backoff);
              continue;
            }
            if (timedOut && parallelStrike && limit > 1) parallelStrike.hit = true;
            outcome = { status: "rejected", reason: error };
            break;
          }
        }
        const endedAt = Date.now();
        const ms = Math.max(0, endedAt - startedAt);
        results[index] = { id, index, status: outcome.status, ms,
          ...(outcome.status === "fulfilled" ? { value: outcome.value } : { reason: outcome.reason }) };
        settledIds.add(id);
        const entry = { type: "section_done", id, label, index, total, status: outcome.status,
          startedAt, endedAt, ms, ...(outcome.status === "fulfilled" ? { value: outcome.value } : { reason: outcome.reason }) };
        progress(entry);
        emit("phase_timing", {
          route,
          phase: `section.${id}`,
          ms,
          startedAt: new Date(startedAt).toISOString(),
          endedAt: new Date(endedAt).toISOString(),
          status: outcome.status,
        });
        try { onSettle?.(entry); } catch (_) {}
        if (outcome.status === "rejected" && settle === "fail-fast") failFast = true;
      } finally {
        gate.release();
      }
    }
  };

  await Promise.all(Array.from({ length: limit }, worker));

  // A fail-fast sibling never leaves a hole: unstarted passes are reported,
  // not dropped, so callers can always iterate the full input-ordered array.
  for (let i = 0; i < total; i++) {
    if (results[i] === undefined) {
      results[i] = { id: list[i]?.id ?? String(i), index: i, status: "rejected", ms: 0,
        reason: new Error("Section pass was not started because settle=fail-fast was triggered.") };
    }
  }
  return results;
}

module.exports = {
  runSectionPasses,
  sectionConcurrency,
  normalizeSectionConcurrency,
  sectionSplitEnabled,
  SECTION_CONCURRENCY_DEFAULT,
  SECTION_CONCURRENCY_MIN,
  SECTION_CONCURRENCY_MAX,
};
