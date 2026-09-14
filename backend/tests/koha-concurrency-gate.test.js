"use strict";

// Unit tests for the AIMD concurrency gate used by the Koha MARC fetch pool.
// Run: node --test tests/koha-concurrency-gate.test.js

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createAdaptiveConcurrencyGate,
} = require("../src/modules/book-sync/utils/koha-concurrency");

// Quiet the gate's degrade/upgrade console noise during tests.
function withMutedConsole(fn) {
  const warn = console.warn;
  const log = console.log;
  console.warn = () => {};
  console.log = () => {};
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      console.warn = warn;
      console.log = log;
    });
}

test("starts at max and enforces the in-flight limit", async () => {
  const gate = createAdaptiveConcurrencyGate({ max: 10, min: 3, stepUpAfter: 25 });
  assert.equal(gate.limit(), 10);

  let inFlight = 0;
  let peak = 0;
  await withMutedConsole(async () => {
    const tasks = Array.from({ length: 20 }, async () => {
      await gate.acquire();
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
      gate.release("ok");
    });
    await Promise.all(tasks);
  });
  assert.equal(peak, 10, "never more than 10 concurrent");
  assert.equal(inFlight, 0, "all slots released");
});

test("halves the limit on failure, floors at min, resets streak on success", async () => {
  const gate = createAdaptiveConcurrencyGate({ max: 10, min: 3, stepUpAfter: 4 });
  await withMutedConsole(async () => {
    await gate.acquire();
    gate.release("fail"); // 10 -> 5
    assert.equal(gate.limit(), 5);
    await gate.acquire();
    gate.release("fail"); // 5 -> 3 (floor)
    assert.equal(gate.limit(), 3);
    await gate.acquire();
    gate.release("fail"); // already at floor
    assert.equal(gate.limit(), 3);

    // Successes reset the streak: 3 successes then a failure must not
    // upgrade, and the 4th success restarts counting from zero.
    for (let i = 0; i < 3; i++) {
      await gate.acquire();
      gate.release("ok");
    }
    await gate.acquire();
    gate.release("fail");
    assert.equal(gate.limit(), 3);
  });
});

test("steps up by one after a clean success streak, capped at max", async () => {
  const gate = createAdaptiveConcurrencyGate({ max: 10, min: 3, stepUpAfter: 4 });
  await withMutedConsole(async () => {
    await gate.acquire();
    gate.release("fail"); // 10 -> 5
    assert.equal(gate.limit(), 5);

    // 4 clean successes -> +1, streak resets and counting restarts.
    for (let i = 0; i < 4; i++) {
      await gate.acquire();
      gate.release("ok");
    }
    assert.equal(gate.limit(), 6);

    // Back to max, then keep releasing "ok" — must not overshoot.
    for (let i = 0; i < 8 * 4; i++) {
      await gate.acquire();
      gate.release("ok");
    }
    assert.equal(gate.limit(), 10);
  });
});

test("a fail below in-flight halving does not wake extra slots", async () => {
  // Hold 10 slots, then degrade to 5: the 10 already-acquired holders still
  // each release, but no *new* acquire resolves while inFlight >= new limit.
  const gate = createAdaptiveConcurrencyGate({ max: 10, min: 3, stepUpAfter: 25 });
  await withMutedConsole(async () => {
    for (let i = 0; i < 10; i++) await gate.acquire();
    gate.release("fail"); // 9 in flight, limit 5
    assert.equal(gate.limit(), 5);

    let admitted = false;
    const extra = gate.acquire().then(() => {
      admitted = true;
    });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(admitted, false, "must queue while inFlight exceeds the new limit");

    // Drain the holders until one slot opens below the new limit.
    for (let i = 0; i < 8; i++) gate.release("ok"); // inFlight 1
    await extra;
    assert.equal(admitted, true);
    gate.release("ok");
  });
});
