"use strict";

// §138 Phase 1 — cheap, best-effort phase timing for every generation route.
// Emits the existing `phase_timing` event vocabulary; the job controller maps
// it onto the additive jobStore `phases[]` contract. No verdict, ordering,
// prompt or cap changes; every emission is swallowed on failure.

function createPhaseTimer(onEvent, route = "full") {
  const started = new Map();
  const emit = (phase, ms, startedAt, endedAt, units) => {
    try {
      onEvent?.("phase_timing", {
        route,
        phase,
        ms,
        startedAt: new Date(startedAt).toISOString(),
        endedAt: new Date(endedAt).toISOString(),
        ...(units == null ? {} : { units }),
      });
    } catch (_) {}
  };
  return {
    start(phase) {
      if (!started.has(phase)) started.set(phase, Date.now());
    },
    end(phase, units) {
      const from = started.get(phase);
      if (from === undefined) return 0;
      started.delete(phase);
      const to = Date.now();
      const ms = Math.max(0, to - from);
      emit(phase, ms, from, to, units);
      return ms;
    },
    // Emit an already-measured span (used for phases whose start predates the
    // timer, e.g. plan/scope work before the route is known).
    mark(phase, ms, units) {
      const to = Date.now();
      const elapsed = Math.max(0, Number(ms) || 0);
      emit(phase, elapsed, to - elapsed, to, units);
      return elapsed;
    },
  };
}

module.exports = { createPhaseTimer };
