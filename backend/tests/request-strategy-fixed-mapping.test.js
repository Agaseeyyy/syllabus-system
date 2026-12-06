const test = require("node:test");
const assert = require("node:assert/strict");

const { buildManagedManifest, resolveRequestEntities, entityClarification } = require("../src/modules/ai/generation/request-entities");
const { resolveRequestStrategy, narrowAutoRouteToNamedBinding, mergeMissingGeneratedContent } = require("../src/modules/ai/generation/request-strategy");
const { editableEntries, fixedEntries, pinnedLoopFieldNames } = require("../src/modules/ai/generation/template-lock");

// A flagged template whose DB fixed mapping (template.lockedFields) disagrees
// with its per-entry flags. The mapping is authoritative: `grading_policy` is a
// fixed scalar whose `locked` flag is false, and `course_indicator` is fixed
// only through the saved row snapshot of its CO/CI loop.
const structure = {
  variables: [
    { name: "grading_policy", label: "Grading Policy", valueSource: "user",
      semantic: { confirmed: true, role: "generic" } },
    { name: "course_description", label: "Course Description", valueSource: "course",
      binding: "course_description", semantic: { confirmed: true, role: "generic" } },
  ],
  loops: [
    {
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
    },
    {
      name: "references",
      label: "Suggested Additional References",
      valueSource: "user",
      aiConfig: { enabled: true },
      resourceContent: "references",
      semantic: { confirmed: true, role: "references" },
      fields: [
        { name: "citation", label: "Citation", binding: "references",
          valueSource: "user", semantic: { confirmed: true, role: "references" } },
      ],
    },
  ],
};

const currentContents = {
  grading_policy: "<p>Percentage weight system.</p>",
  course_description: "<p>Networks.</p>",
  course_outcomes: [
    { course_outcome: "CO1", course_indicator: "CI1" },
    { course_outcome: "CO2", course_indicator: "CI2" },
  ],
  references: [{ citation: "Kurose, J. (2021). Computer Networking." }],
};

const lockedFields = {
  grading_policy: "<p>Percentage weight system.</p>",
  // Only the indicator column is in every saved row; the outcome column is not.
  course_outcomes: [
    { course_indicator: "CI1" },
    { course_indicator: "CI2" },
  ],
  // A whole-table lock with no rows pins no column.
  references: [],
};

function strategyRaw(overrides = {}) {
  return {
    coverage: "targets",
    wholeDocumentEvidence: null,
    targets: [{ phrase: "COs", keys: ["course_outcomes"], fieldKeys: [] }],
    namedEntities: [],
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
    ...overrides,
  };
}

async function resolve(lockedFieldsOverride, raw = strategyRaw()) {
  const calls = [];
  const result = await resolveRequestStrategy({
    instruction: "refine existing COs",
    mode: "full",
    currentContents,
    structure,
    course: { title: "Networking 2", courseCode: "IT 316" },
    callModel: async args => {
      calls.push(args);
      return raw;
    },
    llmModel: {},
    lockedFields: lockedFieldsOverride,
    selectedProgramOutcomes: [{ id: "PO1" }],
  });
  return { result, calls };
}

function sectionOf(call, key) {
  return JSON.parse(call.syllabusPrompt).sections.find(section => section.key === key);
}

test("a fixed scalar (flag drift) is absent from the strategy catalogue", async () => {
  const { result, calls } = await resolve(lockedFields);
  assert.equal(result.requiresClarification ?? false, false, result.clarificationPrompt ?? "");
  assert.equal(sectionOf(calls[0], "grading_policy"), undefined);
});

test("a partially locked loop offers only its unlocked sibling column", async () => {
  const { result, calls } = await resolve(lockedFields);
  assert.equal(result.requiresClarification ?? false, false, result.clarificationPrompt ?? "");
  const section = sectionOf(calls[0], "course_outcomes");
  assert.ok(section, "the partially locked loop stays in the catalogue");
  assert.deepEqual(section.editableFields, ["Course Outcomes"]);
  assert.deepEqual(section.editableFieldRoles, ["course_outcome"]);
});

