const test = require("node:test");
const assert = require("node:assert/strict");

const { resolveRequestStrategy } = require("../src/modules/ai/generation/request-strategy");

function loopField(name, role, binding, label, overrides = {}) {
  return {
    name,
    label,
    binding,
    valueSource: "user",
    semantic: { confirmed: true, role },
    ...overrides,
  };
}

const structure = {
  sectionOrder: ["course_outcomes", "learning_plan", "references"],
  variables: [
    { name: "course_description", label: "Course Description", valueSource: "course", locked: true,
      binding: "course_description", semantic: { confirmed: true, role: "course_description" } },
    { name: "course_title", label: "Course Title", valueSource: "course", locked: true,
      binding: "course_title", semantic: { confirmed: true, role: "course_title" } },
    { name: "course_code", label: "Course Code", valueSource: "course", locked: true,
      binding: "course_code", semantic: { confirmed: true, role: "course_code" } },
  ],
  loops: [
    {
      name: "program_outcomes",
      label: "Program Outcomes",
      valueSource: "program",
      locked: true,
      semantic: { confirmed: true, role: "program_outcomes" },
      fields: [
        loopField("outcome", "program_outcome", "program_outcomes", "Program Outcomes",
          { valueSource: "program", locked: true }),
        loopField("indicator", "program_indicator", "program_indicators", "Program Indicators",
          { valueSource: "program", locked: true }),
      ],
    },
    {
      name: "course_outcomes",
      label: "III. COURSE OUTCOMES",
      aiConfig: { enabled: true },
      semantic: { confirmed: true, role: "course_outcomes" },
      fields: [
        loopField("outcome", "course_outcome", "course_outcomes", "Course Outcomes"),
        loopField("indicator", "outcome_indicator", "outcome_indicator", "Course Indicators"),
      ],
    },
    {
      name: "learning_plan",
      label: "V. LEARNING PLAN",
      aiConfig: { enabled: true },
      semantic: { confirmed: true, role: "learning_plan" },
      fields: [
        loopField("week", "week_range", "week_range", "Week"),
        loopField("topic", "learning_content", "learning_content", "Course Content"),
      ],
    },
    {
      name: "references",
      label: "VI. SUGGESTED ADDITIONAL REFERENCES",
      aiConfig: { enabled: true },
      resourceContent: "references",
      semantic: { confirmed: true, role: "references" },
      fields: [loopField("citation", "references", "references", "Citation")],
    },
  ],
};

const currentContents = {
  course_description: "<p>Networks.</p>",
  course_title: "<p>Networking 2</p>",
  course_code: "<p>IT 316</p>",
  program_outcomes: Array.from({ length: 6 }, (_, index) => ({
    outcome: `PO${index + 1}`,
    indicator: `PI${index + 1}`,
  })),
  course_outcomes: Array.from({ length: 5 }, (_, index) => ({
    outcome: `CO${index + 1}. Existing outcome.`,
    indicator: `CI${index + 1}. Existing indicator.`,
  })),
  learning_plan: [{ week: "Weeks 1-2", topic: "Networking overview" }],
  references: [{ citation: "Kurose, J. (2021). Computer Networking." }],
};

const lockedFields = {
  program_outcomes: currentContents.program_outcomes,
  course_description: currentContents.course_description,
  course_title: currentContents.course_title,
  course_code: currentContents.course_code,
};

const selectedProgramOutcomes = Array.from({ length: 6 }, (_, index) => ({ id: `PO${index + 1}` }));

function strategyRaw({ targets = [], namedEntities = [], unresolvedTargets = [], ...overrides }) {
  return {
    coverage: "targets",
    wholeDocumentEvidence: null,
    targets,
    namedEntities,
    excludedKeys: [],
    unresolvedTargets,
    action: "edit",
    structuralScope: "other",
    requestedTermWeeks: null,
    referenceActions: [],
    referenceSourcePolicy: "catalog_verified",
    existingContentPolicy: "preserve_existing",
    fillMissingRequested: false,
    fillMissingScope: "targets",
    preserveExplicit: false,
    confidence: 0.9,
    ...overrides,
  };
}

