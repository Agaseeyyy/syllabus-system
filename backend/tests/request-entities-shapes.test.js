const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildManagedManifest,
  resolveRequestEntities,
  entityClarification,
} = require("../src/modules/ai/generation/request-entities");
const { resolveRequestStrategy } = require("../src/modules/ai/generation/request-strategy");

// Rev4 fingerprint (cspc-template.json): the CO/CI table is an ALIGNMENT loop,
// its indicator column has role "generic" and no binding, and the program
// fields live inside a different alignment loop.
const rev4 = {
  variables: [
    { name: "course_description", label: "Course Description", valueSource: "course",
      binding: "course_description", semantic: { confirmed: true, role: "generic" } },
  ],
  loops: [
    {
      name: "constructive_alignment_matrix",
      label: "Constructive Alignment Matrix",
      semantic: { confirmed: true, role: "alignment" },
      fields: [
        { name: "program_outcome", label: "Program Outcomes", binding: "program_outcomes",
          valueSource: "program", semantic: { confirmed: true, role: "program_outcome" } },
        { name: "program_indicator", label: "Program Indicators", binding: "program_indicators",
          valueSource: "program", semantic: { confirmed: true, role: "program_indicator" } },
      ],
    },
    {
      name: "course_outcomes_alignment",
      label: "Course Outcomes Alignment",
      semantic: { confirmed: true, role: "alignment" },
      fields: [
        { name: "course_outcome", label: "Course Outcomes", binding: "course_outcomes",
          valueSource: "user", semantic: { confirmed: true, role: "course_outcome" } },
        { name: "course_indicator", label: "Course Indicators",
          semantic: { confirmed: true, role: "generic" } },
      ],
    },
    {
      name: "alignment_summary_assessment",
      label: "Alignment Of Course Outcomes With Summary Assessment Tasks",
      semantic: { confirmed: true, role: "alignment" },
      fields: [
        { name: "course_objective", label: "Course Objectives", binding: "course_outcomes",
          valueSource: "user", semantic: { confirmed: true, role: "course_outcome" } },
        { name: "summative_assessment_task", label: "Summative Assessment Task",
          semantic: { confirmed: true, role: "assessment" } },
      ],
    },
  ],
};

const rev4Contents = {
  course_description: "<p>Networks.</p>",
  constructive_alignment_matrix: [{ program_outcome: "PO1", program_indicator: "PI1" }],
  course_outcomes_alignment: Array.from({ length: 5 }, (_, index) => ({
    course_outcome: `CO${index + 1}`,
    course_indicator: `CI${index + 1}`,
  })),
  alignment_summary_assessment: [{ course_objective: "CO1", summative_assessment_task: "Exam" }],
};

const legacy = {
  variables: [
    { name: "course_description", label: "Course Description" },
    { name: "course_title", label: "Course Title" },
  ],
  loops: [
    { name: "program_outcomes", label: "Program Outcomes", fields: [{ name: "po" }, { name: "pi" }] },
    { name: "course_outcomes", label: "Course Outcomes", fields: [{ name: "co" }, { name: "ci" }] },
  ],
};

const legacyContents = {
  course_description: "<p>Networks.</p>",
  course_title: "<p>Networking 2</p>",
  program_outcomes: [{ po: "PO1", pi: "PI1" }],
  course_outcomes: [{ co: "CO1", ci: "CI1" }],
};

function entity(phrase, kind, ordinal = null, metadataField = null) {
  return { phrase, kind, ordinal, metadataField };
}

test("rev4: a target-named collection breaks the course-outcome tie", () => {
  const verdict = resolveRequestEntities({
    raw: {
      namedEntities: [entity("course outcome 3", "course_outcome", 3)],
      targets: [{ phrase: "course outcome 3", keys: ["course_outcomes_alignment"] }],
    },
    structure: rev4,
    currentContents: rev4Contents,
  });
  assert.equal(verdict.verdict, "ok");
  assert.equal(verdict.section, "course_outcomes_alignment");
});

test("rev4: the CO/CI table is preferred over an alignment summary when no target names one", () => {
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [entity("course outcome 3", "course_outcome", 3)], targets: [] },
    structure: rev4,
    currentContents: rev4Contents,
  });
  assert.equal(verdict.verdict, "ok");
  assert.equal(verdict.section, "course_outcomes_alignment");
});

