"use strict";

// §150 — generated LP row with a blank required cell: one bounded repair re-ask
// and a field-specific, always-logged 422 when the cell stays blank. Offline:
// the model call is injected; the real guard and repair contract are exercised.

const test = require("node:test");
const assert = require("node:assert/strict");
const { z } = require("zod");

const { verifyCoreCellOccupancy } = require("../src/modules/ai/generation/fresh-generation-proposal");
const { buildZodSchema } = require("../src/modules/templates");
const { parseAndValidate } = require("../src/modules/ai/llm/parse-validate");
const {
  findBlankGeneratedCells, buildRepairRequest, applyRepairValues, repairBlankGeneratedCells,
  normalizeRepairEntries, REPAIR_SCHEMA,
} = require("../src/modules/ai/generation/blank-cell-repair");
const { applyProposalGroupsToSuggestion, guardRegeneratedLearningPlanCells } = require("../src/modules/ai/ai.service");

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

// Mirrors the live targeted Learning Plan shape: row 3 (index 2) is generated
// past a two-row saved baseline and the model omitted desired_learning_outcomes.
const DLO_STRUCTURE = {
  variables: [],
  loops: [{ name: "learning_plan", valueSource: "user", semantic: { role: "learning_plan", confirmed: true },
    fields: [
      { name: "week", valueSource: "user", semantic: { role: "week_range", confirmed: true } },
      { name: "topic", valueSource: "user", semantic: { role: "learning_content", confirmed: true } },
      { name: "desired_learning_outcomes", valueSource: "user" },
      { name: "assessment_tasks", valueSource: "user", semantic: { role: "assessment_tasks", confirmed: true } },
      { name: "refs", valueSource: "user", semantic: { role: "references", confirmed: true } },
    ] }],
};
const DLO_BASELINE = [
  { week: "Week 1", topic: "Orientation", desired_learning_outcomes: "Saved outcome.", assessment_tasks: "Saved quiz", refs: "" },
  { week: "Week 2", topic: "Databases", desired_learning_outcomes: "Saved outcome.", assessment_tasks: "Saved quiz", refs: "" },
];

function generatedWithBlankOutcomes() {
  return {
    learning_plan: [
      ...DLO_BASELINE.map(row => ({ ...row })),
      { week: "Week 3", topic: "Normalization", desired_learning_outcomes: "", assessment_tasks: "Quiz", refs: "" },
    ],
  };
}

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
  assert.ok(prompt.includes('{"repairs":'), "the wrapped output shape is explicit");
  assert.ok(zodSchema.safeParse({ repairs: [{ section: "learning_plan", rowIndex: 1, field: "assessment_tasks", value: "Quiz" }] }).success);
  assert.equal(zodSchema.safeParse({ repairs: [{ section: "learning_plan", rowIndex: 1, field: "assessment_tasks", value: "" }] }).success, false);
});

test("§150: the repair prompt shows the exact wrapper shape", () => {
  const { prompt } = buildRepairRequest({
    missing: [{ section: "learning_plan", rowIndex: 2, field: "desired_learning_outcomes" }],
    suggestion: generatedWithBlankOutcomes(),
  });
  assert.ok(prompt.includes(
    '{"repairs":[{"section":"learning_plan","rowIndex":2,"field":"desired_learning_outcomes","value":"<non-empty text>"}]}',
  ));
  assert.match(prompt, /bare array/i);
});

test("§150: REPAIR_SCHEMA accepts wrapped, bare-array, and single-entry repairs; rejects blank values", () => {
  const entry = { section: "learning_plan", rowIndex: 2, field: "desired_learning_outcomes", value: "Apply normalization." };
  assert.deepEqual(REPAIR_SCHEMA.parse({ repairs: [entry] }), { repairs: [entry] });
  assert.deepEqual(REPAIR_SCHEMA.parse([entry]), [entry]);
  assert.deepEqual(REPAIR_SCHEMA.parse(entry), entry);
  assert.equal(REPAIR_SCHEMA.safeParse({ repairs: [{ ...entry, value: "" }] }).success, false);
  assert.equal(REPAIR_SCHEMA.safeParse([{ ...entry, value: "" }]).success, false);
  assert.equal(REPAIR_SCHEMA.safeParse({ ...entry, value: "" }).success, false);
  assert.equal(REPAIR_SCHEMA.safeParse([{ ...entry, rowIndex: -1 }]).success, false);
  const jsonSchema = z.toJSONSchema(REPAIR_SCHEMA, { unrepresentable: "any" });
  assert.equal(jsonSchema.anyOf?.length, 3, "the JSON schema stays representable as a union");
});