function entity(phrase, kind, ordinal = null, metadataField = null) {
  return { phrase, kind, ordinal, metadataField };
}

async function resolve(instruction, raw, { mode = "full", includeKeys } = {}) {
  const calls = [];
  const result = await resolveRequestStrategy({
    instruction,
    mode,
    includeKeys,
    currentContents,
    structure,
    course: { title: "Networking 2", courseCode: "IT 316" },
    callModel: async args => {
      calls.push(args);
      return raw;
    },
    llmModel: {},
    lockedFields,
    selectedProgramOutcomes,
  });
  return { result, calls };
}

const PROGRAM_TARGET = { phrase: "the named entity", keys: ["course_outcomes"], fieldKeys: [] };
const COURSE_TARGET = { phrase: "course outcomes", keys: ["course_outcomes"], fieldKeys: [] };
const PLAN_TARGET = { phrase: "learning plan", keys: ["learning_plan"], fieldKeys: [] };

// The 24-row matrix from the investigation. `targets` deliberately includes a
// writable course cell for the program/metadata rows: that is the observed
// misclassification the gate must outrank.
const MATRIX = [
  { instruction: "revise program outcome 6", entities: [entity("program outcome 6", "program_outcome", 6)], targets: [PROGRAM_TARGET], expect: "locked" },
  { instruction: "revise program outcomes 6", entities: [entity("program outcomes 6", "program_outcome", 6)], targets: [PROGRAM_TARGET], expect: "locked" },
  { instruction: "revise program indicator 6", entities: [entity("program indicator 6", "program_indicator", 6)], targets: [PROGRAM_TARGET], expect: "locked" },
  { instruction: "revise program indicators 6", entities: [entity("program indicators 6", "program_indicator", 6)], targets: [PROGRAM_TARGET], expect: "locked" },
  { instruction: "revise PO6", entities: [entity("PO6", "program_outcome", 6)], targets: [PROGRAM_TARGET], expect: "locked" },
  { instruction: "revise PO 6", entities: [entity("PO 6", "program_outcome", 6)], targets: [PROGRAM_TARGET], expect: "locked" },
  { instruction: "edit program outcome number 6", entities: [entity("program outcome number 6", "program_outcome", 6)], targets: [PROGRAM_TARGET], expect: "locked" },
  { instruction: "update the sixth program outcome", entities: [entity("the sixth program outcome", "program_outcome", 6)], targets: [PROGRAM_TARGET], expect: "locked" },
  { instruction: "baguhin ang program outcome 6", entities: [entity("program outcome 6", "program_outcome", 6)], targets: [PROGRAM_TARGET], expect: "locked" },
  { instruction: "i-revise ang program indicators 6", entities: [entity("program indicators 6", "program_indicator", 6)], targets: [PROGRAM_TARGET], expect: "locked" },
  { instruction: "ayusin ang ikaanim na program outcome", entities: [entity("ikaanim na program outcome", "program_outcome", 6)], targets: [PROGRAM_TARGET], expect: "locked" },
  { instruction: "revise CI6", entities: [entity("CI6", "course_indicator", 6)], targets: [COURSE_TARGET], expect: "out_of_range" },
  { instruction: "revise course indicator 5", entities: [entity("course indicator 5", "course_indicator", 5)], targets: [COURSE_TARGET], expect: "ok" },
  { instruction: "revise course indicators 5", entities: [entity("course indicators 5", "course_indicator", 5)], targets: [COURSE_TARGET], expect: "ok" },
  { instruction: "revise course outcome 3", entities: [entity("course outcome 3", "course_outcome", 3)], targets: [COURSE_TARGET], expect: "ok" },
  { instruction: "revise CO3", entities: [entity("CO3", "course_outcome", 3)], targets: [COURSE_TARGET], expect: "ok" },
  { instruction: "revise CO6", entities: [entity("CO6", "course_outcome", 6)], targets: [COURSE_TARGET], expect: "out_of_range" },
  { instruction: "edit course description", entities: [entity("course description", "course_metadata", null, "description")], targets: [PROGRAM_TARGET], expect: "read_only" },
  { instruction: "revise the course description", entities: [entity("the course description", "course_metadata", null, "description")], targets: [PROGRAM_TARGET], expect: "read_only" },
  { instruction: "update course title", entities: [entity("course title", "course_metadata", null, "title")], targets: [PROGRAM_TARGET], expect: "read_only" },
  { instruction: "change the course code", entities: [entity("course code", "course_metadata", null, "code")], targets: [PROGRAM_TARGET], expect: "read_only" },
  { instruction: "palitan ang course description", entities: [entity("course description", "course_metadata", null, "description")], targets: [PROGRAM_TARGET], expect: "read_only" },
  {
    instruction: "Revise program outcome 6 and update the course description.",
    entities: [entity("program outcome 6", "program_outcome", 6), entity("course description", "course_metadata", null, "description")],
    targets: [PROGRAM_TARGET, COURSE_TARGET],
    expect: "locked",
  },
  {
    instruction: "Revise course indicator 6 and update the learning plan topic for week 2.",
    entities: [entity("course indicator 6", "course_indicator", 6)],
    targets: [COURSE_TARGET, PLAN_TARGET],
    expect: "out_of_range",
  },
];

