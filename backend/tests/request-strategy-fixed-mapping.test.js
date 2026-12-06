const test = require("node:test");
const assert = require("node:assert/strict");

const { buildManagedManifest, resolveRequestEntities } = require("../src/modules/ai/generation/request-entities");
const { resolveRequestStrategy } = require("../src/modules/ai/generation/request-strategy");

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

test("a fully locked loop is absent from the catalogue", async () => {
  const pinnedStructure = {
    ...structure,
    loops: structure.loops.map(loop => loop.name === "references"
      ? { ...loop, locked: true }
      : loop),
  };
  const calls = [];
  const result = await resolveRequestStrategy({
    instruction: "refine existing COs",
    mode: "full",
    currentContents,
    structure: pinnedStructure,
    course: { title: "Networking 2", courseCode: "IT 316" },
    callModel: async args => {
      calls.push(args);
      return strategyRaw();
    },
    llmModel: {},
    lockedFields: { references: [{ citation: "Locked." }] },
    selectedProgramOutcomes: [{ id: "PO1" }],
  });
  assert.equal(result.requiresClarification ?? false, false, result.clarificationPrompt ?? "");
  assert.equal(sectionOf(calls[0], "references"), undefined);
  assert.ok(sectionOf(calls[0], "course_outcomes"));
});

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