test("§150: normalizeRepairEntries accepts wrapped, bare-array, and single-entry responses", () => {
  const entry = { section: "learning_plan", rowIndex: 2, field: "desired_learning_outcomes", value: "Apply normalization." };
  assert.deepEqual(normalizeRepairEntries({ repairs: [entry] }), [entry]);
  assert.deepEqual(normalizeRepairEntries([entry]), [entry]);
  assert.deepEqual(normalizeRepairEntries(entry), [entry]);
  assert.deepEqual(normalizeRepairEntries({ repairs: undefined }), []);
  assert.deepEqual(normalizeRepairEntries(null), []);
});

test("§150: a bare-array re-ask fills the missing desired_learning_outcomes cell", async () => {
  const suggestion = generatedWithBlankOutcomes();
  const prompts = [];
  let calls = 0;
  const result = await repairBlankGeneratedCells({
    suggestion, structure: DLO_STRUCTURE, currentContents: { learning_plan: DLO_BASELINE },
    callModel: async ({ syllabusPrompt }) => {
      calls++;
      prompts.push(syllabusPrompt);
      return [{ section: "learning_plan", rowIndex: 2, field: "desired_learning_outcomes", value: "Apply normalization to remove redundancy." }];
    },
  });
  assert.equal(calls, 1, "exactly one re-ask");
  assert.deepEqual(result.missing, [{ section: "learning_plan", rowIndex: 2, field: "desired_learning_outcomes" }]);
  assert.deepEqual(result.unresolved, []);
  assert.deepEqual(result.applied, ["learning_plan\u00002\u0000desired_learning_outcomes"]);
  assert.equal(result.suggestion.learning_plan[2].desired_learning_outcomes, "Apply normalization to remove redundancy.");
  assert.ok(prompts[0].includes('{"repairs":'), "the re-ask shows the wrapper shape");
  const repaired = verifyCoreCellOccupancy({
    changes: result.suggestion.learning_plan, baselineRows: DLO_BASELINE,
    fields: DLO_STRUCTURE.loops[0].fields, referencesField: "refs", section: "Learning Plan",
  });
  assert.equal(repaired[2].desired_learning_outcomes, "Apply normalization to remove redundancy.");
  assert.equal(repaired[0].desired_learning_outcomes, "Saved outcome.", "baseline rows stay untouched");
});

test("§150: bare-array repair JSON survives opt-in noCoercion parse+validation", () => {
  const entries = [
    { section: "learning_plan", rowIndex: 2, field: "desired_learning_outcomes", value: "Apply normalization." },
    { section: "learning_plan", rowIndex: 3, field: "desired_learning_outcomes", value: "Model a relational schema." },
  ];
  const parsed = parseAndValidate(JSON.stringify(entries), REPAIR_SCHEMA, DLO_STRUCTURE,
    { noCoercion: true, allowTopLevelArray: true });
  assert.deepEqual(parsed, entries);
});

