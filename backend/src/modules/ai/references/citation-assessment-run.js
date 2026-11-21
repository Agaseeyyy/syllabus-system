"use strict";

const { evaluateTopicEvidence, TOPIC_EVIDENCE_BATCH_SIZE } = require("./evaluate-topic-evidence");

const MAX_CITATION_ASSESSMENT_CALLS = 32;
const CITATION_ASSESSMENT_DURATION_MS = 4 * 60 * 1000;
const CITATION_ASSESSMENT_CALL_TIMEOUT_MS = 30000;
const MAX_CONCURRENT_CITATION_CALLS = 2;

// One request owns this allowance, including all plan loops, scoped rows,
// decomposition and explicitly selected general readings. No retries live here.
function createCitationAssessmentRun({ signal, maxCalls = MAX_CITATION_ASSESSMENT_CALLS,
  maxDurationMs = CITATION_ASSESSMENT_DURATION_MS, now = Date.now } = {}) {
  let startedAt = null;
  let calls = 0;
  let modelDurationMs = 0;
  let exhausted = false;
  let exhaustionReason = null;
  const pending = [];
  let inFlight = 0;
  let peakInFlight = 0;
  let scheduled = false;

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
    while (pending.length && inFlight < MAX_CONCURRENT_CITATION_CALLS) {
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
      const work = first.evidenceCase
        ? evaluateTopicEvidence(batch.map(item => item.evidenceCase), options => callWithinBudget(first.callModel, options), { termGate: false, scope: first.scope })
        : callWithinBudget(first.callModel, first.options);
      Promise.resolve(work).then(result => {
        signal?.throwIfAborted();
        if (first.evidenceCase) batch.forEach((item, index) => item.resolve(result[index]));
        else first.resolve(result);
      }).catch(error => {
        if (!first.evidenceCase) first.reject(error);
        else {
          const budgetExceeded = error?.reasonCode === "CITATION_ASSESSMENT_BUDGET_EXHAUSTED" ||
            (startedAt !== null && now() - startedAt >= maxDurationMs);
          for (const item of batch) {
            if (signal?.aborted) item.reject(signal.reason);
            else item.resolve({ verdict: "unavailable", reason: budgetExceeded ? "budget_exhausted" : "model_unavailable" });
          }
          if (!signal?.aborted && !budgetExceeded) console.warn("[ai/references] component batch unavailable:", error?.message);
        }
      }).finally(() => {
        inFlight--;
        if (pending.length) schedule();
      });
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
    get stats() { return { calls, maxCalls, maxDurationMs, exhausted, exhaustionReason, modelDurationMs, peakInFlight,
      elapsedMs: startedAt === null ? 0 : Math.max(0, now() - startedAt) }; },
  };
}

module.exports = { createCitationAssessmentRun, MAX_CITATION_ASSESSMENT_CALLS, CITATION_ASSESSMENT_DURATION_MS, MAX_CONCURRENT_CITATION_CALLS };