for (const row of MATRIX) {
  test(`classification matrix: ${row.instruction}`, async () => {
    const { result, calls } = await resolve(row.instruction, strategyRaw({
      targets: row.targets,
      namedEntities: row.entities,
    }));

    assert.equal(calls.length, 1, "one classification call");
    assert.equal(Boolean(result.requiresClarification), row.expect !== "ok", JSON.stringify(result));
    if (row.expect === "ok") {
      assert.equal(result.strategy, "operations");
      assert.deepEqual(result.scopeKeys, ["course_outcomes"]);
      assert.equal(result.clarificationKind, undefined);
      return;
    }

    assert.equal(result.strategy, undefined, "no operations strategy is produced");
    assert.equal(result.scopeKeys, undefined, "no course-outcomes write scope is produced");
    assert.equal(result.clarificationAction.type, result.clarificationKind);

    if (row.expect === "locked") {
      assert.equal(result.clarificationKind, "locked_field");
      assert.match(result.clarificationPrompt, /program-managed and locked/);
      assert.match(result.clarificationPrompt, /editable parts of this request .* were not applied/);
      assert.equal(result.reasonCode, "LOCKED_FIELD");
    }
    if (row.expect === "read_only") {
      assert.equal(result.clarificationKind, "read_only_metadata");
      assert.match(result.clarificationPrompt, /is course metadata, not a syllabus section/);
      assert.match(result.clarificationPrompt, /editable parts of this request .* were not applied/);
    }
    if (row.expect === "out_of_range") {
      assert.equal(result.clarificationKind, "out_of_range");
      assert.match(result.clarificationPrompt, /does not exist; this syllabus has 5 course (indicator|outcome) rows\./);
      assert.match(result.clarificationPrompt, /Select row 1-5\./);
    }
  });
}

test("a managed entity outranks a mapped writable target", async () => {
  const { result } = await resolve("revise program indicators 6", strategyRaw({
    targets: [{ phrase: "program indicators 6", keys: ["course_outcomes"], fieldKeys: ["indicator"] }],
    namedEntities: [entity("program indicators 6", "program_indicator", 6)],
  }));
  assert.equal(result.requiresClarification, true);
  assert.equal(result.clarificationKind, "locked_field");
  assert.equal(result.strategy, undefined);
});