test("§150: the generic parse boundary still rejects a bare top-level array without the opt-in", () => {
  const entries = [
    { section: "learning_plan", rowIndex: 2, field: "desired_learning_outcomes", value: "Apply normalization." },
    { section: "learning_plan", rowIndex: 3, field: "desired_learning_outcomes", value: "Model a relational schema." },
  ];
  assert.throws(
    () => parseAndValidate(JSON.stringify(entries), REPAIR_SCHEMA, DLO_STRUCTURE, { noCoercion: true }),
    error => {
      assert.equal(error.status, "AI_INVALID_JSON");
      assert.match(error.message, /invalid JSON/i);
      return true;
    },
  );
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

test("§151: the repaired cell survives into the persisted proposal suggestion", async () => {
  const baselineRows = [
    { week: "Week 1", topic: "Orientation", desired_learning_outcomes: "Saved outcome.", assessment_tasks: "Saved quiz", refs: "" },
    { week: "Week 2", topic: "Data", desired_learning_outcomes: "Saved outcome.", assessment_tasks: "Saved quiz", refs: "" },
    { week: "Week 3", topic: "SQL", desired_learning_outcomes: "Saved outcome.", assessment_tasks: "Saved quiz", refs: "" },
  ];
  const staleSuggestion = {
    learning_plan: [
      ...baselineRows.map(row => ({ ...row })),
      { week: "Week 4", topic: "Normalization", desired_learning_outcomes: "", assessment_tasks: "Quiz", refs: "" },
    ],
  };
  const repairedSuggestion = structuredClone(staleSuggestion);
  repairedSuggestion.learning_plan[3].desired_learning_outcomes = "Apply normalization to remove redundancy.";

  const freshModule = require("../src/modules/ai/generation/fresh-generation-proposal");
  const repairModule = require("../src/modules/ai/generation/blank-cell-repair");
  const originalPersist = freshModule.persistFreshGenerationProposal;
  const originalRepair = repairModule.repairBlankGeneratedCells;
  const servicePath = require.resolve("../src/modules/ai/ai.service");
  let captured = null;
  let repairInput = null;
  const fakePersist = async args => {
    captured = { args };
    return { groups: [] };
  };
  const fakeRepair = async args => {
    repairInput = args;
    return {
      suggestion: repairedSuggestion,
      missing: [{ section: "learning_plan", rowIndex: 3, field: "desired_learning_outcomes" }],
      applied: ["learning_plan\u00003\u0000desired_learning_outcomes"],
      unresolved: [],
    };
  };
  freshModule.persistFreshGenerationProposal = fakePersist;
  repairModule.repairBlankGeneratedCells = fakeRepair;
  delete require.cache[servicePath];
  try {
    const { persistWithBlankCellRepair } = require(servicePath);
    await persistWithBlankCellRepair({
      persistArgs: {
        suggestion: staleSuggestion, structure: DLO_STRUCTURE,
        currentContents: { learning_plan: baselineRows },
        instruction: "create the learning plan for this course",
        course: { title: "Databases" },
      },
      modelArgs: {},
    });
    assert.equal(repairInput.suggestion, staleSuggestion, "the repair starts from the pre-repair suggestion");
    assert.equal(captured.args.suggestion.learning_plan[3].desired_learning_outcomes,
      "Apply normalization to remove redundancy.");
    const guarded = verifyCoreCellOccupancy({
      changes: captured.args.suggestion.learning_plan, baselineRows,
      fields: DLO_STRUCTURE.loops[0].fields, referencesField: "refs", section: "Learning Plan",
    });
    assert.equal(guarded[3].desired_learning_outcomes, "Apply normalization to remove redundancy.");
    assert.throws(
      () => verifyCoreCellOccupancy({
        changes: staleSuggestion.learning_plan, baselineRows,
        fields: DLO_STRUCTURE.loops[0].fields, referencesField: "refs", section: "Learning Plan",
      }),
      /Learning Plan row 4 has an empty required cell "desired_learning_outcomes"/,
      "the stale pre-repair object still fails closed",
    );
  } finally {
    freshModule.persistFreshGenerationProposal = originalPersist;
    repairModule.repairBlankGeneratedCells = originalRepair;
    delete require.cache[servicePath];
  }
});

test("§152 P2: proposal groups overlay the caller-visible suggestion after repair", () => {
  const suggestion = generatedWithBlankOutcomes();
  const repairedRows = structuredClone(suggestion.learning_plan);
  repairedRows[2].desired_learning_outcomes = "Apply normalization to remove redundancy.";
  applyProposalGroupsToSuggestion({
    suggestion,
    proposal: { groups: [{ targetSection: "learning_plan", changes: repairedRows }] },
  });
  assert.equal(suggestion.learning_plan[2].desired_learning_outcomes, "Apply normalization to remove redundancy.",
    "the persisted repaired value reaches the job suggestion");
  assert.equal(suggestion.learning_plan[0].desired_learning_outcomes, "Saved outcome.",
    "baseline rows are not rewritten");
});

// The authorized and intent proposal paths build their own proposal instead of
// using persistFreshGenerationProposal. These tests pin the same occupancy guard
// at that boundary: a saved topic is preserved, a new blank topic fails, and an
// explicit removal instruction stays allowed.
test("§150/M8: authorized REGENERATE fails closed on a new blank topic cell", () => {
  const groups = [{ operation: "REGENERATE", targetSection: "learning_plan", changes: [
    { week: "Week 1", topic: "Saved topic", assessment_tasks: "Saved quiz", refs: "" },
    { week: "Week 2", topic: "", assessment_tasks: "New quiz", refs: "" },
  ] }];
  assert.throws(
    () => guardRegeneratedLearningPlanCells({
      groups, structure: STRUCTURE,
      currentContents: { learning_plan: [{ week: "Week 1", topic: "Saved topic", assessment_tasks: "Saved quiz", refs: "" }] },
      instruction: "Create the learning plan for this course.",
    }),
    error => error?.reasonCode === "EMPTY_GENERATED_CELL"
      && /row 2/.test(error.message)
      && /empty required cell "topic"/.test(error.message),
    "a new row with no saved topic must not become a proposal",
  );
});

test("§150/M8: authorized REGENERATE preserves a populated saved topic", () => {
  const groups = [{ operation: "REGENERATE", targetSection: "learning_plan", changes: [
    { week: "Week 1", topic: "", assessment_tasks: "New quiz", refs: "" },
  ] }];
  guardRegeneratedLearningPlanCells({
    groups, structure: STRUCTURE,
    currentContents: { learning_plan: [{ week: "Week 1", topic: "Saved topic", assessment_tasks: "Saved quiz", refs: "" }] },
    instruction: "Create the learning plan for this course.",
  });
  assert.equal(groups[0].changes[0].topic, "Saved topic");
  assert.equal(groups[0].changes[0].assessment_tasks, "New quiz", "non-blank generated cells still apply");
});

test("§150/M8: explicit removal still permits a blank topic", () => {
  const groups = [{ operation: "REGENERATE", targetSection: "learning_plan", changes: [
    { week: "Week 1", topic: "", assessment_tasks: "Saved quiz", refs: "" },
  ] }];
  guardRegeneratedLearningPlanCells({
    groups, structure: STRUCTURE,
    currentContents: { learning_plan: [{ week: "Week 1", topic: "Saved topic", assessment_tasks: "Saved quiz", refs: "" }] },
    instruction: "Remove the Week 1 topic.",
  });
  assert.equal(groups[0].changes[0].topic, "", "the instructor explicitly asked for the clear");
});

test("§150/M8: the guard only covers REGENERATE learning-plan groups", () => {
  const groups = [
    { operation: "APPEND", targetSection: "learning_plan", changes: [{ week: "Week 2", topic: "", assessment_tasks: "Quiz", refs: "" }] },
    { operation: "REGENERATE", targetSection: "course_outcomes", changes: [{ code: "CO3", description: "" }] },
  ];
  assert.doesNotThrow(() => guardRegeneratedLearningPlanCells({
    groups, structure: STRUCTURE, currentContents: { learning_plan: [] }, instruction: "Add a week.",
  }));
});

test("§150: the full-generation schema rejects an empty learning-plan topic or week", () => {
  const schema = buildZodSchema(STRUCTURE, { mode: "full" });
  const row = { week: "Week 1", topic: "Research orientation", assessment_tasks: "Quiz", refs: "", _sdgIds: "[]" };
  assert.equal(schema.safeParse({ learning_plan: [row] }).success, true);
  assert.equal(schema.safeParse({ learning_plan: [{ ...row, topic: "" }] }).success, false,
    "a missing/empty topic is rejected before citation planning");
  assert.equal(schema.safeParse({ learning_plan: [{ ...row, topic: "   " }] }).success, false,
    "whitespace-only topics are rejected too");
  assert.equal(schema.safeParse({ learning_plan: [{ ...row, week: "" }] }).success, false,
    "the week is equally required");
  assert.equal(schema.safeParse({ learning_plan: [{ ...row, refs: "" }] }).success, true,
    "an empty references cell stays legitimate");
});
