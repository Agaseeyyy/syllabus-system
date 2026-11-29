"use strict";

const { evaluateTopicEvidence, TOPIC_EVIDENCE_BATCH_SIZE } = require("./evaluate-topic-evidence");

const MAX_CITATION_ASSESSMENT_CALLS = 32;
const CITATION_ASSESSMENT_DURATION_MS = 4 * 60 * 1000;
const CITATION_ASSESSMENT_CALL_TIMEOUT_MS = 30000;

// §138 Phase 1 — bounded judge concurrency. Default 3, allowed 1..4; 1 is the
// legacy fully-sequential scheduler. The 32-call / 4-minute allowance is
// reserved atomically in callWithinBudget and is independent of this ceiling.
const JUDGE_CONCURRENCY_DEFAULT = 3;
const JUDGE_CONCURRENCY_MIN = 1;
const JUDGE_CONCURRENCY_MAX = 4;
const JUDGE_RETRY_BACKOFF_RAW = Number(process.env.AI_JUDGE_RETRY_BACKOFF_MS);
const JUDGE_RETRY_BACKOFF_MS = Number.isFinite(JUDGE_RETRY_BACKOFF_RAW) && JUDGE_RETRY_BACKOFF_RAW >= 0 ? JUDGE_RETRY_BACKOFF_RAW : 250;

function normalizeJudgeConcurrency(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= JUDGE_CONCURRENCY_MIN && n <= JUDGE_CONCURRENCY_MAX ? n : JUDGE_CONCURRENCY_DEFAULT;
}
function judgeConcurrency(envValue = process.env.AI_JUDGE_CONCURRENCY) {
  if (envValue === undefined || envValue === null || envValue === "") return JUDGE_CONCURRENCY_DEFAULT;
  return normalizeJudgeConcurrency(envValue);
}
// Backwards-compatible export for callers/tests that used the fixed constant.
const MAX_CONCURRENT_CITATION_CALLS = judgeConcurrency();

function isRateLimitError(error) {
  if (!error) return false;
  return error.status === 429 || error.statusCode === 429 || (/429|rate.?limit/i).test(String(error.message ?? ""));
}
function isTimeoutError(error) {
  if (!error) return false;
  return error.name === "TimeoutError" || error.name === "AbortError" ||
    (/timeout|timed out/i).test(String(error.message ?? ""));
}