test("a whole-collection lock with no snapshot rows pins no column", async () => {
  const { calls } = await resolve(lockedFields);
  const section = sectionOf(calls[0], "references");
  assert.ok(section, "an unrowed lock is not a fully locked loop");
  assert.deepEqual(section.editableFields, ["Citation"]);
  assert.deepEqual(section.editableFieldRoles, ["references"]);
});

test("a loop locked only through its full row snapshot is absent from the catalogue", async () => {
  // No `locked: true` anywhere: the reference loop's flags all say writable and
  // only the DB snapshot pins the whole table, so this fails at the parent.
  const { result, calls } = await resolve({
    ...lockedFields,
    references: [{ citation: "Kurose, J. (2021). Computer Networking." }],
  });
  assert.equal(result.requiresClarification ?? false, false, result.clarificationPrompt ?? "");
  assert.equal(sectionOf(calls[0], "references"), undefined);
  assert.ok(sectionOf(calls[0], "course_outcomes"));
});

function entityClarificationKind(verdict) {
  return entityClarification(verdict).clarificationKind;
}

test("a snapshot-pinned CO column is not offered as an editable collection field", () => {
  const manifest = buildManagedManifest(structure, { lockedFields });
  const collection = manifest.courseCollections.find(entry => entry.key === "course_outcomes");
  assert.ok(collection, "the CO/CI table stays a managed collection");
  assert.deepEqual(collection.fields.map(field => field.key), ["course_outcome"]);
  assert.deepEqual(collection.fields.map(field => field.kind), ["course_outcome"]);
});

test("a whole-collection lock is still judged as locked", () => {
  const verdict = resolveRequestEntities({
    raw: {
      namedEntities: [
        { phrase: "course outcome 2", kind: "course_outcome", ordinal: 2, metadataField: null },
      ],
      targets: [],
    },
    structure,
    currentContents,
    lockedFields: { ...lockedFields, course_outcomes: [] },
  });
  assert.equal(verdict.verdict, "locked_collection");
});

test("a full 5-row CO snapshot keeps its typed locked_collection verdict", () => {
  // Every course column is in every saved row, so the manifest collection is
  // empty. It must still answer locked, not unmapped (parent returned locked).
  const fullSnapshot = [
    { course_outcome: "CO1", course_indicator: "CI1" },
    { course_outcome: "CO2", course_indicator: "CI2" },
    { course_outcome: "CO3", course_indicator: "CI3" },
    { course_outcome: "CO4", course_indicator: "CI4" },
    { course_outcome: "CO5", course_indicator: "CI5" },
  ];
  const rows = fullSnapshot.map(row => ({ ...row }));
  const verdict = resolveRequestEntities({
    raw: {
      namedEntities: [
        { phrase: "course outcome 3", kind: "course_outcome", ordinal: 3, metadataField: null },
      ],
      targets: [],
    },
    structure,
    currentContents: { ...currentContents, course_outcomes: rows },
    lockedFields: { ...lockedFields, course_outcomes: fullSnapshot },
  });
  assert.equal(verdict.verdict, "locked_collection");
  assert.equal(verdict.section, "course_outcomes");
  assert.equal(entityClarificationKind(verdict), "locked_field");
  assert.deepEqual(
    buildManagedManifest(structure, { lockedFields: { ...lockedFields, course_outcomes: fullSnapshot } })
      .courseCollections.find(entry => entry.key === "course_outcomes"),
    undefined,
  );
});

test("a partial snapshot locks only its pinned column, not the outcome", () => {
  // Column-level DB lock: course_outcome is pinned in every row while the
  // requested course_indicator is not, so the indicator still resolves.
  const verdict = resolveRequestEntities({
    raw: {
      namedEntities: [
        { phrase: "course indicator 1", kind: "course_indicator", ordinal: 1, metadataField: null },
      ],
      targets: [],
    },
    structure,
    currentContents,
    lockedFields: { course_outcomes: [{ course_outcome: "CO1" }, { course_outcome: "CO2" }] },
  });
  assert.equal(verdict.verdict, "ok");
  assert.equal(verdict.section, "course_outcomes");
  assert.equal(verdict.field.kind, "course_indicator");
});

