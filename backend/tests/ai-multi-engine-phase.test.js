"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { runBoundedPhase } = require("../src/modules/ai/generation/multi-engine-phase");
const { AppError } = require("../src/shared/utils/AppError");

test("a failed bounded phase reports the sections it could not deliver", async () => {
  const events = [];
  const phase = await runBoundedPhase({
    sections: ["references"],
    onEvent: (type, message) => events.push([type, message]),
    runPhase: async () => { throw new AppError("The edit plan could not be validated.", 422); },
  });
  assert.deepEqual(phase.groups, []);
  assert.equal(phase.failure.phase, "bounded_ops");
  assert.deepEqual(phase.failure.sections, ["references"]);
  assert.match(phase.failure.reason, /could not be validated/);
  assert.equal(events[0][0], "partial_result");
  assert.match(events[0][1], /still proposed for review/);
});

test("a genuine ambiguity still stops the request", async () => {
  const clarification = new AppError("Which conflicting requirement should take priority?", 422);
  clarification.requiresClarification = true;
  await assert.rejects(() => runBoundedPhase({
    sections: ["references"],
    onEvent: () => {},
    runPhase: async () => { throw clarification; },
  }), /take priority/);
});

test("a successful phase hands back its groups with no failure", async () => {
  const phase = await runBoundedPhase({ sections: ["references"], onEvent: () => {}, runPhase: async () => ({ groups: [{ id: "g1" }] }) });
  assert.deepEqual(phase.groups, [{ id: "g1" }]);
  assert.equal(phase.failure, null);
});

test("a phase that plans nothing for the sections it owns is reported, not treated as success", async () => {
  const events = [];
  const phase = await runBoundedPhase({
    sections: ["references"],
    onEvent: (type, message) => events.push([type, message]),
    runPhase: async () => ({ groups: [] }),
  });
  assert.deepEqual(phase.groups, []);
  assert.deepEqual(phase.failure.sections, ["references"]);
  assert.match(phase.failure.reason, /No edit could be planned/);
  assert.deepEqual(events.map(([type]) => type), ["partial_result"]);
});
