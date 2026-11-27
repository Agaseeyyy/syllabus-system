"use strict";

// §150 — generated LP row with a blank required cell: one bounded repair re-ask
// and a field-specific, always-logged 422 when the cell stays blank. Offline:
// the model call is injected; the real guard and repair contract are exercised.

const test = require("node:test");
const assert = require("node:assert/strict");

const { verifyCoreCellOccupancy } = require("../src/modules/ai/generation/fresh-generation-proposal");
const {
  findBlankGeneratedCells, buildRepairRequest, applyRepairValues, repairBlankGeneratedCells,
} = require("../src/modules/ai/generation/blank-cell-repair");

const STRUCTURE = {
  variables: [],
  loops: [{ name: "learning_plan", valueSource: "user", semantic: { role: "learning_plan", confirmed: true },
    fields: [
      { name: "week", valueSource: "user", semantic: { role: "week_range", confirmed: true } },
      { name: "topic", valueSource: "user", semantic: { role: "learning_content", confirmed: true } },
      { name: "assessment_tasks", valueSource: "user", semantic: { role: "assessment_tasks", confirmed: true } },
      { name: "refs", valueSource: "user", semantic: { role: "references", confirmed: true } },
    ] }],
};
const BASELINE = [{ week: "", topic: "", assessment_tasks: "", refs: "" }];
const FIELDS = STRUCTURE.loops[0].fields;

function generatedWithBlankAssessment() {
  return {
    learning_plan: [
      { week: "", topic: "", assessment_tasks: "", refs: "" },
      { week: "Week 2", topic: "Databases", assessment_tasks: "", refs: "" },
    ],
  };
}

function occupancy(suggestion) {
  return verifyCoreCellOccupancy({ changes: suggestion.learning_plan, baselineRows: BASELINE,
    fields: FIELDS, referencesField: "refs", section: "Learning Plan" });
}

test("§150: a blank core cell on a generated row (index >= baseline) is the repair target", () => {
  const suggestion = generatedWithBlankAssessment();
  assert.deepEqual(findBlankGeneratedCells({ suggestion, structure: STRUCTURE, currentContents: { learning_plan: BASELINE } }),
    [{ section: "learning_plan", rowIndex: 1, field: "assessment_tasks" }]);
  const { prompt, zodSchema } = buildRepairRequest({ missing: [{ section: "learning_plan", rowIndex: 1, field: "assessment_tasks" }], suggestion });
  assert.match(prompt, /assessment_tasks/);
  assert.match(prompt, /rowIndex/);
  assert.ok(zodSchema.safeParse({ repairs: [{ section: "learning_plan", rowIndex: 1, field: "assessment_tasks", value: "Quiz" }] }).success);
  assert.equal(zodSchema.safeParse({ repairs: [{ section: "learning_plan", rowIndex: 1, field: "assessment_tasks", value: "" }] }).success, false);
});

test("§150: one bounded re-ask fills only the missing cell; re-validation passes", async () => {
  const suggestion = generatedWithBlankAssessment();
  let calls = 0;
  const events = [];
  const result = await repairBlankGeneratedCells({
    suggestion, structure: STRUCTURE, currentContents: { learning_plan: BASELINE },
    callModel: async () => { calls++; return { repairs: [{ section: "learning_plan", rowIndex: 1, field: "assessment_tasks", value: "Short quiz on normalization." }] }; },
    onEvent: (type, message) => events.push({ type, message }),
  });
  assert.equal(calls, 1, "exactly one re-ask");
  assert.deepEqual(result.applied, ["learning_plan\u00001\u0000assessment_tasks"]);
  assert.equal(result.unresolved.length, 0);
  assert.equal(result.suggestion.learning_plan[0].assessment_tasks, "", "the baseline row is untouched");
  assert.equal(occupancy(result.suggestion)[1].assessment_tasks, "Short quiz on normalization.");
  assert.ok(events.some(event => event.type === "repaired"));
});

test("§150: an incomplete repair leaves the cell blank and the guard returns a named 422", async () => {
  const suggestion = generatedWithBlankAssessment();
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = message => warnings.push(String(message));
  try {
    const result = await repairBlankGeneratedCells({
      suggestion, structure: STRUCTURE, currentContents: { learning_plan: BASELINE },
      callModel: async () => ({ repairs: [{ section: "learning_plan", rowIndex: 1, field: "assessment_tasks", value: "   " }] }),
    });
    assert.equal(result.unresolved.length, 1, "a blank repair value is not accepted");
    assert.throws(() => occupancy(result.suggestion), error => {
      assert.equal(error.status, 422);
      assert.equal(error.reasonCode, "EMPTY_GENERATED_CELL");
      assert.deepEqual(error.data, { section: "Learning Plan", rowIndex: 1, field: "assessment_tasks" });
      assert.match(error.message, /Learning Plan row 2/);
      assert.match(error.message, /assessment_tasks/);
      return true;
    });
    assert.ok(warnings.some(message => /Learning Plan row 2 has an empty required cell "assessment_tasks"/.test(message)),
      "the 422 is logged always");
  } finally {
    console.warn = originalWarn;
  }
});

test("§150: populated-baseline repair still repairs from the saved row, never from the model", () => {
  const changes = [{ week: "", topic: "", assessment_tasks: "", refs: "" }];
  const baseline = [{ week: "Week 1", topic: "Orientation", assessment_tasks: "Saved quiz", refs: "" }];
  const repaired = verifyCoreCellOccupancy({ changes, baselineRows: baseline, fields: FIELDS,
    referencesField: "refs", section: "Learning Plan" });
  assert.equal(repaired[0].assessment_tasks, "Saved quiz");
  assert.deepEqual(findBlankGeneratedCells({ suggestion: { learning_plan: changes }, structure: STRUCTURE, currentContents: { learning_plan: baseline } }), [],
    "index 0 has a saved baseline, so it is not a generated-row repair target");
});

test("§150: applyRepairValues ignores off-target and extra repairs", () => {
  const suggestion = generatedWithBlankAssessment();
  const missing = findBlankGeneratedCells({ suggestion, structure: STRUCTURE, currentContents: { learning_plan: BASELINE } });
  const result = applyRepairValues({ suggestion, missing, repairs: [
    { section: "other", rowIndex: 1, field: "assessment_tasks", value: "wrong section" },
    { section: "learning_plan", rowIndex: 0, field: "assessment_tasks", value: "wrong row" },
    { section: "learning_plan", rowIndex: 1, field: "refs", value: "wrong field" },
    { section: "learning_plan", rowIndex: 1, field: "assessment_tasks", value: "On-target answer" },
  ] });
  assert.deepEqual(result.applied, ["learning_plan\u00001\u0000assessment_tasks"]);
  assert.equal(result.unresolved.length, 0);
  assert.equal(result.suggestion.learning_plan[1].assessment_tasks, "On-target answer");
  assert.equal(result.suggestion.learning_plan[1].refs, "");
});