test("a pinned column with no lockedFields key still resolves through the ordinary path", () => {
  // No entry in lockedFields at all: a structure-only lock is not a mapping pin,
  // so the collection is matched and the request resolves to it.
  const verdict = resolveRequestEntities({
    raw: {
      namedEntities: [
        { phrase: "course indicator 1", kind: "course_indicator", ordinal: 1, metadataField: null },
      ],
      targets: [],
    },
    structure,
    currentContents,
    lockedFields: {},
  });
  assert.equal(verdict.verdict, "ok");
  assert.equal(verdict.section, "course_outcomes");
  assert.equal(verdict.field.kind, "course_indicator");
});

test("one shared editable-entry helper serves the strategy and the entities call sites", () => {
  // The helper is the single owner of the pinning rule. String-form and
  // object-form fields both resolve through pinnedLoopFieldNames, and the
  // strategy catalogue and the entities manifest read the same answer.
  const stringForm = ["course_outcome", "course_indicator"];
  const objectForm = [
    { name: "course_outcome" },
    { name: "course_indicator" },
  ];
  for (const fields of [stringForm, objectForm]) {
    assert.deepEqual(
      [...pinnedLoopFieldNames({ name: "course_outcomes", fields }, lockedFields)],
      ["course_indicator"],
    );
  }
  // Strategy side: the pinned column is gone from the catalogue.
  const entries = editableEntries(structure, lockedFields);
  assert.deepEqual(entries.map(entry => entry.name), ["course_outcomes", "references"]);
  assert.deepEqual(entries[0].fields.map(field => field.name), ["course_outcome"]);
  // Entities side: the same column is gone from the managed collection.
  const collection = buildManagedManifest(structure, { lockedFields })
    .courseCollections.find(entry => entry.key === "course_outcomes");
  assert.deepEqual(collection.fields.map(field => field.key), ["course_outcome"]);
});

test("narrowAutoRouteToNamedBinding drops a section the fixed mapping locked", () => {
  const requestStrategy = {
    strategy: "regenerate_sections",
    sectionKeys: ["course_outcomes", "references"],
    effectiveBinding: { basis: "named_section", keys: ["references"], ambiguous: false },
  };
  const instruction = "Regenerate the Suggested Additional References.";
  // Without the mapping the reference section is still editable, so the route
  // narrows to it.
  assert.deepEqual(
    narrowAutoRouteToNamedBinding({ requestStrategy, instruction, structure }).sectionKeys,
    ["references"],
  );
  // Once every one of its columns is pinned, the named section is no longer an
  // editable section and the classifier's multi-key route stands.
  const locked = narrowAutoRouteToNamedBinding({
    requestStrategy,
    instruction,
    structure,
    lockedFields: { references: [{ citation: "Kurose, J. (2021). Computer Networking." }] },
  });
  assert.equal(locked, null);
});

test("mergeMissingGeneratedContent keeps a fixed scalar's current value", () => {
  // A model that echoes the fixed scalar (or emits it blank) must not overwrite
  // the value the DB fixed mapping owns, even with no protected sections.
  const strategy = { preserveExplicit: false, fillMissingRequested: false, regenerateKeys: [] };
  for (const generatedValue of ["", "<p>Model wrote this.</p>", undefined]) {
    const merged = mergeMissingGeneratedContent({
      generated: { grading_policy: generatedValue },
      currentContents,
      structure,
      strategy,
      lockedFields,
    });
    assert.equal(merged.grading_policy, currentContents.grading_policy,
      `fixed scalar survives a generated ${JSON.stringify(generatedValue)}`);
  }
  // Row-array markers stay column-level: a partially locked loop is still an
  // editable entry, so it keeps merging instead of being dropped as fixed.
  const mergedLoop = mergeMissingGeneratedContent({
    generated: { course_outcomes: currentContents.course_outcomes },
    currentContents,
    structure,
    strategy,
    lockedFields,
  });
  assert.deepEqual(mergedLoop.course_outcomes, currentContents.course_outcomes);
});