test("rev4: exactly one canonical CO/CI table breaks a two-table tie", () => {
  const structure = {
    variables: [],
    loops: [
      {
        name: "course_outcomes",
        label: "Course Outcomes",
        valueSource: "user",
        semantic: { confirmed: true, role: "course_outcomes" },
        fields: [
          { name: "course_outcome", label: "Course Outcomes", binding: "course_outcomes",
            valueSource: "user", semantic: { confirmed: true, role: "course_outcome" } },
          { name: "course_indicator", label: "Course Indicators", binding: "outcome_indicator",
            valueSource: "user", semantic: { confirmed: true, role: "outcome_indicator" } },
        ],
      },
      {
        name: "alignment_tasks",
        label: "Alignment Tasks",
        valueSource: "user",
        semantic: { confirmed: true, role: "alignment" },
        fields: [
          { name: "course_outcome", label: "Course Outcomes", binding: "course_outcomes",
            valueSource: "user", semantic: { confirmed: true, role: "course_outcome" } },
          { name: "course_indicator", label: "Course Indicators", binding: "outcome_indicator",
            valueSource: "user", semantic: { confirmed: true, role: "outcome_indicator" } },
        ],
      },
    ],
  };
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [entity("course outcome 2", "course_outcome", 2)], targets: [] },
    structure,
    currentContents: { course_outcomes: [{}, {}], alignment_tasks: [{}] },
  });
  assert.equal(verdict.verdict, "ok");
  assert.equal(verdict.section, "course_outcomes");
});

test("rev4: a generic-role course_indicator resolves through its column name", () => {
  const verdict = resolveRequestEntities({
    raw: {
      namedEntities: [entity("course indicator 5", "course_indicator", 5)],
      targets: [{ phrase: "course indicator 5", keys: ["course_outcomes_alignment"] }],
    },
    structure: rev4,
    currentContents: rev4Contents,
  });
  assert.equal(verdict.verdict, "ok");
  assert.equal(verdict.section, "course_outcomes_alignment");
  assert.equal(verdict.field.kind, "course_indicator");
});

test("rev4: an out-of-range indicator still reports the CO/CI row count", () => {
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [entity("CI6", "course_indicator", 6)], targets: [] },
    structure: rev4,
    currentContents: rev4Contents,
  });
  assert.equal(verdict.verdict, "out_of_range");
  assert.equal(verdict.max, 5);
  assert.equal(verdict.section, "course_outcomes_alignment");
});

test("rev4: program fields inside a non-program loop are in the managed manifest", () => {
  const manifest = buildManagedManifest(rev4);
  const keys = manifest.program.map(entry => entry.key);
  assert.ok(keys.includes("constructive_alignment_matrix.program_outcome"));
  assert.ok(keys.includes("constructive_alignment_matrix.program_indicator"));
  assert.deepEqual(manifest.program.map(entry => entry.kind).sort(), ["program_indicator", "program_outcome"]);
});

test("rev4: a program entity is locked because the alignment loop carries the field", () => {
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [entity("program indicator 2", "program_indicator", 2)], targets: [] },
    structure: rev4,
    currentContents: rev4Contents,
  });
  assert.equal(verdict.verdict, "locked");
  assert.equal(entityClarification(verdict).clarificationKind, "locked_field");
});

test("rev4: course metadata is read-only through its valueSource", () => {
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [entity("course description", "course_metadata", null, "description")], targets: [] },
    structure: rev4,
    currentContents: rev4Contents,
  });
  assert.equal(verdict.verdict, "read_only");
  assert.match(entityClarification(verdict).message, /The course description is course metadata/);
});

test("rev4: generic course metadata keeps its generic label", () => {
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [entity("course metadata", "course_metadata", null, null)], targets: [] },
    structure: rev4,
    currentContents: rev4Contents,
  });
  assert.equal(verdict.verdict, "read_only");
  const descriptor = entityClarification(verdict);
  assert.equal(descriptor.clarificationKind, "read_only_metadata");
  assert.match(descriptor.message, /^This field is course metadata/);
  assert.doesNotMatch(descriptor.message, /course description/);
});

test("legacy role-less shape: program_outcome does not invent a locked verdict", () => {
  const manifest = buildManagedManifest(legacy);
  assert.deepEqual(manifest.program, []);
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [entity("program outcome 1", "program_outcome", 1)], targets: [] },
    structure: legacy,
    currentContents: legacyContents,
  });
  assert.equal(verdict.verdict, "ok");
});

test("legacy role-less shape: course_metadata does not invent a read-only verdict", () => {
  const manifest = buildManagedManifest(legacy);
  assert.deepEqual(manifest.readOnlyMetadata, []);
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [entity("course description", "course_metadata", null, "description")], targets: [] },
    structure: legacy,
    currentContents: legacyContents,
  });
  assert.equal(verdict.verdict, "ok");
});

