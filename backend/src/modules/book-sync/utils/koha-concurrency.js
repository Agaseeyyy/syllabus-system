// Adaptive concurrency gate for Koha MARC fetches (AIMD: additive increase,
// multiplicative decrease). The Koha server degrades under sustained load —
// it drops connections around 6 concurrent requests — but idle periods can
// handle much more. Start optimistic at the max, halve on each fetch failure
// down to a floor, and step back up after a streak of clean successes.
const {
  KOHA_CONCURRENCY_MAX,
  KOHA_CONCURRENCY_MIN,
  KOHA_CONCURRENCY_STEP_UP_AFTER,
} = require("./constants");

/**
 * @param {{max?: number, min?: number, stepUpAfter?: number}} [opts]
 * @returns {{limit: () => number, acquire: () => Promise<void>, release: (outcome: "ok"|"fail") => void}}
 */
function createAdaptiveConcurrencyGate({
  max = KOHA_CONCURRENCY_MAX,
  min = KOHA_CONCURRENCY_MIN,
  stepUpAfter = KOHA_CONCURRENCY_STEP_UP_AFTER,
} = {}) {
  let limit = max;
  let inFlight = 0;
  let successStreak = 0;
  const waiters = [];

  // Admit queued tasks while slots are open. Halving the limit never revives
  // a pump (inFlight only shrinks on release), so pump there.
  function pump() {
    while (waiters.length > 0 && inFlight < limit) {
      inFlight += 1;
      waiters.shift()();
    }
  }

  async function acquire() {
    if (inFlight < limit) {
      inFlight += 1;
      return;
    }
    await new Promise((resolve) => waiters.push(resolve));
  }

  function release(outcome) {
    inFlight -= 1;
    if (outcome === "fail") {
      successStreak = 0;
      const degraded = Math.max(min, Math.floor(limit / 2));
      if (degraded < limit) {
        console.warn(`[bookSync] Koha concurrency degraded: ${limit} -> ${degraded}`);
        limit = degraded;
      }
    } else {
      successStreak += 1;
      if (successStreak >= stepUpAfter && limit < max) {
        limit += 1;
        successStreak = 0;
        console.log(`[bookSync] Koha concurrency upgraded: ${limit - 1} -> ${limit}`);
      }
    }
    pump();
  }

  return { limit: () => limit, acquire, release };
}

module.exports = { createAdaptiveConcurrencyGate };