test("partial snapshot: the pinned CO column is locked while the outcome resolves ok", () => {
  // lockedFields pins course_indicator in every row; course_outcome stays open.
  const partial = { course_indicator: "CI" };
  const lockedFieldsPartial = {
    course_outcomes: currentContents.course_outcomes.map((row, index) => ({
      course_indicator: `CI${index + 1}`,
    })),
  };
  assert.equal(Object.hasOwn(currentContents.course_outcomes[1], Object.keys(partial)[0]), true);
  const indicator = resolveRequestEntities({
    raw: { namedEntities: [{ phrase: "course indicator 2", kind: "course_indicator", ordinal: 2, metadataField: null }], targets: [] },
    structure,
    currentContents,
    lockedFields: lockedFieldsPartial,
  });
  assert.equal(indicator.verdict, "locked_collection");
  assert.equal(entityClarificationKind(indicator), "locked_field");
  const outcome = resolveRequestEntities({
    raw: { namedEntities: [{ phrase: "course outcome 3", kind: "course_outcome", ordinal: 3, metadataField: null }], targets: [] },
    structure,
    currentContents: {
      ...currentContents,
      course_outcomes: [
        ...currentContents.course_outcomes,
        { course_outcome: "CO3", course_indicator: "CI3" },
        { course_outcome: "CO4", course_indicator: "CI4" },
        { course_outcome: "CO5", course_indicator: "CI5" },
      ],
    },
    lockedFields: lockedFieldsPartial,
  });
  assert.equal(outcome.verdict, "ok");
  assert.equal(outcome.section, "course_outcomes");
  assert.equal(outcome.field.kind, "course_outcome");
});

test("an empty lockedFields array locks the whole collection", () => {
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [{ phrase: "course outcome 2", kind: "course_outcome", ordinal: 2, metadataField: null }], targets: [] },
    structure,
    currentContents,
    lockedFields: { course_outcomes: [] },
  });
  assert.equal(verdict.verdict, "locked_collection");
  assert.equal(entityClarificationKind(verdict), "locked_field");
});

const fixedStructure = {
  variables: [
    { name: "dean_name", label: "Approved:", locked: true, binding: "dean_name", valueSource: "program",
      aiConfig: { enabled: false }, semantic: { confirmed: true, role: "generic" } },
    { name: "program_chair_name", label: "Reviewed:", locked: true, binding: "program_chair_name", valueSource: "program",
      aiConfig: { enabled: false }, semantic: { confirmed: true, role: "generic" } },
    { name: "grading_computation", label: "Grading Computation", locked: true, binding: "grading_computation",
      valueSource: "grading", aiConfig: { enabled: false }, semantic: { confirmed: true, role: "generic" } },
    { name: "semester_academic_year", label: "Semester, Academic Year", locked: true, binding: "semester",
      valueSource: "course", aiConfig: { enabled: false }, semantic: { confirmed: true, role: "generic" } },
    { name: "course_assessment_measures", label: "IX. Course Assessment Measures", valueSource: "user",
      aiConfig: { enabled: true }, semantic: { confirmed: true, role: "rubric" } },
  ],
  loops: [
    { name: "course_requirements", label: "Course Requirements", valueSource: "calendar",
      aiConfig: { enabled: true }, semantic: { confirmed: true, role: "course_requirements" },
      fields: [
        { name: "grading_period", label: "Grading Period", locked: true, valueSource: "calendar",
          semantic: { confirmed: true, role: "requirement_period" } },
        { name: "project_tasks", label: "Project/Product/Performance Tasks", locked: false, valueSource: "user",
          semantic: { confirmed: true, role: "requirement_tasks" } },
        { name: "time_frame", label: "Time Frame", locked: true, valueSource: "calendar",
          semantic: { confirmed: true, role: "requirement_timeframe" } },
      ] },
    { name: "grading_system", label: "Grading System", valueSource: "grading", locked: true,
      aiConfig: { enabled: true }, semantic: { confirmed: true, role: "grading_system" },
      fields: [
        { name: "criteria", label: "Criteria", locked: false, valueSource: "user",
          semantic: { confirmed: true, role: "grading_criteria" } },
        { name: "percentage", label: "Percentage", locked: true, valueSource: "grading",
          semantic: { confirmed: true, role: "grading_percentage" } },
      ] },
    { name: "course_outcomes", label: "Course Outcomes", valueSource: "user", aiConfig: { enabled: true },
      semantic: { confirmed: true, role: "course_outcomes" },
      fields: [
        { name: "course_outcome", label: "Course Outcomes", binding: "course_outcomes", valueSource: "user",
          semantic: { confirmed: true, role: "course_outcome" } },
        { name: "course_indicator", label: "Course Indicators", binding: "outcome_indicator", valueSource: "user",
          semantic: { confirmed: true, role: "outcome_indicator" } },
      ] },
    { name: "review_table", label: "Review Table", valueSource: "user", aiConfig: { enabled: true },
      fields: [
        { name: "note", label: "Note", valueSource: "user", semantic: { confirmed: true, role: "generic" } },
        { name: "code", label: "Code", valueSource: "user", semantic: { confirmed: true, role: "generic" } },
      ] },
  ],
};