test("a pinned role-less program loop is recovered as managed", () => {
  const lockedFields = { program_outcomes: [] };
  const manifest = buildManagedManifest(legacy, { lockedFields });
  assert.deepEqual(manifest.program.map(entry => entry.key), ["program_outcomes"]);
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [entity("program outcome 1", "program_outcome", 1)], targets: [] },
    structure: legacy,
    currentContents: legacyContents,
    lockedFields,
  });
  assert.equal(verdict.verdict, "locked");
});

test("a pinned role-less program_indicators loop keeps its indicator kind", () => {
  const structure = {
    variables: [],
    loops: [{ name: "program_indicators", label: "Program Indicators", fields: [{ name: "pi", label: "PI" }] }],
  };
  const lockedFields = { program_indicators: [] };
  const manifest = buildManagedManifest(structure, { lockedFields });
  assert.deepEqual(manifest.program, [{
    key: "program_indicators",
    label: "Program Indicators",
    kind: "program_indicator",
  }]);
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [entity("program indicator 1", "program_indicator", 1)], targets: [] },
    structure,
    currentContents: { program_indicators: [{ pi: "PI1" }] },
    lockedFields,
  });
  assert.equal(verdict.verdict, "locked");
});

test("a pinned role-less non-program loop stays locked, not a program outcome", () => {
  const structure = {
    variables: [],
    loops: [{
      name: "course_requirements",
      label: "Course Requirements",
      fields: [{ name: "item", label: "Item" }],
    }],
  };
  const lockedFields = { course_requirements: [] };
  const manifest = buildManagedManifest(structure, { lockedFields });
  assert.deepEqual(manifest.program, []);
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [entity("course requirements", "program_outcome", 1)], targets: [] },
    structure,
    currentContents: { course_requirements: [{ item: "Textbook" }] },
    lockedFields,
  });
  assert.equal(verdict.verdict, "ok");
});

test("an AI-enabled metadata binding is editable content, not read-only metadata", () => {
  const structure = {
    variables: [
      { name: "sdg_focus", label: "SDG/S Focus", binding: "sdg_focus", valueSource: "user",
        aiConfig: { enabled: true }, semantic: { confirmed: true, role: "generic" } },
    ],
    loops: [],
  };
  const manifest = buildManagedManifest(structure);
  assert.deepEqual(manifest.readOnlyMetadata, []);
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [entity("sdg focus", "course_metadata", null, "other")], targets: [] },
    structure,
    currentContents: { sdg_focus: "<p>SDG 4</p>" },
  });
  assert.equal(verdict.verdict, "ok");
});

test("a locked course collection returns the typed locked_field clarification", () => {
  const structure = {
    variables: [],
    loops: [{
      name: "course_outcomes",
      label: "Course Outcomes",
      valueSource: "user",
      semantic: { confirmed: true, role: "course_outcomes" },
      fields: [
        { name: "course_outcome", label: "Course Outcomes", binding: "course_outcomes",
          valueSource: "user", semantic: { confirmed: true, role: "course_outcome" } },
        { name: "course_indicator", label: "Course Indicators", binding: "outcome_indicator",
          valueSource: "user", semantic: { confirmed: true, role: "outcome_indicator" } },
      ],
    }],
  };
  const lockedFields = { course_outcomes: [] };
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [entity("course outcome 2", "course_outcome", 2)], targets: [] },
    structure,
    currentContents: { course_outcomes: [{}, {}] },
    lockedFields,
  });
  assert.equal(verdict.verdict, "locked_collection");
  const descriptor = entityClarification(verdict);
  assert.equal(descriptor.clarificationKind, "locked_field");
  assert.match(descriptor.message, /Course Outcomes is locked in this template/);
});

function rev4StrategyRaw({ targets, namedEntities }) {
  return {
    coverage: "targets",
    wholeDocumentEvidence: null,
    targets,
    namedEntities,
    excludedKeys: [],
    unresolvedTargets: [],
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
  };
}

async function rev4Strategy(instruction, raw) {
  return resolveRequestStrategy({
    instruction,
    mode: "full",
    currentContents: rev4Contents,
    structure: rev4,
    course: { title: "Networking 2", courseCode: "IT 316" },
    callModel: async () => raw,
    llmModel: {},
    lockedFields: {},
    selectedProgramOutcomes: [{ id: "PO1" }],
  });
}