// One request owns this allowance, including all plan loops, scoped rows,
// decomposition and explicitly selected general readings. No retries live here.
function createCitationAssessmentRun({ signal, maxCalls = MAX_CITATION_ASSESSMENT_CALLS,
  maxDurationMs = CITATION_ASSESSMENT_DURATION_MS, now = Date.now,
  concurrency = judgeConcurrency(), retryBackoffMs = JUDGE_RETRY_BACKOFF_MS } = {}) {
  const concurrencyLimit = normalizeJudgeConcurrency(concurrency);
  const backoffMs = Number.isFinite(Number(retryBackoffMs)) && Number(retryBackoffMs) >= 0 ? Number(retryBackoffMs) : JUDGE_RETRY_BACKOFF_MS;
  let startedAt = null;
  let calls = 0;
  let modelDurationMs = 0;
  let exhausted = false;
  let exhaustionReason = null;
  const pending = [];
  let inFlight = 0;
  let peakInFlight = 0;
  let scheduled = false;
  // A 429/timeout flips this to degrade the remaining work to one slot at a
  // time; a single 429 batch also gets one backoff retry. No week is dropped:
  // the existing honest decision contract resolves every queued item.
  let degraded = false;

  const logTiming = () => {
    try {
      console.warn(`[ai/timing] phase=judge calls=${calls}/${maxCalls} elapsedMs=${Math.max(0, now() - (startedAt ?? now()))} ` +
        `modelDurationMs=${modelDurationMs} peakInFlight=${peakInFlight} concurrency=${concurrencyLimit}${degraded ? " degraded=true" : ""}`);
    } catch (_) {}
  };

  const callWithinBudget = async (callModel, options) => {
    signal?.throwIfAborted();
    options.signal?.throwIfAborted();
    startedAt ??= now();
    const remainingMs = maxDurationMs - (now() - startedAt);
    if (exhausted || calls >= maxCalls || remainingMs <= 0) {
      exhausted = true;
      exhaustionReason ??= remainingMs <= 0 ? "time_limit" : "call_limit";
      const error = new Error("Citation assessment budget exhausted. Unassessed components require review.");
      error.reasonCode = "CITATION_ASSESSMENT_BUDGET_EXHAUSTED";
      logTiming();
      throw error;
    }
    calls++;
    const modelStartedAt = now();
    const callSignal = AbortSignal.any([signal, options.signal,
      AbortSignal.timeout(Math.min(CITATION_ASSESSMENT_CALL_TIMEOUT_MS, Math.ceil(remainingMs)))].filter(Boolean));
    let onAbort;
    try {
      // Bound the caller even if a model adapter fails to settle after abort.
      const result = await Promise.race([
        Promise.resolve().then(() => { callSignal.throwIfAborted(); return callModel({ ...options, signal: callSignal }); }),
        new Promise((_, reject) => {
          onAbort = () => reject(callSignal.reason);
          callSignal.addEventListener("abort", onAbort, { once: true });
          if (callSignal.aborted) onAbort();
        }),
      ]);
      signal?.throwIfAborted();
      callSignal.throwIfAborted();
      return result;
    } finally {
      modelDurationMs += Math.max(0, now() - modelStartedAt);
      callSignal.removeEventListener("abort", onAbort);
      if (now() - startedAt >= maxDurationMs) {
        exhausted = true;
        exhaustionReason = "time_limit";
        logTiming();
      }
    }
  };

  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(flush);
  };

  const flush = () => {
    scheduled = false;
    if (signal?.aborted) {
      for (const item of pending.splice(0)) item.reject(signal.reason);
    }
    // Direct judgments and batches share these slots and the same atomic call
    // reservation. Separate batches retain their own IDs and result ordering.
    // Results are assembled into `batch` input order via forEach below, so
    // completion order never changes mapping order.
    const slotLimit = degraded ? 1 : concurrencyLimit;
    while (pending.length && inFlight < slotLimit) {
      const first = pending.shift();
      const batch = [first];
      if (first.evidenceCase) {
        while (batch.length < TOPIC_EVIDENCE_BATCH_SIZE && pending[0]?.evidenceCase && pending[0].callModel === first.callModel &&
          pending[0].scope === first.scope) {
          batch.push(pending.shift());
        }
      }
      inFlight++;
      peakInFlight = Math.max(peakInFlight, inFlight);

      const finish = () => {
        inFlight--;
        if (pending.length) schedule();
      };
      const settleAbort = () => {
        for (const item of batch) item.reject(signal?.reason ?? new Error("Generation aborted."));
        finish();
      };
      const resolveUnavailable = (error, budgetExceeded) => {
        if (!first.evidenceCase) first.reject(error);
        else {
          for (const item of batch) {
            item.resolve({ verdict: "unavailable", reason: budgetExceeded ? "budget_exhausted" : "model_unavailable" });
          }
          if (!budgetExceeded) console.warn("[ai/references] component batch unavailable:", error?.message);
        }
        finish();
      };
      const handleError = (error, isRetry) => {
        if (signal?.aborted) { settleAbort(); return; }
        const budgetExceeded = error?.reasonCode === "CITATION_ASSESSMENT_BUDGET_EXHAUSTED" ||
          (startedAt !== null && now() - startedAt >= maxDurationMs);
        const rateLimited = isRateLimitError(error);
        if (rateLimited || isTimeoutError(error)) degraded = true;
        if (!isRetry && !budgetExceeded && rateLimited) {
          // A zero backoff keeps the retry inside the same microtask chain, so
          // an offline/test scheduler never depends on an unref'd timer.
          if (backoffMs === 0) attempt(true);
          else {
            const timer = setTimeout(() => {
              if (signal?.aborted) { settleAbort(); return; }
              attempt(true);
            }, backoffMs);
            if (timer.unref) timer.unref();
          }
          return;
        }
        if (budgetExceeded) logTiming();
        resolveUnavailable(error, budgetExceeded);
      };
      const attempt = (isRetry) => {
        let work;
        try {
          work = first.evidenceCase
            ? evaluateTopicEvidence(batch.map(item => item.evidenceCase), options => callWithinBudget(first.callModel, options), { termGate: false, scope: first.scope })
            : callWithinBudget(first.callModel, first.options);
        } catch (error) {
          handleError(error, isRetry);
          return;
        }
        Promise.resolve(work).then(result => {
          if (signal?.aborted) { settleAbort(); return; }
          if (first.evidenceCase) batch.forEach((item, index) => item.resolve(result[index]));
          else first.resolve(result);
          finish();
        }).catch(error => handleError(error, isRetry));
      };

      attempt(false);
    }
    if (!pending.length) signal?.removeEventListener("abort", schedule);
  };

  return {
    async runModel(callModel, options) {
      signal?.throwIfAborted();
      return new Promise((resolve, reject) => {
        pending.push({ callModel, options, resolve, reject });
        signal?.addEventListener("abort", schedule, { once: true });
        schedule();
      });
    },
    decisionCache: new Map(),
    selectionDecisions: [],
    assess(evidenceCase, callModel, { scope = "component" } = {}) {
      signal?.throwIfAborted();
      return new Promise((resolve, reject) => {
        pending.push({ evidenceCase, callModel, scope, resolve, reject });
        signal?.addEventListener("abort", schedule, { once: true });
        schedule();
      });
    },
    get stats() { return { calls, maxCalls, maxDurationMs, exhausted, exhaustionReason, modelDurationMs, peakInFlight, concurrency: concurrencyLimit, degraded,
      elapsedMs: startedAt === null ? 0 : Math.max(0, now() - startedAt) }; },
  };
}

module.exports = { createCitationAssessmentRun, MAX_CITATION_ASSESSMENT_CALLS, CITATION_ASSESSMENT_DURATION_MS,
  MAX_CONCURRENT_CITATION_CALLS, judgeConcurrency, normalizeJudgeConcurrency };