const fixedLockedFields = {
  dean_name: "<p>Dean</p>",
  program_chair_name: "<p>Chair</p>",
  grading_computation: "<p>Formula</p>",
  semester_academic_year: "<p>2026</p>",
  course_requirements: [
    { grading_period: "Midterm", project_tasks: "Midterm project", time_frame: "Aug" },
    { grading_period: "Final", project_tasks: "Final project", time_frame: "Oct" },
  ],
  grading_system: [
    { criteria: "Class Standing", percentage: "40%" },
    { criteria: "Examination", percentage: "30%" },
  ],
  course_outcomes: [{ course_indicator: "CI1" }, { course_indicator: "CI2" }],
  review_table: [{ note: "Pinned note" }, { note: "Another note" }],
};

const fixedContents = {
  dean_name: "<p>Dean</p>",
  program_chair_name: "<p>Chair</p>",
  grading_computation: "<p>Formula</p>",
  semester_academic_year: "<p>2026</p>",
  course_assessment_measures: "<p>Assessment rubric.</p>",
  course_requirements: fixedLockedFields.course_requirements,
  grading_system: fixedLockedFields.grading_system,
  review_table: [{ note: "Pinned note", code: "C1" }],
  course_outcomes: Array.from({ length: 5 }, (_, index) => ({
    course_outcome: `CO${index + 1}`,
    course_indicator: `CI${index + 1}`,
  })),
};

function fixedRaw(overrides = {}) {
  return strategyRaw({ targets: [], ...overrides });
}

function resolveFixedEntities(raw) {
  return resolveRequestEntities({
    raw,
    structure: fixedStructure,
    currentContents: fixedContents,
    lockedFields: fixedLockedFields,
  });
}

async function resolveFixedStrategy(raw, instruction = "probe") {
  return resolveRequestStrategy({
    instruction,
    mode: "full",
    currentContents: fixedContents,
    structure: fixedStructure,
    course: { title: "Capstone Project 2", courseCode: "IT 4113" },
    callModel: async () => raw,
    llmModel: {},
    lockedFields: fixedLockedFields,
    selectedProgramOutcomes: [],
  });
}

test("fixedEntries separates fixed scalars and fully pinned loops from editable fields", () => {
  const entries = fixedEntries(fixedStructure, fixedLockedFields);
  const byKey = (key, field = null) => entries.find(entry => entry.key === key && entry.field === field);
  assert.equal(byKey("dean_name").label, "Dean Name");
  assert.equal(byKey("program_chair_name").label, "Program Chair Name");
  assert.equal(byKey("grading_computation").label, "Grading Computation");
  assert.equal(byKey("course_requirements").kind, "table");
  assert.equal(byKey("grading_system").kind, "table");
  assert.equal(byKey("course_outcomes", "course_indicator").kind, "field");
  assert.equal(byKey("review_table", "note").kind, "field");
  // A partial loop remains editable for its unpinned sibling.
  const review = editableEntries(fixedStructure, fixedLockedFields).find(entry => entry.name === "review_table");
  assert.deepEqual(review.fields.map(field => field.name), ["code"]);
});

test("custom fixed scalars resolve as typed locked_field refusals", () => {
  for (const [phrase, section, label] of [
    ["revise the dean name", "dean_name", "Dean Name"],
    ["revise the program chair", "program_chair_name", "Program Chair Name"],
  ]) {
    const verdict = resolveFixedEntities(fixedRaw({
      targets: [{ phrase, keys: [], fieldKeys: [] }],
      unresolvedTargets: [phrase],
    }));
    assert.equal(verdict.verdict, "fixed", phrase);
    assert.equal(verdict.section, section);
    assert.equal(verdict.label, label);
    assert.equal(entityClarificationKind(verdict), "locked_field");
  }
});