test("rev4 end to end: course outcome 3 reaches the CO/CI operations scope", async () => {
  const result = await rev4Strategy("revise course outcome 3", rev4StrategyRaw({
    targets: [{ phrase: "course outcome 3", keys: ["course_outcomes_alignment"], fieldKeys: [] }],
    namedEntities: [entity("course outcome 3", "course_outcome", 3)],
  }));
  assert.equal(result.requiresClarification ?? false, false, result.clarificationPrompt ?? "");
  assert.equal(result.strategy, "operations");
  assert.deepEqual(result.scopeKeys, ["course_outcomes_alignment"]);
});

test("rev4 end to end: untargeted course outcome 3 reaches the CO/CI scope", async () => {
  const result = await rev4Strategy("revise course outcome 3", rev4StrategyRaw({
    targets: [],
    namedEntities: [entity("course outcome 3", "course_outcome", 3)],
  }));
  assert.equal(result.requiresClarification ?? false, false, result.clarificationPrompt ?? "");
  assert.equal(result.strategy, "operations");
  assert.deepEqual(result.scopeKeys, ["course_outcomes_alignment"]);
});

test("rev4 end to end: course indicator 5 is not refused as unmapped", async () => {
  const result = await rev4Strategy("revise course indicator 5", rev4StrategyRaw({
    targets: [{ phrase: "course indicator 5", keys: ["course_outcomes_alignment"], fieldKeys: [] }],
    namedEntities: [entity("course indicator 5", "course_indicator", 5)],
  }));
  assert.equal(result.requiresClarification ?? false, false, result.clarificationPrompt ?? "");
  assert.equal(result.strategy, "operations");
  assert.deepEqual(result.scopeKeys, ["course_outcomes_alignment"]);
});

async function legacyStrategy(instruction, raw) {
  return resolveRequestStrategy({
    instruction,
    mode: "full",
    currentContents: legacyContents,
    structure: legacy,
    course: { title: "Networking 2", courseCode: "IT 316" },
    callModel: async () => raw,
    llmModel: {},
    lockedFields: {},
    selectedProgramOutcomes: [{ id: "PO1" }],
  });
}

test("legacy end to end: course metadata falls through to the mapped target", async () => {
  const result = await legacyStrategy("palitan ang course description", rev4StrategyRaw({
    targets: [{ phrase: "course description", keys: ["course_outcomes"], fieldKeys: [] }],
    namedEntities: [entity("course description", "course_metadata", null, "description")],
  }));
  assert.equal(result.requiresClarification ?? false, false, result.clarificationPrompt ?? "");
  assert.equal(result.strategy, "operations");
  assert.deepEqual(result.scopeKeys, ["course_outcomes"]);
});

test("legacy end to end: a program outcome falls through instead of a false locked refusal", async () => {
  const result = await legacyStrategy("revise program outcome 1", rev4StrategyRaw({
    targets: [{ phrase: "program outcome 1", keys: ["course_outcomes"], fieldKeys: [] }],
    namedEntities: [entity("program outcome 1", "program_outcome", 1)],
  }));
  assert.equal(result.requiresClarification ?? false, false, result.clarificationPrompt ?? "");
  assert.equal(result.strategy, "operations");
  assert.deepEqual(result.scopeKeys, ["course_outcomes"]);
});

test("locked course collection through the strategy gate is a typed locked_field", async () => {
  const structure = {
    variables: [],
    loops: [{
      name: "course_outcomes",
      label: "Course Outcomes",
      valueSource: "user",
      aiConfig: { enabled: true },
      semantic: { confirmed: true, role: "course_outcomes" },
      fields: [
        { name: "course_outcome", label: "Course Outcomes", binding: "course_outcomes",
          valueSource: "user", semantic: { confirmed: true, role: "course_outcome" } },
        { name: "course_indicator", label: "Course Indicators", binding: "outcome_indicator",
          valueSource: "user", semantic: { confirmed: true, role: "outcome_indicator" } },
      ],
    }],
  };
  const result = await resolveRequestStrategy({
    instruction: "revise course outcome 2",
    mode: "full",
    currentContents: { course_outcomes: [{}, {}] },
    structure,
    course: { title: "Networking 2", courseCode: "IT 316" },
    callModel: async () => rev4StrategyRaw({
      targets: [{ phrase: "course outcome 2", keys: ["course_outcomes"], fieldKeys: [] }],
      namedEntities: [entity("course outcome 2", "course_outcome", 2)],
    }),
    llmModel: {},
    lockedFields: { course_outcomes: [] },
    selectedProgramOutcomes: [{ id: "PO1" }],
  });
  assert.equal(result.requiresClarification, true);
  assert.equal(result.clarificationKind, "locked_field");
  assert.match(result.clarificationPrompt, /Course Outcomes is locked in this template/);
  assert.equal(result.strategy, undefined);
});