test("an unresolved phrase is not dropped when another target resolves", async () => {
  const { result } = await resolve("Revise course indicator 5 and update the learning plan topic for week 2.", strategyRaw({
    targets: [PLAN_TARGET],
    namedEntities: [],
    unresolvedTargets: ["course indicator 5"],
  }));
  assert.equal(result.requiresClarification, true);
  assert.equal(result.clarificationKind, "unmapped_target");
  assert.match(result.clarificationPrompt, /could not map "course indicator 5"/);
});

test("a model that omits namedEntities takes the fallback instead of bypassing the gate", async () => {
  const raw = strategyRaw({
    targets: [PROGRAM_TARGET],
  });
  delete raw.namedEntities;
  const { result, calls } = await resolve("revise program indicators 6", raw);
  assert.equal(calls.length, 1);
  assert.equal(result, null, "schema rejection falls back to the rule interpreter, never to a course write");
});

test("a legacy raw without namedEntities still yields the unchanged ordinary policy", async () => {
  const raw = strategyRaw({ targets: [COURSE_TARGET] });
  delete raw.namedEntities;
  const { result } = await resolve("refine the course outcomes", raw);
  // The fallback is the rule interpreter; it still routes a literal section
  // name. The point is that no new gate fires for legacy output.
  assert.equal(result.requiresClarification ?? false, false, result.clarificationPrompt ?? "");
});

test("a duplicated misrouted phrase is not reported as an editable part", async () => {
  const { result } = await resolve("revise program outcome 6", strategyRaw({
    targets: [{ phrase: "program outcome 6", keys: ["course_outcomes"], fieldKeys: [] }],
    namedEntities: [entity("program outcome 6", "program_outcome", 6)],
  }));
  assert.equal(result.clarificationKind, "locked_field");
  assert.doesNotMatch(result.clarificationPrompt, /editable parts/);
  assert.doesNotMatch(result.clarificationPrompt, /course_outcomes/);
});

test("a genuine compound names the human section label, never the internal key", async () => {
  const { result } = await resolve("Revise program outcome 6 and refine the course outcomes.", strategyRaw({
    targets: [
      { phrase: "program outcome 6", keys: ["course_outcomes"], fieldKeys: [] },
      { phrase: "course outcomes", keys: ["course_outcomes"], fieldKeys: [] },
    ],
    namedEntities: [entity("program outcome 6", "program_outcome", 6)],
  }));
  assert.equal(result.clarificationKind, "locked_field");
  assert.match(result.clarificationPrompt, /The editable parts of this request \(III\. COURSE OUTCOMES\) were not applied\./);
  assert.doesNotMatch(result.clarificationPrompt, /course_outcomes/);
});

test("the instructor's explicit selection is named even when the classifier returned no target", async () => {
  const { result } = await resolve("revise program outcome 6", strategyRaw({
    targets: [],
    namedEntities: [entity("program outcome 6", "program_outcome", 6)],
  }), { mode: "segment", includeKeys: ["course_outcomes"] });
  assert.equal(result.clarificationKind, "locked_field");
  assert.match(result.clarificationPrompt, /editable parts of this request \(III\. COURSE OUTCOMES\)/);
});

test("whole coverage with an unresolved target states that the whole update was not applied", async () => {
  const { result } = await resolve("Regenerate the complete syllabus and update the schedule thing.", strategyRaw({
    coverage: "whole",
    wholeDocumentEvidence: "complete syllabus",
    action: "regenerate_full",
    targets: [],
    unresolvedTargets: ["the schedule thing"],
  }));
  assert.equal(result.requiresClarification, true);
  assert.equal(result.clarificationKind, "unmapped_target");
  assert.match(result.clarificationPrompt, /^The whole-syllabus update was not applied because the named target could not be mapped\./);
  assert.match(result.clarificationPrompt, /could not map "the schedule thing"/);
});