test("grading computation cannot fall through to the editable assessment rubric", () => {
  const verdict = resolveFixedEntities(fixedRaw({
    targets: [{ phrase: "grading computation", keys: ["course_assessment_measures"], fieldKeys: [] }],
  }));
  assert.equal(verdict.verdict, "fixed");
  assert.equal(verdict.section, "grading_computation");
  assert.equal(verdict.label, "Grading Computation");
});

test("grading criteria resolves to the fixed grading system, not the rubric section", () => {
  const verdict = resolveFixedEntities(fixedRaw({
    targets: [{ phrase: "grading criteria", keys: ["course_assessment_measures"], fieldKeys: [] }],
  }));
  assert.equal(verdict.verdict, "fixed");
  assert.equal(verdict.section, "grading_system");
});

test("a fully pinned non-course loop resolves as a fixed table", () => {
  const phrase = "project tasks in course requirements";
  const verdict = resolveFixedEntities(fixedRaw({
    targets: [{ phrase, keys: [], fieldKeys: [] }],
    unresolvedTargets: [phrase],
  }));
  assert.equal(verdict.verdict, "fixed");
  assert.equal(verdict.section, "course_requirements");
  assert.equal(verdict.label, "Course Requirements");
});

test("a partial non-course loop fixes its pinned column and leaves the sibling editable", () => {
  const verdict = resolveFixedEntities(fixedRaw({
    targets: [],
    fixedTargets: ["review_table.note"],
  }));
  assert.equal(verdict.verdict, "fixed");
  assert.equal(verdict.section, "review_table");
  assert.equal(verdict.field, "note");
});

test("a fixed metadata scalar keeps the read_only_metadata verdict", () => {
  const verdict = resolveFixedEntities(fixedRaw({
    targets: [{ phrase: "semester and academic year", keys: ["semester_academic_year"], fieldKeys: [] }],
  }));
  assert.equal(verdict.verdict, "read_only");
  assert.equal(verdict.metadataField, "other");
  assert.equal(entityClarificationKind(verdict), "read_only_metadata");
});

test("the strategy gate refuses grading computation before it can edit the rubric", async () => {
  const result = await resolveFixedStrategy(fixedRaw({
    targets: [{ phrase: "grading computation", keys: ["course_assessment_measures"], fieldKeys: [] }],
  }), "update the grading computation");
  assert.equal(result.requiresClarification, true);
  assert.equal(result.clarificationKind, "locked_field");
  assert.match(result.clarificationPrompt, /Grading Computation is fixed/);
});

test("a compound fixed + editable request names the editable half and does not apply it", async () => {
  const result = await resolveFixedStrategy(fixedRaw({
    targets: [
      { phrase: "dean name", keys: [], fieldKeys: [] },
      { phrase: "course outcome 3", keys: ["course_outcomes"], fieldKeys: [] },
    ],
    namedEntities: [
      { phrase: "dean name", kind: "unknown", ordinal: null, metadataField: null },
      { phrase: "course outcome 3", kind: "course_outcome", ordinal: 3, metadataField: null },
    ],
    unresolvedTargets: ["dean name"],
  }), "revise the dean name and course outcome 3");
  assert.equal(result.requiresClarification, true);
  assert.equal(result.clarificationKind, "locked_field");
  assert.match(result.clarificationPrompt, /Dean Name is fixed/);
  assert.match(result.clarificationPrompt, /Course Outcomes/);
  assert.match(result.clarificationPrompt, /not applied/);
});

test("a full 5-row snapshot locks the whole collection", () => {
  const rows = [
    { course_outcome: "CO1", course_indicator: "CI1" },
    { course_outcome: "CO2", course_indicator: "CI2" },
    { course_outcome: "CO3", course_indicator: "CI3" },
    { course_outcome: "CO4", course_indicator: "CI4" },
    { course_outcome: "CO5", course_indicator: "CI5" },
  ];
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [{ phrase: "course indicator 3", kind: "course_indicator", ordinal: 3, metadataField: null }], targets: [] },
    structure,
    currentContents: { ...currentContents, course_outcomes: rows },
    lockedFields: { course_outcomes: rows },
  });
  assert.equal(verdict.verdict, "locked_collection");
  assert.equal(entityClarificationKind(verdict), "locked_field");
});
