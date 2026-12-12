"use strict";

// End-to-end coverage of the authorized update pipeline: instruction ->
// frozen authorization -> delta-only provider call -> strict parse -> durable
// proposal -> apply. Everything outside the ai module is synthetic: provider,
// course/template context, academic settings, catalog and database are doubled
// out, so no live model, catalog or production write is reachable here.

const test = require("node:test");
const assert = require("node:assert/strict");

const { parseAndValidate } = require("../src/modules/ai/llm/parse-validate");
const { buildZodSchema } = require("../src/modules/templates");

test("Small JSON deltas are not classified as provider-busy responses", () => {
  const { looksLikeProviderBusyText } = require("../src/modules/ai/llm/retry");
  for (const text of ['{"refIds":["ref1","ref2"]}', '{"newText":"<p>Bring a laptop.</p>"}', '{}', '{"newText":"busy laboratory"}']) {
    assert.equal(looksLikeProviderBusyText(text), false);
  }
  assert.equal(looksLikeProviderBusyText("Too many requests"), true);
  assert.equal(looksLikeProviderBusyText(""), true);
});

// ---------------------------------------------------------------------------
// Provider + context doubles
// ---------------------------------------------------------------------------

const provider = { raw: [], asObject: false, calls: [], chunkedCalls: [], toolTexts: [], lookupQueries: [], sdgMapping: null, strategy: null,
  // Clarification-guard controls (handoff §43). Null by default so every other
  // test in this file uses the real classifier and finalizer unchanged.
  forcedStrategy: null, finalizeQuestion: null, forceEmptyChangeSet: false };

function scriptOutputs(values, options = {}) {
  const scope = options.scope === false ? null : options.scope ?? { clarification: null, plans: [{ sectionId: "table_instruction", action: "APPEND", ranges: [], cells: [], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 3 }] };
  provider.raw = scope ? [JSON.stringify(scope), JSON.stringify({ approved: true, clarification: null }), ...values] : values;
  provider.asObject = options.asObject === true;
  provider.calls = [];
  provider.chunkedCalls = [];
  provider.chunkedHandler = null;
  provider.toolTexts = options.toolTexts ?? [];
  provider.lookupQueries = [];
  provider.strategy = options.strategy ?? null;
}

// CitationRequestSchema is strict: every constraint is required and unknown
// keys are rejected. Scripted provider output for citation extraction must be a
// complete request, not a generation payload.
function citationRequestOutput(overrides = {}) {
  return JSON.stringify({
    allowedSourceTags: ["CSPC_LIBRARY", "OPEN_ALEX", "OAPEN"],
    excludedBookIds: [],
    excludedTitles: [],
    yearFloor: null,
    requestedCount: null,
    countMode: null,
    generalReadingTitles: [],
    ...overrides,
  });
}

// Deliberately rejected payloads log their head through console.warn; the
// diagnostics are noise in a run that expects rejection.
let diagnosticsSilenced = false;
function silenceDiagnostics() {
  if (diagnosticsSilenced) return;
  diagnosticsSilenced = true;
  console.warn = () => {};
}

// Fake one streamText call. Raw scripted text goes through the REAL
// parse-and-validate path, so strictness failures are the production ones.
function fakeGenerateOnce(args) {
  // Scope routing runs before the edit pipeline. Answer it without consuming
  // the scripted operation/generation responses this test file asserts on.
  if (args.schemaOptions?.mode === "request_strategy") {
    if (String(args.systemPrompt).includes("Independently verify")) {
      const proposed = JSON.parse(args.syllabusPrompt).proposed ?? {};
      return Promise.resolve({
        approved: true,
        coverage: proposed.coverage ?? "selection",
        wholeDocumentEvidence: proposed.wholeDocumentEvidence ?? null,
        targetKeys: proposed.targetKeys ?? [],
        excludedKeys: proposed.excludedKeys ?? [],
        action: proposed.action ?? "edit",
        confidence: 0.9,
        reason: "",
      });
    }
    return Promise.resolve(provider.strategy ?? {
      coverage: "selection",
      wholeDocumentEvidence: null,
      targets: [],
      namedEntities: [],
      excludedKeys: [],
      unresolvedTargets: [],
      action: "edit",
      requestedTermWeeks: null,
      referenceAction: "none",
      referenceSourcePolicy: "catalog_verified",
      existingContentPolicy: "preserve_existing",
      fillMissingRequested: false,
      confidence: 0.9,
    });
  }
  provider.calls.push(args);
  args.toolCollector?.push(...provider.toolTexts);
  const index = Math.min(provider.calls.length - 1, provider.raw.length - 1);
  const value = provider.raw[index];
  if (typeof value === "function") return Promise.resolve(value(args));
  if (provider.asObject) return Promise.resolve(structuredClone(value));
  return Promise.resolve(parseAndValidate(value, args.zodSchema, args.structure, args.schemaOptions));
}

const FAKE_MODEL = { provider: "fake", modelId: "fake-model" };

function stubModule(id, exports) {
  const filename = require.resolve(id);
  require.cache[filename] = {
    id: filename,
    filename,
    paths: [],
    children: [],
    loaded: true,
    exports,
  };
}

// ---------------------------------------------------------------------------
// Synthetic draft
// ---------------------------------------------------------------------------

const BASE_UPDATED_AT = new Date("2026-10-11T10:00:00.000Z");
const SAVED_UPDATED_AT = new Date("2026-10-11T10:05:00.000Z");

// Mirrors a real analyzed template: the weekly matrix loop is named by its
// binding and carries the care-week flag field, so every new row must state
// row_type. Section keys come from the template, never invented here.
const STRUCTURE = {
  loops: [
    { name: "table_instruction", semantic: { id: "f86b9573-fe0c-5311-a982-c31d1b977d30", role: "learning_plan", confirmed: true },
      binding: "table_instruction",
      fields: [
        { name: "week", semantic: { id: "d4bb7cff-aa1b-5dcf-9dcf-cfa1fbce8684", role: "week_range", confirmed: true }, label: "Week" },
        { name: "topic", semantic: { id: "2b7cdc99-e67b-5d8b-8f72-11b4a1fa4598", role: "learning_content", confirmed: true }, label: "Topic / Learning Experience" },
        { name: "row_type", semantic: { id: "6a21f51f-67f9-5bca-94e2-de51cc5e2150", role: "care_week_flag", confirmed: true }, label: "Care week", binding: "care_week_flag" },
      ],
    },
    { name: "course_outcomes", semantic: { id: "39effbb4-aa12-5a19-b806-040b68cf3e19", role: "course_outcomes", confirmed: true },
      binding: "course_outcomes",
      fields: [{ name: "code", semantic: { id: "c419b834-f195-5534-8857-abc123af3485", role: "generic", confirmed: true }, label: "Code" }, { name: "description", semantic: { id: "d541192f-066b-5e0b-bafb-ad84fe873b05", role: "generic", confirmed: true }, label: "Description" }],
    },
  ],
  variables: [{ name: "notes", semantic: { id: "0e9011e6-c258-5ce9-8f9f-3c01164e0720", role: "generic", confirmed: true }, binding: "course_policies" }],
};

const ORIGINAL_PLAN = require("../src/modules/sdg").resolveTopicSdgs({ table_instruction: [
  { week: "Week 1", topic: "Orientation and course policy", row_type: "normal", _sdgIds: "[]" },
  { week: "Weeks 2-8", topic: "Algorithms and problem solving", row_type: "normal", _sdgIds: "[]" },
  { week: "Week 9", topic: "CARE Week", row_type: "care_week", _sdgIds: "[]" },
  { week: "Weeks 10-17", topic: "Data management", row_type: "normal", _sdgIds: "[]" },
  { week: "Week 18", topic: "CARE Week", row_type: "care_week", _sdgIds: "[]" },
] }, STRUCTURE, [], "syl_test_1").contents.table_instruction;

const ORIGINAL_OUTCOMES = [
  { code: "CO1", description: "Apply algorithms to solve computing problems" },
  { code: "CO2", description: "Design data management solutions" },
];

const ORIGINAL_NOTES = "<p>Consultation hours are announced on the department board.</p>";

function createDraft(overrides = {}) {
  return {
    id: "syl_test_1",
    status: "DRAFT",
    archived: false,
    courseId: "course_1",
    programId: "curr_1",
    creatorId: "user_instructor",
    // Prisma-shaped: the row persists standardsSnapshot; there is no
    // standardsRevision column to invent.
    standardsSnapshot: { revision: "rev_1", selectedProgramOutcomes: [], managedValues: {} },
    updatedAt: BASE_UPDATED_AT,
    createdAt: BASE_UPDATED_AT,
    contents: {
      table_instruction: structuredClone(ORIGINAL_PLAN),
      course_outcomes: structuredClone(ORIGINAL_OUTCOMES),
      notes: ORIGINAL_NOTES,
    },
    template: { id: "template_1", structure: STRUCTURE, lockedFields: {} },
    courses: { courseCode: "CS101", title: "Introduction to Algorithms" },
    instructors: [{ id: "user_instructor", name: "Dr. Instructor" }],
    ...overrides,
  };
}

const COURSE = {
  courseCode: "CS101",
  title: "Introduction to Algorithms",
  description: "Algorithms, Python programming and data management.",
};

// The context gate answers one course/template per syllabus id.
const GATE = { default: null };

function useDraft(draft) {
  GATE.default = {
    course: { ...COURSE, ...(draft.courses ?? {}) },
    effectiveCourseDescription: COURSE.description,
    effectiveSelectedPO: [],
    structure: draft.template.structure,
    // The real gate returns the template at the top level as well as inside
    // context; ai.service reads its lockedFields from there.
    template: structuredClone(draft.template),
    context: {
      template: structuredClone(draft.template),
      contents: structuredClone(draft.contents),
      programs: [{ name: "Computer Science" }],
      yearLevel: 1,
    },
  };
  GATE[draft.id] = GATE.default;
}

// Seeded before the ai module is required: ai.service and update-run capture
// these bindings at require time.
stubModule("../src/shared/lib/llm-client", {
  ...require("../src/shared/lib/llm-client"),
  getVercelModel: () => FAKE_MODEL,
});
stubModule("../src/modules/ai/references", {
  findOutOfWindowCitations: require("../src/modules/ai/references").findOutOfWindowCitations,
  MAX_BOOK_SEARCHES: 5,
  createLookupBookTool: () => ({ description: "Synthetic catalog tool", execute: async ({ query }) => {
    provider.lookupQueries.push(query);
    return provider.toolTexts.join("\n");
  } }),
  isReferenceLikeEntry: () => false,
  anchoredTopicTexts: async (texts) => texts ?? [],
  isFreeOfInstructionBleed: () => true,
  parseCatalogEntries: require("../src/modules/ai/references/citation-matching").parseCatalogEntries,
  verifyReferencesCoverage: () => ({ covered: true, missing: [] }),
  repairReferencesFromCatalog: async () => ({}),
});
stubModule("../src/modules/ai/llm/llm-call", {
  ...require("../src/modules/ai/llm/llm-call"),
  generateOnce: fakeGenerateOnce,
});
stubModule("../src/modules/ai/generation/generation-context-gate", {
  ...require("../src/modules/ai/generation/generation-context-gate"),
  loadGenerationContext: async (params) => structuredClone(GATE[params.syllabusId] ?? GATE.default),
});
stubModule("../src/modules/ai/guard/generation-guards", {
  ...require("../src/modules/ai/guard/generation-guards"),
  runGenerationGuards: async () => ({ offCourse: false }),
});
stubModule("../src/modules/ai/generation/generation-plan", {
  ...require("../src/modules/ai/generation/generation-plan"),
  buildGenerationPlan: async ({ structure, mode, targetSection, includeKeys }) => ({
    lockedFieldsForRun: {},
    resolvedLockedFields: {},
    schemaOptions: {
      mode,
      targetSection: mode === "section" && targetSection ? targetSection.trim() : undefined,
      includeKeys,
      lockedFields: {},
    },
    formulaHostKey: null,
    zodSchema: buildZodSchema(structure, { mode, lockedFields: {} }),
    jsonShapeGuide: "{}",
    selectedSectionHint: "",
    semesterContext: "1st Semester, AY 2026-2027",
    // Authoritative term length for the synthetic course: 18 teaching weeks.
    planningContext: {
      weeks: 18,
      semester: "1st Semester",
      programs: [{ name: "Computer Science" }],
      yearLevel: 1,
      onsitePct: 70,
      offsitePct: 30,
      courseCode: "CS101",
    },
    includesReferences: false,
  }),
});
stubModule("../src/modules/ai/generation/generate-chunked", {
  ...require("../src/modules/ai/generation/generate-chunked"),
  generateFullChunked: async (args) => {
    provider.chunkedCalls.push(args);
    if (provider.chunkedHandler) return provider.chunkedHandler(args);
    throw new Error("whole-draft chunked regeneration must not run for an authorized update");
  },
});

// Deterministic controls for the two clarification guards. The real classifier
// and citation finalizer stay the default; the §43 tests opt in through these
// flags, so the classifier itself is never edited (request-strategy.test.js
// keeps testing it unchanged).
const realRequestStrategy = require("../src/modules/ai/generation/request-strategy");
stubModule("../src/modules/ai/generation/request-strategy", {
  ...realRequestStrategy,
  resolveRequestStrategy: async (args) => provider.forcedStrategy
    ? structuredClone(provider.forcedStrategy)
    : realRequestStrategy.resolveRequestStrategy(args),
});
const realReferencePostprocess = require("../src/modules/ai/generation/reference-postprocess");
stubModule("../src/modules/ai/generation/reference-postprocess", {
  ...realReferencePostprocess,
  finalizeScopedCitationGroups: async (groups, currentContents, structure, options) => {
    const result = await realReferencePostprocess.finalizeScopedCitationGroups(groups, currentContents, structure, options);
    if (provider.forceEmptyChangeSet && groups[0]) {
      // The live shape is an operations group whose value list came back empty.
      // Keep it mergeable/validatable so the post-validation flag is the only
      // behavior under test here.
      groups[0].changes = { values: [] };
      groups[0].operation = "REFINE";
      groups[0].authorization = {
        mode: "document_operations",
        targetSection: groups[0].targetSection,
        operations: [],
        definition: [...(structure.loops ?? []), ...(structure.variables ?? [])].find(entry => entry.name === groups[0].targetSection),
      };
    }
    if (provider.finalizeQuestion) {
      const question = structuredClone(provider.finalizeQuestion);
      if (groups[0]) groups[0].metadata = { ...groups[0].metadata, clarification: question };
      options.partialFulfillment = { question };
    }
    return result;
  },
});

function resetClarificationFlags() {
  provider.forcedStrategy = null;
  provider.finalizeQuestion = null;
  provider.forceEmptyChangeSet = false;
}

// A classified strategy that routes a full-mode request to a bounded subset.
function forcedNarrowStrategy(overrides = {}) {
  return {
    strategy: "operations",
    action: "edit",
    coverage: "selection",
    requiresClarification: false,
    sectionKeys: [],
    scopeKeys: ["suggested_additional_references"],
    referenceActions: ["add"],
    referenceAction: "add",
    fillMissingRequested: false,
    fillFieldKeys: {},
    regenerateKeys: [],
    fillMissingKeys: [],
    requestedTermWeeks: null,
    preserveExplicit: false,
    ...overrides,
  };
}

const partialQuestion = {
  kind: "unsupported_selection",
  bookIds: ["book_a", "book_b", "book_c"],
  supportedBookIds: [],
  reason: "requested_addition_count_unmet",
  options: ["exclude", "move_to_suggested_additional_references"],
  titles: { book_a: "Book A", book_b: "Book B", book_c: "Book C" },
};

const realSdgMapping = require("../src/modules/sdg/semantic-mapping").mapDocumentSdgs;
stubModule("../src/modules/sdg/semantic-mapping", {
  mapDocumentSdgs: (contents, structure, options = {}) => realSdgMapping(contents, structure, { ...options,
    callModel: async fields => provider.sdgMapping
      ? provider.sdgMapping(fields)
      : ({ fields: fields.map(field => ({ id: field.id, status: "none", ids: [], ranges: [], reason: "Synthetic rows carry no SDG annotations" })) }),
  }),
});
// Re-export the stub through the public module boundary captured by ai.service.
const sdgPublic = require("../src/modules/sdg");
stubModule("../src/modules/sdg", { ...sdgPublic, ...require("../src/modules/sdg/semantic-mapping") });

const ai = require("../src/modules/ai/ai.service");
const updateRun = require("../src/modules/ai/generation/update-run");
const { applyAiUpdate } = require("../src/modules/syllabus/services/ai-update-apply.service");
const { prisma } = require("../src/shared/lib/db");

/**
 * Fake prisma for the durable proposal store and the version-checked draft
 * write. `$transaction` hands back the same client; `updateMany` matches only
 * while updatedAt still agrees, so optimistic concurrency stays real.
 * `syllabusAiUpdate` is installed as a delegate: the checked-in client in this
 * worktree predates the model.
 */
function withDb(initialSyllabus) {
  const state = {
    ...initialSyllabus,
    contents: structuredClone(initialSyllabus.contents),
    template: structuredClone(initialSyllabus.template),
    updatedAt: initialSyllabus.updatedAt ?? BASE_UPDATED_AT,
  };
  const aiUpdates = new Map();
  const patches = [];
  const assign = (target, key, value) => {
    patches.push([target, key, Object.prototype.hasOwnProperty.call(target, key), target[key]]);
    target[key] = value;
  };
  const restore = () => {
    for (const [target, key, existed, original] of patches.reverse()) {
      if (existed) target[key] = original;
      else delete target[key];
    }
    patches.length = 0;
  };

  assign(prisma, "$transaction", async (fn) => fn(prisma));
  assign(prisma.syllabus, "findUnique", async () => ({
    ...state,
    contents: structuredClone(state.contents),
  }));
  assign(prisma.syllabus, "updateMany", async ({ where, data }) => {
    const expected = where?.updatedAt;
    if (expected && new Date(expected).getTime() !== state.updatedAt.getTime()) {
      return { count: 0 };
    }
    Object.assign(state, structuredClone(data), { updatedAt: SAVED_UPDATED_AT });
    return { count: 1 };
  });
  assign(prisma.syllabus, "update", async ({ data }) => {
    Object.assign(state, structuredClone(data), { updatedAt: new Date("2026-10-11T10:10:00.000Z") });
    return { ...state, contents: structuredClone(state.contents) };
  });
  assign(prisma.programCourse, "findFirst", async () => null);
  assign(prisma, "syllabusAiUpdate", {
    create: async ({ data }) => {
      const record = { ...data, createdAt: new Date(), updatedAt: new Date() };
      aiUpdates.set(record.id, record);
      return record;
    },
    findUnique: async ({ where }) => {
      if (where.id) return aiUpdates.get(where.id) ?? null;
      if (where.requestId) {
        return [...aiUpdates.values()].find((r) => r.requestId === where.requestId) ?? null;
      }
      return null;
    },
    update: async ({ where, data }) => {
      const record = aiUpdates.get(where.id);
      if (!record) throw Object.assign(new Error("Record not found"), { code: "P2025" });
      Object.assign(record, data);
      return record;
    },
  });

  return { state, aiUpdates, restore };
}

const INSTRUCTOR = { id: "user_instructor", name: "Dr. Instructor", role: "INSTRUCTOR" };

function generationParams(draft, extra) {
  return {
    // Keep the stored v2 contract coverage; v3 has its own operation tests.
    deps: { operationVersion: 2 },
    syllabusId: draft.id,
    actorId: "user_instructor",
    baseUpdatedAt: draft.updatedAt.toISOString(),
    standardsRevision: "rev_1",
    requestId: `req_${Math.random().toString(36).slice(2)}`,
    mode: "full",
    currentContents: structuredClone(draft.contents),
    ...extra,
  };
}

function appendInstruction(quantity, topics) {
  const words = { 2: "two", 3: "three" };
  return `Add ${words[quantity] ?? quantity} more rows to the learning plan covering ${topics.join(", ")}.`;
}

test("Real Learning Plan fields append three distinct rows and reject unchanged regeneration without persistence", async () => {
  const names = ["desired_learning_outcomes", "content_area", "resources_materials", "teaching_and_learning_activities", "assessment_tasks", "references", "time_frame_and_contact_hours"];
  // learning_outcome is a rich-text role: saved values are HTML. The unchanged-
  // regeneration guard compares normalized content, so a plain-text fixture
  // would look like a rewrite on round-trip.
  const row = (week, topic) => ({ ...Object.fromEntries(names.map((name) => [name, name === "time_frame_and_contact_hours" ? `Week ${week}` : name === "content_area" ? topic : name === "desired_learning_outcomes" ? "<p>Python practice</p>" : "Python practice"])), _sdgIds: "[]" });
  const original = [row(1, "Orientation"), row(2, "Algorithms"), row(9, "CARE"), row(10, "Functions"), row(19, "Legacy material")];
  const draft = createDraft();
  draft.template = structuredClone(draft.template);
  // The synthetic rows put "Python practice" in every text column. A
  // references-role column would require grounded catalog citations for every
  // added row; citation grounding has its own coverage in RF01/RF02, so this
  // fixture keeps the column as free text rather than declaring non-citations.
  draft.template.structure.loops[0] = { name: "learning_plan", semantic: { id: "6c88509c-d6f9-5f5e-91e6-8fa44b40d790", role: "learning_plan", confirmed: true }, fields: names.map((name, index) => ({ name, semantic: { id: `33444444-1111-4111-8111-11111111111${index}`, role: ["learning_outcome", "learning_content", "resources", "learning_activity", "assessment", "generic", "week_range"][index], confirmed: true } })) };
  delete draft.contents.table_instruction;
  draft.contents.learning_plan = require("../src/modules/sdg").resolveTopicSdgs({ learning_plan: original }, draft.template.structure, [], draft.id).contents.learning_plan;
  original.splice(0, original.length, ...structuredClone(draft.contents.learning_plan));
  useDraft(draft);
  const db = withDb(draft);
  try {
    const additions = [row(11, "Python testing"), row(12, "Python files"), row(13, "Python data")];
    scriptOutputs([JSON.stringify({ newRows: additions })], { scope: { clarification: null, plans: [{ sectionId: "learning_plan", action: "APPEND", ranges: [], cells: [], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 3 }] } });
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, { targetSection: "learning_plan", instruction: "Add at least 3 more rows to the Learning Plan. Do NOT rewrite existing content." }));
    assert.equal(db.aiUpdates.size, 1);
    assert.match(provider.calls[0].syllabusPrompt, /time_frame_and_contact_hours/);
    const applied = await applyAiUpdate({ syllabusId: draft.id, proposalId: result.proposal.proposalId, user: INSTRUCTOR });
    assert.equal(applied.contents.learning_plan.length, 8);
    assertOriginalsIntact(applied.contents.learning_plan, original);
    assert.deepEqual(applied.contents.learning_plan.map((row) => row.time_frame_and_contact_hours), ["Week 1", "Week 2", "Week 9", "Week 10", "Week 11", "Week 12", "Week 13", "Week 19"]);
    useDraft(db.state);
    scriptOutputs([JSON.stringify({ rows: db.state.contents.learning_plan.map(row => Object.fromEntries(Object.entries(row).filter(([key]) => !key.startsWith("_") || key === "_sdgIds"))) })], { scope: { clarification: null, plans: [{ sectionId: "learning_plan", action: "REGENERATE", ranges: [], cells: [], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 1 }] } });
    await assert.rejects(ai.generateSyllabusSuggestion(generationParams(db.state, { targetSection: "learning_plan", instruction: "Regenerate only the Learning Plan. Preserve every other section." })), /unchanged.*No new version/);
    assert.equal(provider.calls.length, 4, "scope resolution, verification and one bounded retry of an unchanged regeneration");
    assert.equal(db.aiUpdates.size, 1, "no unchanged proposal persisted");
    assert.deepEqual(db.state.contents, applied.contents);
    scriptOutputs([JSON.stringify({ newRows: [row(20, "Outside term")] })], { scope: { clarification: null, plans: [{ sectionId: "learning_plan", action: "APPEND", ranges: [], cells: [], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 1, requiredValues: [{ field: "time_frame_and_contact_hours", value: "Week 20" }] }] } });
    await assert.rejects(ai.generateSyllabusSuggestion(generationParams(db.state, { targetSection: "learning_plan", instruction: "Add one new Python row in Week 20." })), /outside the course term/);
    assert.equal(provider.calls.length, 0, "an out-of-term request is rejected before any generation call");
    assert.equal(db.aiUpdates.size, 1);
  } finally { db.restore(); }
});

function sameRow(a, b) {
  try {
    assert.deepEqual(Object.fromEntries(Object.entries(a).filter(([key]) => !key.startsWith("_"))), Object.fromEntries(Object.entries(b).filter(([key]) => !key.startsWith("_"))));
    return true;
  } catch (_) {
    return false;
  }
}

// Ordered-subsequence proof: the originals survive byte-identical, in order,
// whatever the merger did with the additions between them.
function assertOriginalsIntact(rows, originals) {
  let cursor = 0;
  for (const row of rows) {
    if (cursor < originals.length && sameRow(row, originals[cursor])) {
      for (const [key, value] of Object.entries(originals[cursor])) assert.deepEqual(row[key], value, `original ${key} is preserved`);
      cursor += 1;
    }
  }
  assert.equal(cursor, originals.length, "every original row must survive in order");
}

// ---------------------------------------------------------------------------

test("an authorized edit persists no selection summary even when books are selected", async () => {
  // The derived display-only selection summary was removed end-to-end. The
  // selection still reaches the guard/injection machinery, but no summary is
  // attached to the durable proposal — inert or resolved alike.
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const newRows = [
    { week: "Week 10", topic: "Graph traversal", row_type: "normal", _sdgIds: "[]" },
    { week: "Week 11", topic: "Shortest paths", row_type: "normal", _sdgIds: "[]" },
    { week: "Week 12", topic: "Dynamic programming", row_type: "normal", _sdgIds: "[]" },
  ];
  scriptOutputs([JSON.stringify({ newRows })]);
  try {
    const result = await ai.generateSyllabusSuggestion(
      generationParams(draft, {
        targetSection: "table_instruction",
        instruction: appendInstruction(3, ["graph traversal", "shortest paths", "dynamic programming"]),
        selectedBookIds: ["missing-book-a", "missing-book-b"],
        exclusiveBooks: false,
      }),
    );
    const group = result.proposal.groups[0];
    assert.equal(group.metadata?.selectionSummary, undefined,
      "the display-only selection summary is not persisted on the proposal");
  } finally { db.restore(); }
});

test("PIPE01: an APPEND instruction generates a delta-only proposal and applies three rows with originals intact", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  const newRows = [
    { week: "Week 10", topic: "Graph traversal", row_type: "normal", _sdgIds: "[]" },
    { week: "Week 11", topic: "Shortest paths", row_type: "normal", _sdgIds: "[]" },
    { week: "Week 12", topic: "Dynamic programming", row_type: "normal", _sdgIds: "[]" },
  ];
  scriptOutputs([JSON.stringify({ newRows })]);

  try {
    const result = await ai.generateSyllabusSuggestion(
      generationParams(draft, {
        targetSection: "table_instruction",
        instruction: appendInstruction(3, ["graph traversal", "shortest paths", "dynamic programming"]),
        onEvent: (type, message) => events.push({ type, message }),
      }),
    );

    // One target-resolution call followed by one authorized delta.
    assert.equal(provider.calls.length, 3);
    assert.equal(provider.chunkedCalls.length, 0);
    const call = provider.calls[2];
    assert.equal(call.schemaOptions.mode, "delta");
    assert.equal(call.schemaOptions.noCoercion, true, "delta runs must not be coerced or padded");
    assert.equal(call.schemaOptions.targetSection, "table_instruction");
    assert.match(call.systemPrompt, /Return only the authorized delta/);
    assert.match(call.syllabusPrompt, /OUTPUT JSON SHAPE/);
    assert.match(call.syllabusPrompt, /"week": "\.\.\."/);
    assert.match(call.syllabusPrompt, /"topic": "\.\.\."/);
    assert.match(call.syllabusPrompt, /Never return the existing rows/);
    assert.match(call.syllabusPrompt, /AUTHORIZED TARGET \(fixed before generation/);
    assert.match(call.syllabusPrompt, /Course code: CS101/, "canonical course context is stated");
    const outcomesContext = await call.tools.readSyllabusSection.execute({ sectionId: STRUCTURE.loops[1].semantic.id });
    assert.deepEqual(outcomesContext.content, ORIGINAL_OUTCOMES, "the saved outcomes are available through read-only context tools");
    assert.match(call.syllabusPrompt, /Week 1 to Week 18/, "term length comes from the course context");

    // The proposal is durable and carries the server-frozen authorization.
    assert.ok(result.proposal?.proposalId);
    assert.equal(db.aiUpdates.size, 1);
    const group = result.proposal.groups[0];
    assert.equal(group.operation, "APPEND");
    assert.equal(group.authorization.mode, "append_rows");
    assert.deepEqual(group.changes, newRows);
    assert.equal(group.minimumAdditions, 3);
    assert.equal(result.suggestion.table_instruction.length, 8);
    assert.equal(events.filter((e) => e.type === "authorized").length, 1);

    const applied = await applyAiUpdate({
      syllabusId: draft.id,
      proposalId: result.proposal.proposalId,
      groupIds: [group.id],
      user: INSTRUCTOR,
    });

    assert.equal(applied.message, "AI update applied successfully");
    const rows = applied.contents.table_instruction;
    assert.equal(rows.length, 8);
    assertOriginalsIntact(rows, ORIGINAL_PLAN);
    for (const added of newRows) {
      assert.ok(rows.some((row) => sameRow(row, added)), `${JSON.stringify(added)} must be present`);
    }
    // Chronological merge, not a blind tail-append: the closing CARE week stays last.
    assert.deepEqual(rows[rows.length - 1], ORIGINAL_PLAN[4]);
    // Sections outside the authorized target stay byte-identical.
    assert.deepEqual(applied.contents.course_outcomes, ORIGINAL_OUTCOMES);
    assert.equal(applied.contents.notes, ORIGINAL_NOTES);
    assert.equal(applied.updatedAt, SAVED_UPDATED_AT.toISOString());
  } finally {
    db.restore();
  }
});

test("RB01/RB02: rubric generation and apply insert criteria or levels inside the existing table", async () => {
  const original = '<p>Keep this introduction.</p><table><tr><th>Criterion</th><th>Excellent</th><th>Needs work</th></tr><tr><td>Accuracy</td><td>Correct</td><td>Errors</td></tr></table><p>Keep this footer.</p>';
  for (const [instruction, output, mode] of [
    ["Add an Efficiency criterion to the rubric while preserving existing descriptors.", { criteria: [{ criterionName: "Efficiency", descriptors: { Excellent: "Linear time", "Needs work": "Repeated scans" } }] }, "append_rubric_criterion"],
    ["Add a Satisfactory performance level to the rubric. Preserve existing content.", { levels: [{ levelName: "Satisfactory", levelDescriptors: { Accuracy: "Mostly correct" } }] }, "append_rubric_level"],
  ]) {
    const draft = createDraft();
    draft.template = structuredClone(draft.template);
    draft.template.structure.variables.push({ name: "rubric", type: "richtext" });
    draft.contents.rubric = original;
    useDraft(draft);
    const db = withDb(draft);
    scriptOutputs([JSON.stringify(output)], { scope: { clarification: null, plans: [{ sectionId: "rubric", action: mode === "append_rubric_criterion" ? "ADD_TABLE_ROWS" : "ADD_TABLE_COLUMNS", ranges: [], cells: [], rowIndex: null, field: null, tableTarget: { tableIndex: 0, headerRowIndex: 0, criterionRowIndices: [1] }, minimumAdditions: 1 }] } });
    try {
      const generated = await ai.generateSyllabusSuggestion(generationParams(draft, { targetSection: "rubric", instruction }));
      const group = generated.proposal.groups[0];
      assert.equal(group.authorization.mode, mode === "append_rubric_criterion" ? "content_table_rows" : "content_table_columns");
      const applied = await applyAiUpdate({ syllabusId: draft.id, proposalId: generated.proposal.proposalId, groupIds: [group.id], user: INSTRUCTOR });
      assert.ok(applied.contents.rubric.startsWith("<p>Keep this introduction.</p>"));
      assert.ok(applied.contents.rubric.endsWith("<p>Keep this footer.</p>"));
      assert.ok(applied.contents.rubric.includes("<td>Accuracy</td><td>Correct</td><td>Errors</td>"));
      assert.ok(applied.contents.rubric.includes(mode === "append_rubric_criterion" ? "<td>Efficiency</td>" : "<th>Satisfactory</th>"));
      assert.deepEqual(applied.contents.table_instruction, ORIGINAL_PLAN);
    } finally { db.restore(); }
  }
});

test("imported rubric: semantic target resolution and delta apply preserve repeated text in other tables", async () => {
  const original = '<p>First rubric</p><table><tr><td>Content</td><td><b>Complete</b></td></tr></table><p>Final rubric</p><table><tr><td>Content</td><td><span style="font:11pt Arial">Complete</span></td></tr></table>';
  const draft = createDraft();
  draft.template = structuredClone(draft.template);
  const semanticId = "71846c1c-dec0-432b-a930-e03c2357edc1";
  draft.template.structure.variables.push({ name: "imported_assessment", type: "richtext", semantic: { id: semanticId, role: "rubric", confirmed: true } });
  draft.contents.imported_assessment = original;
  useDraft(draft);
  const db = withDb(draft);
  const range = { nodeId: "node_section_text_text_5", findText: "Complete" };
  scriptOutputs([
    JSON.stringify({ clarification: null, plans: [{ sectionId: semanticId, action: "REFINE", ranges: [range], cells: [], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 1 }] }),
    JSON.stringify({ approved: true, clarification: null }),
    JSON.stringify({ clarification: null, edits: [{ ...range, replaceText: "Complete computing proposal" }] }),
  ], { scope: false });
  try {
    const generated = await ai.generateSyllabusSuggestion(generationParams(draft, { targetSection: semanticId, instruction: "Make only the final rubric Content descriptor more measurable. Preserve the first rubric." }));
    const group = generated.proposal.groups[0];
    assert.equal(group.authorization.mode, "content_ranges");
    assert.deepEqual(group.authorization.ranges, [range]);
    assert.equal(provider.calls.length, 3);
    assert.equal(db.state.contents.imported_assessment, original);
    const applied = await applyAiUpdate({ syllabusId: draft.id, proposalId: generated.proposal.proposalId, groupIds: [group.id], user: INSTRUCTOR });
    assert.equal(applied.contents.imported_assessment, original.replace('>Complete</span>', '>Complete computing proposal</span>'));
    assert.deepEqual(applied.contents.table_instruction, ORIGINAL_PLAN);
  } finally { db.restore(); }
});

test("RF01/RF02: reference generation grounds three additions and preserves adjacent lists; missing catalog evidence rejects", async (context) => {
  const original = '<p>Tools</p><ul><li>Python</li></ul><p>References</p><ul><li>Existing reference</li></ul><p>Keep footer</p>';
  const citations = ["Author. 2025. Graph Algorithms. Publisher.", "Author. 2025. Dynamic Programming. Publisher.", "Author. 2025. Data Structures. Publisher."];
  // The apply-time policy check resolves each new bibliography line back to a
  // catalog record. Stand in for the database read with the same records the
  // fake lookup tool returned, so this fixture never reaches a live catalog.
  const catalogBooks = citations.map((citation, index) => ({
    id: `ref${index + 1}`,
    title: ["Graph Algorithms", "Dynamic Programming", "Data Structures"][index],
    publishYear: 2025,
    publisher: "Publisher",
    authors: [{ name: "Author" }],
    sourceTags: ["CSPC_LIBRARY"],
    sourceUrls: [],
  }));
  context.mock.method(require("../src/modules/book-lookup"), "resolveCatalogCandidates", async () => catalogBooks);
  const draft = createDraft();
  draft.template = structuredClone(draft.template);
  draft.template.structure.variables.push({ name: "references", semantic: { id: "11d12d32-45e1-5c44-a822-42607f4889ce", role: "references", confirmed: true }, binding: "references", type: "richtext" });
  draft.contents.references = original;
  useDraft(draft);
  const db = withDb(draft);
  try {
    // Citation extraction runs before the reference generation call. Its answer
    // is a complete, current-schema request; the refIds payload belongs to the
    // generation call, which follows it.
    scriptOutputs([citationRequestOutput(), JSON.stringify({ refIds: ["ref1", "ref2", "ref3"] })], { scope: { clarification: null, plans: [{ sectionId: "references", action: "APPEND", ranges: [], cells: [], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 3, insertionNodeId: "node_section_text_text_3" }] }, toolTexts: citations.map((citation, index) => `${index + 1}. Title: Book ${index + 1} | RefId: ref${index + 1} | Citation: ${citation}`) });
    const generated = await ai.generateSyllabusSuggestion(generationParams(draft, { targetSection: "references", instruction: "Add at least 3 more references. Do not rewrite existing content." }));
    assert.deepEqual(provider.calls[0].tools, {});
    assert.match(provider.calls[3].syllabusPrompt, /SERVER-VERIFIED CATALOG/);
    assert.equal(provider.lookupQueries.length, 1, "stop searching once the requested number of unique references is available");
    assert.ok(draft.contents.table_instruction.some((row) => row.topic === provider.lookupQueries[0]), "search one existing course topic, not a compound title and description");
    const group = generated.proposal.groups[0];
    assert.equal(group.minimumAdditions, 3);
    const applied = await applyAiUpdate({ syllabusId: draft.id, proposalId: generated.proposal.proposalId, groupIds: [group.id], user: INSTRUCTOR });
    assert.equal(applied.contents.references, original.replace("<li>Existing reference</li>", `<li>Existing reference</li>${citations.map((citation) => `<li>${citation}</li>`).join("")}`));
    useDraft(db.state);
    scriptOutputs([citationRequestOutput()], { scope: { clarification: null, plans: [{ sectionId: "references", action: "APPEND", ranges: [], cells: [], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 3, insertionNodeId: "node_section_text_text_3" }] } });
    await assert.rejects(ai.generateSyllabusSuggestion(generationParams(db.state, { targetSection: "references", instruction: "Add at least 3 more references. Preserve existing content." })), /fewer than 3 new verified references/);
    assert.equal(provider.calls.length, 3, "scope resolution, verification and citation-request extraction before the empty catalog rejects");
    assert.ok(provider.lookupQueries.length <= 5, "catalog shortage searches remain bounded");
  } finally { db.restore(); }
});

test("PIPE02: a payload that re-emits saved rows or breaks the delta schema fails within 3 bounded attempts and stores no proposal", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  scriptOutputs([
    // Attempt 1: echoes the saved section next to the delta — an unknown key.
    JSON.stringify({
      newRows: [
        { week: "Week 10", topic: "Graph traversal", row_type: "normal", _sdgIds: "[]" },
        { week: "Week 11", topic: "Shortest paths", row_type: "normal", _sdgIds: "[]" },
        { week: "Week 12", topic: "Dynamic programming", row_type: "normal", _sdgIds: "[]" },
      ],
      table_instruction: structuredClone(ORIGINAL_PLAN),
    }),
    // Attempt 2: below the quantity the instructor stated.
    JSON.stringify({ newRows: [{ week: "Week 10", topic: "Graph traversal", row_type: "normal", _sdgIds: "[]" }] }),
    // Attempt 3: a blank authorized cell.
    JSON.stringify({
      newRows: [
        { week: "Week 10", topic: "Graph traversal", row_type: "normal", _sdgIds: "[]" },
        { week: "Week 11", topic: "", row_type: "normal", _sdgIds: "[]" },
        { week: "Week 12", topic: "Dynamic programming", row_type: "normal", _sdgIds: "[]" },
      ],
    }),
  ]);
  silenceDiagnostics();

  try {
    await assert.rejects(
      async () => {
        await ai.generateSyllabusSuggestion(
          generationParams(draft, {
            targetSection: "table_instruction",
            instruction: appendInstruction(3, ["graph traversal", "shortest paths", "dynamic programming"]),
            onEvent: (type, message) => events.push({ type, message }),
          }),
        );
      },
      (err) => {
        assert.equal(err.status, 422);
        assert.match(err.message, /could not produce the authorized change for "table_instruction"/);
        return true;
      },
    );

    // The bound this protects is per authorized target: one initial attempt plus
    // MAX_REPAIR_ATTEMPTS. Counting every provider call conflated that with the
    // classifier/verifier/judge stages that surround the run, so the attempts are
    // identified by their task prompt instead of a pipeline-wide total.
    assert.equal(updateRun.MAX_REPAIR_ATTEMPTS, 2);
    const attempts = provider.calls.filter(call => /^TASK: APPEND ONLY/.test(String(call.syllabusPrompt)));
    assert.equal(attempts.length, updateRun.MAX_REPAIR_ATTEMPTS + 1);
    assert.equal(provider.chunkedCalls.length, 0);
    assert.equal(db.aiUpdates.size, 0, "a failed run must never reach durable storage");
    assert.deepEqual(db.state.contents, draft.contents, "the draft is untouched");
    assert.equal(events.filter((e) => e.type === "repair").length, 2);
    assert.equal(events.some((e) => e.type === "validation_failed"), true);

    // Repairs fix the payload only: the target is restated, never widened.
    assert.match(attempts[1].syllabusPrompt, /PREVIOUS OUTPUT REJECTED/);
    assert.match(attempts[1].syllabusPrompt, /AUTHORIZED TARGET \(cannot change\)/);
    assert.match(attempts[2].syllabusPrompt, /Do NOT add, remove, rename or re-target/);
    for (const attempt of attempts) {
      assert.equal(attempt.schemaOptions.targetSection, "table_instruction");
      assert.match(attempt.syllabusPrompt, /append_rows.*table_instruction|APPEND ONLY.*table_instruction/);
    }
  } finally {
    db.restore();
  }
});

test("PIPE10: an append with no explicit quantity still requires a genuinely new row", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  scriptOutputs([JSON.stringify({ newRows: [Object.fromEntries(Object.entries(ORIGINAL_PLAN[0]).filter(([key]) => key !== "_rowId"))] })], { scope: { clarification: null, plans: [{ sectionId: "table_instruction", action: "APPEND", ranges: [], cells: [], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 1 }] } });
  try {
    await assert.rejects(ai.generateSyllabusSuggestion(generationParams(draft, {
      targetSection: "table_instruction", instruction: "Add more rows to the learning plan. Preserve existing content.",
    })), /qualifying additions/);
    assert.equal(provider.calls.length, 5);
    assert.equal(db.aiUpdates.size, 0);
  } finally { db.restore(); }
});

test("PIPE03: non-JSON provider output is a bounded failure, and the next run still works", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  scriptOutputs([
    "Sure! I added three rows to your learning plan, please review it in the editor.",
    "```definitely not json```",
    "",
  ]);
  silenceDiagnostics();

  try {
    await assert.rejects(
      async () => {
        await ai.generateSyllabusSuggestion(
          generationParams(draft, {
            targetSection: "table_instruction",
            instruction: appendInstruction(3, ["graph traversal", "shortest paths", "dynamic programming"]),
          }),
        );
      },
      (err) => {
        assert.equal(err.status, 422);
        assert.match(err.message, /AI returned invalid JSON/);
        return true;
      },
    );
    assert.equal(provider.calls.length, 5);
    assert.equal(db.aiUpdates.size, 0);

    // Nothing is poisoned by the failure: a fresh run on the same draft applies.
    scriptOutputs([
      JSON.stringify({
        newRows: [
          { week: "Week 13", topic: "Hash tables", row_type: "normal", _sdgIds: "[]" },
          { week: "Week 14", topic: "Balanced trees", row_type: "normal", _sdgIds: "[]" },
          { week: "Week 15", topic: "Graph cuts", row_type: "normal", _sdgIds: "[]" },
        ],
      }),
    ]);
    const result = await ai.generateSyllabusSuggestion(
      generationParams(db.state, {
        targetSection: "table_instruction",
        instruction: appendInstruction(3, ["hash tables", "balanced trees", "graph cuts"]),
      }),
    );
    assert.equal(db.aiUpdates.size, 1);
    const applied = await applyAiUpdate({
      syllabusId: draft.id,
      proposalId: result.proposal.proposalId,
      user: INSTRUCTOR,
    });
    assert.equal(applied.contents.table_instruction.length, 8);
    assertOriginalsIntact(applied.contents.table_instruction, ORIGINAL_PLAN);
  } finally {
    db.restore();
  }
});

test("PIPE04: content outside the authorized target is rejected instead of proposed", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  // Schema-valid, and even well written — but Week 9 is an institutional CARE
  // week, so the domain check rejects it and no attempt may widen the scope.
  const careWeekPayload = JSON.stringify({
    newRows: [
      { week: "Week 9", topic: "Midterm coaching drill", row_type: "normal", _sdgIds: "[]" },
      { week: "Week 10", topic: "Graph traversal", row_type: "normal", _sdgIds: "[]" },
      { week: "Week 11", topic: "Shortest paths", row_type: "normal", _sdgIds: "[]" },
    ],
  });
  scriptOutputs([careWeekPayload, careWeekPayload, careWeekPayload]);

  try {
    await assert.rejects(
      async () => {
        await ai.generateSyllabusSuggestion(
          generationParams(draft, {
            targetSection: "table_instruction",
            instruction: appendInstruction(3, ["graph traversal", "shortest paths", "midterm coaching"]),
            onEvent: (type, message) => events.push({ type, message }),
          }),
        );
      },
      (err) => {
        assert.equal(err.status, 422);
        assert.match(err.message, /CARE week/);
        return true;
      },
    );
    assert.equal(provider.calls.length, 5);
    assert.equal(db.aiUpdates.size, 0);
    assert.equal(events.some((e) => e.type === "validation_failed"), true);
  } finally {
    db.restore();
  }
});

test("PIPE05: an ambiguous REFINE clarifies during target resolution and stores no proposal", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  scriptOutputs([], { scope: { clarification: "Which row should change?", plans: [] } });

  try {
    await assert.rejects(
      async () => {
        await ai.generateSyllabusSuggestion(
          generationParams(draft, {
            targetSection: "table_instruction",
            instruction: "Refine the wording of the learning plan.",
            onEvent: (type, message) => events.push({ type, message }),
          }),
        );
      },
      (err) => {
        assert.equal(err.status, 422);
        assert.equal(err.requiresClarification, true);
        assert.match(err.message, /Which row should change/);
        return true;
      },
    );
    assert.equal(provider.calls.length, 1, "no replacement wording is generated before clarification");
    assert.equal(provider.chunkedCalls.length, 0);
    assert.equal(db.aiUpdates.size, 0);
    assert.equal(db.aiUpdates.size, 0);
  } finally {
    db.restore();
  }
});

test("PIPE06: apply is idempotent and a repeated requestId reuses the stored proposal", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const newRows = [
    { week: "Week 10", topic: "Graph traversal", row_type: "normal", _sdgIds: "[]" },
    { week: "Week 11", topic: "Shortest paths", row_type: "normal", _sdgIds: "[]" },
    { week: "Week 12", topic: "Dynamic programming", row_type: "normal", _sdgIds: "[]" },
  ];
  scriptOutputs([JSON.stringify({ newRows })]);
  const params = generationParams(draft, {
    targetSection: "table_instruction",
    requestId: "req_pipe06_idempotent",
    instruction: appendInstruction(3, ["graph traversal", "shortest paths", "dynamic programming"]),
  });

  try {
    const first = await ai.generateSyllabusSuggestion(params);
    const applied = await applyAiUpdate({
      syllabusId: draft.id,
      proposalId: first.proposal.proposalId,
      user: INSTRUCTOR,
    });
    assert.equal(applied.contents.table_instruction.length, 8);

    // Replayed apply: the receipt answers and nothing is added.
    const replay = await applyAiUpdate({
      syllabusId: draft.id,
      proposalId: first.proposal.proposalId,
      user: INSTRUCTOR,
    });
    assert.equal(replay.message, "AI update already applied.");
    assert.equal(replay.contents.table_instruction.length, 8);
    assert.deepEqual(replay.receipt.appliedGroupIds, applied.receipt.appliedGroupIds);
    assert.equal(db.aiUpdates.size, 1);
    assert.equal(db.aiUpdates.get(first.proposal.proposalId).status, "APPLIED");

    // The same requestId never produces a second durable proposal.
    const second = await ai.generateSyllabusSuggestion(params);
    assert.equal(second.proposal.proposalId, first.proposal.proposalId);
    assert.equal(db.aiUpdates.size, 1);
  } finally {
    db.restore();
  }
});

test("PIPE07: a populated full-mode instruction is served section by section, never as a whole-draft rewrite", async () => {
  // A wide template: more than three AI sections is exactly the shape that
  // takes the chunked whole-draft route when no authorization is in force.
  const wideStructure = {
    loops: [
      ...STRUCTURE.loops,
      { name: "assessment", binding: "grading_summary", fields: [{ name: "component" }, { name: "weight" }] },
      { name: "policies", binding: "course_policies", fields: [{ name: "rule" }] },
    ],
    variables: [{ name: "notes", semantic: { id: "a2632582-b96b-5c30-9c2b-2c8fce4f5c27", role: "generic", confirmed: true }, binding: "course_policies" }, { name: "abstract", binding: "course_info" }],
  };
  const draft = createDraft({ template: { id: "template_wide", structure: wideStructure, lockedFields: {} } });
  useDraft(draft);
  const db = withDb(draft);
  scriptOutputs([
    JSON.stringify({
      newRows: [
        { week: "Week 10", topic: "Graph traversal", row_type: "normal", _sdgIds: "[]" },
        { week: "Week 11", topic: "Shortest paths", row_type: "normal", _sdgIds: "[]" },
        { week: "Week 12", topic: "Dynamic programming", row_type: "normal", _sdgIds: "[]" },
      ],
    }),
  ]);

  try {
    const result = await ai.generateSyllabusSuggestion({
      ...generationParams(draft),
      mode: "full",
      instruction: appendInstruction(3, ["graph traversal", "shortest paths", "dynamic programming"]),
    });
    assert.equal(provider.chunkedCalls.length, 0, "every facet of this request belongs to one section, which the bounded engine owns");
    assert.equal(new Set(result.proposal.groups.map(group => group.targetSection)).size, 1,
      "section-by-section routing moves exactly the sections the request addresses");
    assert.equal(result.proposal.groups[0].authorization.mode, "append_rows");
    assert.equal(db.aiUpdates.size, 1);
    assert.deepEqual(db.state.contents, draft.contents, "generation writes nothing to the draft");
  } finally {
    db.restore();
  }
});

test("PIPE08: a named cell is the whole scope — one patch, one row changed, everything else byte-identical", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  scriptOutputs([JSON.stringify({ clarification: null, edits: [{ nodeId: "node_0_topic_text_0", findText: ORIGINAL_PLAN[0].topic, replaceText: "Orientation, safety rules and grading policy" }] })], { scope: { clarification: null, plans: [{ sectionId: "table_instruction", action: "REFINE", ranges: [], cells: [{ rowNumber: 1, field: "topic" }], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 1 }] } });

  try {
    const result = await ai.generateSyllabusSuggestion(
      generationParams(draft, {
        mode: "section",
        targetSection: STRUCTURE.loops[0].semantic.id,
        instruction: 'Refine the topic of the "Orientation and course policy" row in the learning plan.',
      }),
    );

    assert.equal(provider.calls.length, 3);
    const call = provider.calls[2];
    assert.match(call.syllabusPrompt, /node_0_topic_text_0/);
    assert.equal(call.schemaOptions.noCoercion, true);
    const group = result.proposal.groups[0];
    assert.equal(group.operation, "REFINE");
    assert.equal(group.authorization.mode, "content_ranges");
    assert.deepEqual(group.authorization.ranges, [{ nodeId: "node_0_topic_text_0", findText: ORIGINAL_PLAN[0].topic }]);

    const applied = await applyAiUpdate({
      syllabusId: draft.id,
      proposalId: result.proposal.proposalId,
      user: INSTRUCTOR,
    });
    const rows = applied.contents.table_instruction;
    assert.equal(rows.length, ORIGINAL_PLAN.length);
    assert.deepEqual(rows[0], {
      ...ORIGINAL_PLAN[0],
      topic: "Orientation, safety rules and grading policy",
      _sdgMapping: JSON.stringify({ version: 1, status: "none", content: "Orientation, safety rules and grading policy", ids: [] }),
    });
    // Only the authorized cell moved; the rest of the plan is byte-identical.
    assert.deepEqual(rows.slice(1), ORIGINAL_PLAN.slice(1));
    assert.deepEqual(applied.contents.course_outcomes, ORIGINAL_OUTCOMES);
  } finally {
    db.restore();
  }
});

test("PIPE09: a fresh empty section keeps the whole-section fill path", async () => {
  const draft = createDraft({
    contents: {
      table_instruction: [],
      course_outcomes: structuredClone(ORIGINAL_OUTCOMES),
      notes: ORIGINAL_NOTES,
    },
  });
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  scriptOutputs(
    [
      {
        table_instruction: [
          { week: "Week 1", topic: "Orientation", row_type: "normal", _sdgIds: "[]" },
          { week: "Weeks 2-8", topic: "Algorithms", row_type: "normal", _sdgIds: "[]" },
          { week: "Weeks 9-18", topic: "Data management", row_type: "normal", _sdgIds: "[]" },
        ],
        course_outcomes: structuredClone(ORIGINAL_OUTCOMES),
        notes: ORIGINAL_NOTES,
      },
    ],
    { asObject: true, scope: false },
  );

  try {
    const result = await ai.generateSyllabusSuggestion(
      generationParams(draft, {
        mode: "section",
        targetSection: "table_instruction",
        instruction: "Regenerate the learning plan rows for the term.",
        onEvent: (type, message) => events.push({ type, message }),
      }),
    );

    // Nothing was pinned by the instruction, so the model still answers the
    // whole focused section through the legacy schema.
    assert.equal(provider.calls.length, 1);
    assert.equal(provider.calls[0].schemaOptions.mode, "section");
    assert.notEqual(provider.calls[0].schemaOptions.noCoercion, true);
    assert.equal(result.mode, "section");
    assert.equal(result.targetSection, "table_instruction");
    assert.equal(result.suggestion.table_instruction.length, 3);
    // The focused empty section is the only group: the untouched sections the
    // model echoed back are not suggestions. It carries the same authorization
    // every generated group declares, because the client shapes its decision from
    // the group rather than from a proposal-wide flag.
    assert.deepEqual(result.proposal.groups.map(group => group.targetSection), ["table_instruction"]);
    assert.equal(result.proposal.groups[0].operation, "REGENERATE");
    assert.deepEqual(result.proposal.groups[0].authorization,
      { mode: "section_rows", targetSection: "table_instruction", fields: ["week", "topic"] });
    assert.equal(db.state.contents.table_instruction.length, 0, "a proposal never writes the draft");

    const applied = await applyAiUpdate({
      syllabusId: draft.id,
      proposalId: result.proposal.proposalId,
      user: INSTRUCTOR,
    });
    assert.equal(applied.contents.table_instruction.length, 3);
    assert.deepEqual(applied.contents.course_outcomes, ORIGINAL_OUTCOMES);
    assert.equal(events.some((e) => e.type === "authorized"), false);
  } finally {
    db.restore();
  }
});

test("section generation receives current shared blocks and fingerprints them without writing their source", async () => {
  const proposalService = require("../src/modules/ai/generation/proposal-service");
  const draft = createDraft();
  draft.contents.notes = "";
  useDraft(draft);
  const db = withDb(draft);
  scriptOutputs([{ notes: "Recorded presentation requirements." }], { asObject: true, scope: false });
  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
      mode: "section", targetSection: "notes", instruction: "Fill this empty section from the current syllabus.",
      contextSections: { course_outcomes: [{ code: "CO1", description: "Stale context outcome" }] },
    }));
    assert.equal(provider.calls.length, 1);
    const prompt = provider.calls[0].syllabusPrompt;
    assert.match(prompt, /SHARED SYLLABUS CONTEXT/);
    assert.match(prompt, /"scheduledBlocks":/);
    assert.match(prompt, /Algorithms and problem solving/);
    assert.match(prompt, /Apply algorithms to solve computing problems/);
    assert.doesNotMatch(prompt, /Stale context outcome/);
    assert.deepEqual(result.proposal.groups.map(group => group.targetSection), ["notes"]);
    const hashes = result.proposal.groups[0].baseline.dependencyHashes;
    assert.equal(hashes.table_instruction, proposalService.hashSectionContent(draft.contents.table_instruction, draft.template.structure.loops[0]));
    assert.equal(hashes.course_outcomes, proposalService.hashSectionContent(draft.contents.course_outcomes, draft.template.structure.loops[1]));
    assert.deepEqual(db.state.contents, draft.contents);
  } finally { db.restore(); }
});

test("selected whole-section plan and outline generation uses the coordinated engine without widening writes", async () => {
  const outline = { name: "outline", semantic: { role: "course_outline", confirmed: true }, fields: [
    { name: "week", semantic: { role: "week_range", confirmed: true } },
    { name: "topic", semantic: { role: "learning_content", confirmed: true } },
  ] };
  const draft = createDraft({ template: { id: "coordinated-template", structure: { ...STRUCTURE, loops: [...STRUCTURE.loops, outline] }, lockedFields: {} },
    contents: { table_instruction: [], outline: [], course_outcomes: structuredClone(ORIGINAL_OUTCOMES), notes: ORIGINAL_NOTES } });
  useDraft(draft);
  const db = withDb(draft);
  scriptOutputs([], { scope: false });
  provider.chunkedHandler = async options => {
    assert.deepEqual(options.includeKeys, ["table_instruction", "outline"]);
    assert.equal(options.basePromptArgs.currentContents.notes, ORIGINAL_NOTES);
    return { table_instruction: structuredClone(ORIGINAL_PLAN), outline: ORIGINAL_PLAN.map(row => ({ week: row.week, topic: row.topic })) };
  };
  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
      mode: "segment", targetSection: undefined, includeKeys: ["table_instruction", "outline"], instruction: "",
    }));
    assert.equal(provider.chunkedCalls.length, 1);
    assert.ok(provider.calls.every(call => call.schemaOptions?.mode !== "segment"), "intent interpretation does not draft the sections independently");
    assert.deepEqual(result.proposal.groups.map(group => group.targetSection).sort(), ["outline", "table_instruction"]);
    assert.deepEqual(Object.keys(result.suggestion).sort(), ["outline", "table_instruction"]);
    assert.deepEqual(db.state.contents, draft.contents, "generation never applies its proposal");
  } finally {
    provider.chunkedHandler = null;
    db.restore();
  }
});

test("blank-only plan and rubric fills preserve populated cells and stay outside coordinated regeneration", async () => {
  const draft = createDraft();
  draft.template = structuredClone(draft.template);
  draft.template.structure.loops[0].fields.push({ name: "task", semantic: { role: "generic", confirmed: true } });
  draft.template.structure.variables.push({ name: "rubric", semantic: { role: "rubric", confirmed: true } });
  draft.contents.table_instruction = draft.contents.table_instruction.map(row => ({ ...row, task: "" }));
  draft.contents.rubric = "";
  useDraft(draft);
  const db = withDb(draft);
  scriptOutputs([{ table_instruction: draft.contents.table_instruction.map(row => ({ ...row, topic: "Unauthorized replacement", task: "New lab task" })),
    rubric: "<h3>Laboratory Rubric</h3><table><tr><th>Criterion</th><th>Excellent</th><th>Needs work</th></tr><tr><td>Accuracy</td><td>Correct</td><td>Errors</td></tr></table>", notes: "Unauthorized notes" }], { asObject: true, scope: false,
    strategy: { coverage: "selection", targets: [{ phrase: "learning plan and rubric", keys: ["table_instruction", "rubric"] }], action: "edit",
      referenceActions: [], fillMissingRequested: true, preserveExplicit: true, existingContentPolicy: "preserve_existing", confidence: 0.99 } });
  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, { mode: "segment", targetSection: undefined,
      includeKeys: ["table_instruction", "rubric"], instruction: "Fill the missing learning plan cells and empty rubric. Preserve existing content." }));
    assert.equal(provider.chunkedCalls.length, 0);
    assert.deepEqual(result.suggestion.table_instruction.map(row => row.topic), draft.contents.table_instruction.map(row => row.topic));
    assert.ok(result.suggestion.table_instruction.every(row => row.task === "New lab task"));
    assert.deepEqual(Object.keys(result.suggestion).sort(), ["rubric", "table_instruction"]);
    assert.deepEqual(db.state.contents, draft.contents);
  } finally { db.restore(); }
});

test("authorized linked updates read the edited outline while writing only the stale plan cell", async () => {
  const { contentNodes } = require("../src/modules/ai/generation/content-edit");
  const draft = createDraft();
  draft.template = structuredClone(draft.template);
  draft.template.structure.loops.push({ name: "renamed_outline", semantic: { id: "outline-id", role: "course_outline", confirmed: true }, fields: [
    { name: "week", semantic: { id: "outline-week", role: "week_range", confirmed: true } },
    { name: "topic", semantic: { id: "outline-topic", role: "learning_content", confirmed: true } },
  ] });
  draft.contents.renamed_outline = [{ week: "Week 1", topic: "Graph traversal breadth first search" }, { week: "Weeks 2-18", topic: "Remaining computing topics" }];
  useDraft(draft);
  const db = withDb(draft);
  const node = contentNodes(draft.contents.table_instruction).find(node => node.rowIndex === 0 && node.field === "topic");
  scriptOutputs([{ clarification: null, edits: [{ nodeId: node.id, findText: "Orientation and course policy", replaceText: "Graph traversal breadth first search" }] }], { asObject: true,
    scope: { clarification: null, plans: [{ sectionId: "table_instruction", action: "REFINE", ranges: [], cells: [{ rowNumber: 1, field: "topic" }], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 1 }] } });
  provider.raw = provider.raw.map(value => typeof value === "string" ? JSON.parse(value) : value);
  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
      mode: "segment", includeKeys: ["table_instruction"], structuredRequest: { kind: "linked_update", sourceSection: "renamed_outline", targetSection: "table_instruction", sourceWeeks: ["Week 1"], labels: ["Week 1"] },
    }));
    const prompt = provider.calls.at(-1).syllabusPrompt;
    assert.match(prompt, /"scheduledBlocks":/);
    assert.match(prompt, /"renamed_outline":/);
    assert.match(prompt, /Graph traversal breadth first search/);
    assert.match(prompt, /learning plan is not automatically authoritative/);
    assert.deepEqual(result.proposal.groups.map(group => group.targetSection), ["table_instruction"]);
    const group = result.proposal.groups[0];
    assert.equal(group.authorization.mode, "content_ranges");
    assert.ok(group.baseline.dependencyHashes.renamed_outline);
    assert.deepEqual(db.state.contents, draft.contents);
    assert.deepEqual(result.suggestion.table_instruction.slice(1), draft.contents.table_instruction.slice(1));
  } finally { db.restore(); }
});

test("bulk drafting reads prior bounded-engine changes without replacing the original apply baseline", async () => {
  const proposalService = require("../src/modules/ai/generation/proposal-service");
  const draft = createDraft();
  draft.template = structuredClone(draft.template);
  draft.template.structure.variables.push({ name: "bibliography", resourceContent: "references", semantic: { id: "bib", role: "references", confirmed: true } });
  draft.contents.bibliography = "<p>Original sources.</p>";
  draft.contents.notes = "";
  useDraft(draft);
  const db = withDb(draft);
  const citation = "Author. 2025. CPU. Publisher. https://library.local/biblionumber=501";
  scriptOutputs([async args => {
    const read = await args.tools.readSyllabusSection.execute({ sectionId: "bib" });
    assert.match(read.content, /CPU/);
    assert.match(read.content, /Original sources/);
    return { notes: "Use the newly added CPU source for the required task." };
  }], { scope: false, strategy: { coverage: "selection", targets: [{ phrase: "empty notes", keys: ["notes"] }], action: "edit", referenceActions: ["add"],
    fillMissingRequested: true, preserveExplicit: true, existingContentPolicy: "preserve_existing", confidence: 0.99 },
    toolTexts: [`1. Title: CPU | Year: 2025 | Citation: ${citation} | SOURCE: KOHA_CSPC_LIBRARY | URL: https://library.local/biblionumber=501 | RefId: K501`] });
  let valueCalls = 0;
  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
      mode: "segment", includeKeys: ["bibliography", "notes"], instruction: "Add one campus book reference and fill the empty notes. Keep all existing content.",
      deps: { operationVersion: 3, callModel: async args => {
        if (args.systemPrompt.startsWith("Resolve an instructor")) {
          const { catalogue } = JSON.parse(args.syllabusPrompt);
          return { outcome: "plan", message: null, citationRequest: require("../src/modules/ai/references/citation-policy").defaultCitationRequest(),
            operations: [{ kind: "insert_text", targetId: catalogue[0].targets.find(target => target.kind === "block").id, selectionIds: [], anchorId: null, position: "after", findText: null, mark: null, listType: null, count: 1, instruction: "Add one campus CPU source." }] };
        }
        if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
        valueCalls++;
        const { tasks } = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
        await args.tools.lookupBook.execute({ query: "CPU", sourceTags: ["CSPC_LIBRARY"] });
        return { values: [{ operationId: tasks[0].operation.id, value: citation }] };
      } },
    }));
    assert.equal(valueCalls, 1);
    assert.deepEqual(result.proposal.groups.map(group => group.targetSection), ["bibliography", "notes"]);
    const notes = result.proposal.groups.find(group => group.targetSection === "notes");
    assert.equal(notes.baseline.dependencyHashes.bibliography, proposalService.computeHash(draft.contents.bibliography));
    assert.equal(notes.baseline.targetHash, proposalService.computeHash(draft.contents.notes));
    assert.deepEqual(db.state.contents, draft.contents);
  } finally { db.restore(); }
});

test("PIPE11: the SDG preview uses mapped IDs instead of stale candidate IDs", async () => {
  const sdgStructure = {
    ...STRUCTURE,
    variables: [...STRUCTURE.variables, { name: "sdg_focus", binding: "sdg_focus" }],
  };
  const courseSdgText = "(4) Quality Education; (9) Industry, Innovation and Infrastructure";
  const topic = "Ethical computing research.";
  const oldTopic = `<p>${topic}</p><p data-sdg-focus="true"><strong>SDG Focus:</strong><br>${courseSdgText}</p>`;
  const rows = structuredClone(ORIGINAL_PLAN.slice(0, 1));
  rows[0].topic = oldTopic;
  rows[0]._sdgIds = '["SDG4","SDG9"]';
  rows[0]._sdgMapping = JSON.stringify({ version: 1, status: "mapped", content: oldTopic, ids: ["SDG4", "SDG9"] });
  const { contentNodes } = require("../src/modules/ai/generation/content-edit");
  const editableRanges = contentNodes(rows).filter(node => node.field === "topic").map(node => ({ nodeId: node.id, findText: node.text }));
  const edits = editableRanges.map(range => ({ ...range, replaceText: range.findText }));
  edits[0].replaceText = "Ethical computing research and informed consent.";
  const draft = createDraft({
    contents: {
      table_instruction: rows,
      course_outcomes: structuredClone(ORIGINAL_OUTCOMES),
      notes: ORIGINAL_NOTES,
      sdg_focus: courseSdgText,
      _courseSdgIds: '["SDG4","SDG9"]',
      _courseSdgMapping: JSON.stringify({ version: 1, status: "mapped", content: courseSdgText, ids: ["SDG4", "SDG9"] }),
    },
    template: { id: "template_1", structure: sdgStructure, lockedFields: {} },
  });
  useDraft(draft);
  const db = withDb(draft);
  provider.sdgMapping = fields => ({ fields: fields.map(field => {
    const annotationNodes = field.nodes.filter(item => item.text.includes("SDG Focus:") || item.text.includes("(4) Quality Education; (9) Industry, Innovation and Infrastructure"));
    return { id: field.id, status: "mapped", ids: ["SDG4"], reason: "The revised topic explicitly selects SDG 4.",
      ranges: annotationNodes.map(node => ({ nodeId: node.id, text: node.text })) };
  }) });
  scriptOutputs([JSON.stringify({ clarification: null, edits })], {
    scope: { clarification: null, plans: [{ sectionId: "table_instruction", action: "REFINE", ranges: [], cells: [{ rowNumber: 1, field: "topic" }], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 1 }] },
  });

  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
      mode: "section",
      targetSection: STRUCTURE.loops[0].semantic.id,
      instruction: "Revise only the first Learning Plan Content Area to cover informed consent and set its selected SDG to SDG 4 only.",
    }));

    const previewRow = result.suggestion.table_instruction[0];
    const mapping = result.proposal.groups[0].metadata.sdgMappings.find(item => item.rowIndex === 0);
    assert.ok(previewRow);
    assert.match(previewRow.topic, /\(4\) Quality Education/);
    assert.doesNotMatch(previewRow.topic, /\(9\) Industry/);
    assert.equal(previewRow._sdgIds, '["SDG4"]');
    assert.deepEqual(mapping.ids, ["SDG4"]);
    assert.equal(mapping.content, previewRow.topic);

    const applied = await applyAiUpdate({
      syllabusId: draft.id,
      proposalId: result.proposal.proposalId,
      user: INSTRUCTOR,
    });
    const appliedRow = applied.contents.table_instruction[0];
    assert.equal(appliedRow.topic, previewRow.topic);
    assert.equal(appliedRow._sdgIds, previewRow._sdgIds);
  } finally {
    provider.sdgMapping = null;
    db.restore();
  }
});

// Generation scope comes from the template, so a model answering one section
// echoes the others back. An echo writes nothing, so it is not a suggestion the
// instructor should have to sort through.
test("a proposal drops the sections the generator echoed unchanged", async () => {
  const draft = createDraft();
  withDb(draft);
  const { persistFreshGenerationProposal } = require("../src/modules/ai/generation/fresh-generation-proposal");
  const proposal = await persistFreshGenerationProposal({
    suggestion: {
      notes: ORIGINAL_NOTES,
      course_outcomes: [{ code: "CO1", description: "Apply algorithms to solve computing problems, restated" }, ORIGINAL_OUTCOMES[1]],
    },
    structure: draft.template.structure,
    currentContents: draft.contents,
    syllabusId: draft.id,
    actorId: "user_instructor",
    baseUpdatedAt: draft.updatedAt.toISOString(),
    standardsRevision: "rev_1",
    template: draft.template.structure,
    course: draft.courses,
  });
  assert.deepEqual(proposal.groups.map(group => group.targetSection), ["course_outcomes"]);
});

test("a merged proposal drops bulk content for sections the bounded engine owns", async () => {
  const draft = createDraft();
  withDb(draft);
  const { persistFreshGenerationProposal } = require("../src/modules/ai/generation/fresh-generation-proposal");
  const proposal = await persistFreshGenerationProposal({
    suggestion: {
      notes: "<p>Generated notes</p>",
      course_outcomes: [{ code: "CO1", description: "Apply algorithms to solve computing problems, restated" }, ORIGINAL_OUTCOMES[1]],
    },
    structure: draft.template.structure,
    currentContents: draft.contents,
    syllabusId: draft.id,
    actorId: "user_instructor",
    baseUpdatedAt: draft.updatedAt.toISOString(),
    standardsRevision: "rev_1",
    template: draft.template.structure,
    course: draft.courses,
    excludeSections: ["notes"],
  });
  assert.deepEqual(proposal.groups.map(group => group.targetSection), ["course_outcomes"]);
});

test("one section may not be claimed by both engines in a merged proposal", async () => {
  // Field-level review requires exactly one group per section, and apply order
  // would otherwise silently decide which engine's content wins.
  const draft = createDraft();
  const db = withDb(draft);
  const { persistFreshGenerationProposal } = require("../src/modules/ai/generation/fresh-generation-proposal");
  await assert.rejects(() => persistFreshGenerationProposal({
    suggestion: { notes: "<p>Bulk notes</p>" },
    structure: draft.template.structure,
    currentContents: draft.contents,
    syllabusId: draft.id,
    actorId: "user_instructor",
    baseUpdatedAt: draft.updatedAt.toISOString(),
    standardsRevision: "rev_1",
    template: draft.template.structure,
    course: draft.courses,
    priorGroups: [{
      id: "group_1", operation: "REFINE", targetSection: "notes",
      authorization: { mode: "section_text", targetSection: "notes" }, changes: "<p>Bounded notes</p>",
    }],
  }), /Two engines claimed the same section/);
  assert.equal(db.aiUpdates.size, 0, "a colliding merge stores nothing");
});

test("B1: a learning_plan-only selected-book add does not widen to Section VI and reaches a durable proposal", async () => {
  const draft = createDraft();
  draft.template = structuredClone(draft.template);
  // A dedicated bibliography exists in the template: the reference-action
  // widen used to pull it into scope, then the selection guard 422'd.
  draft.template.structure.variables.push({
    name: "suggested_additional_references", resourceContent: "references",
    semantic: { role: "references", confirmed: true }, type: "richtext", binding: "references",
  });
  draft.contents.suggested_additional_references = "<p>Kurose, J. (2021). Computer Networking.</p>";
  useDraft(draft);
  const db = withDb(draft);
  const newRows = [
    { week: "Weeks 4-5", topic: "Routing and switching with the selected books", row_type: "normal", _sdgIds: "[]" },
  ];
  // Exact live classifier shape for B1: targets the Learning Plan, add action.
  scriptOutputs([JSON.stringify({ newRows })], {
    scope: { clarification: null, plans: [{ sectionId: "table_instruction", action: "APPEND", ranges: [], cells: [], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 1 }] },
    strategy: { coverage: "selection", targets: [{ phrase: "Learning Plan", keys: ["table_instruction"] }], action: "edit",
      referenceActions: ["add"], confidence: 0.95 },
  });
  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
      mode: "segment", targetSection: undefined, includeKeys: ["table_instruction"],
      instruction: "Add the selected books to Weeks 4-5 of the Learning Plan.",
      selectedBookIds: ["cmua6pvec021hfu8kj5qnmfaw", "cmu1j0cma018b9g8k0cl0vf4b"], exclusiveBooks: true,
      onEvent: (type, message) => {
        // The old defect fired a clarification/422 before any plan scope log.
        assert.notEqual(type, "clarification", `no scope-guard 422: ${message}`);
      },
    }));
    assert.ok(result.proposal, "the run reaches a durable proposal instead of a 422");
    assert.deepEqual(result.proposal.groups.map(group => group.targetSection), ["table_instruction"],
      "only the named Learning Plan is proposed; Section VI is untouched");
    assert.deepEqual(db.state.contents, draft.contents, "generation never applies its proposal");
  } finally { db.restore(); }
});

// ---------------------------------------------------------------------------
// Clarification fixes (handoff §43)
// ---------------------------------------------------------------------------

// A narrow-classified full-mode request must ask, not silently narrow.
test("PIPE-CLARIFY-01a: explicit full mode narrowed to a references-only scope asks instead of generating", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  resetClarificationFlags();
  scriptOutputs([]);
  provider.forcedStrategy = forcedNarrowStrategy();
  try {
    await assert.rejects(
      ai.generateSyllabusSuggestion(generationParams(draft, {
        mode: "full",
        instruction: "Add the selected books to Suggested Additional References.",
        selectedBookIds: ["book_a"],
        onEvent: (type, message) => events.push({ type, message }),
      })),
      (err) => {
        assert.equal(err.status, 422);
        assert.equal(err.requiresClarification, true);
        assert.match(err.message, /suggested_additional_references-only change/);
        assert.match(err.message, /you chose a full-syllabus regeneration/);
        assert.match(err.message, /Choose either the .* or a full regeneration/);
        // PROMPT-ONLY terminal descriptor (handoff §50): the full-mode guard
        // attaches the routed scope and the original instruction for the two
        // client reruns, without touching the 3-option Clarification card schema.
        assert.equal(err.clarificationKind, "full_mode_conflict");
        assert.equal(err.clarificationAction.type, "full_mode_conflict");
        assert.deepEqual(err.clarificationAction.routedKeys, ["suggested_additional_references"]);
        assert.equal(err.clarificationAction.instruction, "Add the selected books to Suggested Additional References.");
        return true;
      },
    );
    assert.equal(events.filter(e => e.type === "clarification").length, 1);
    assert.match(events.find(e => e.type === "clarification").message, /suggested_additional_references-only change/);
    assert.equal(provider.calls.length, 0, "no generation call before the conflict is raised");
    assert.equal(provider.chunkedCalls.length, 0);
    assert.equal(db.aiUpdates.size, 0, "no proposal is persisted");
  } finally { db.restore(); resetClarificationFlags(); }
});

test("PIPE-CLARIFY-01b: full mode + regenerate_sections single section raises the same clarification", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  resetClarificationFlags();
  scriptOutputs([]);
  provider.forcedStrategy = forcedNarrowStrategy({
    strategy: "regenerate_sections", action: "rewrite_sections", coverage: "targets",
    sectionKeys: ["notes"], scopeKeys: [],
  });
  try {
    await assert.rejects(
      ai.generateSyllabusSuggestion(generationParams(draft, {
        mode: "full",
        instruction: "Regenerate only the notes section.",
        onEvent: (type, message) => events.push({ type, message }),
      })),
      (err) => {
        assert.equal(err.status, 422);
        assert.equal(err.requiresClarification, true);
        assert.match(err.message, /notes-only change/);
        assert.match(err.message, /Choose either the notes-only change or a full regeneration/);
        assert.equal(err.clarificationKind, "full_mode_conflict");
        assert.deepEqual(err.clarificationAction.routedKeys, ["notes"]);
        assert.equal(err.clarificationAction.instruction, "Regenerate only the notes section.");
        return true;
      },
    );
    assert.equal(events.filter(e => e.type === "clarification").length, 1);
    assert.equal(provider.calls.length, 0);
    assert.equal(provider.chunkedCalls.length, 0);
    assert.equal(db.aiUpdates.size, 0);
  } finally { db.restore(); resetClarificationFlags(); }
});

test("PIPE-CLARIFY-01c: full mode + regenerate_full still reaches a proposal covering all sections", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  resetClarificationFlags();
  scriptOutputs([]);
  provider.forcedStrategy = forcedNarrowStrategy({
    strategy: "regenerate_full", action: "regenerate_full", coverage: "whole",
    sectionKeys: [], scopeKeys: [],
  });
  provider.chunkedHandler = async () => ({
    table_instruction: draft.contents.table_instruction.map(row => ({ ...row, topic: `${row.topic} (revised)` })),
    course_outcomes: draft.contents.course_outcomes.map(row => ({ ...row, description: `${row.description} (revised)` })),
    notes: "<p>Regenerated consultation hours.</p>",
  });
  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
      mode: "full",
      instruction: "Regenerate the whole syllabus.",
      onEvent: (type, message) => events.push({ type, message }),
    }));
    assert.equal(events.some(e => e.type === "clarification" && /full-syllabus regeneration/.test(e.message)), false,
      "a whole-document strategy is not a narrowing conflict");
    assert.ok(result.proposal, "regenerate_full still reaches a proposal");
    assert.equal(provider.chunkedCalls.length, 1);
    assert.deepEqual(new Set(result.proposal.groups.map(g => g.targetSection)),
      new Set(["table_instruction", "course_outcomes", "notes"]));
    assert.equal(db.aiUpdates.size, 1);
  } finally { provider.chunkedHandler = null; db.restore(); resetClarificationFlags(); }
});

test("PIPE-CLARIFY-01f: a week-bound effective target in full mode is NOT a full_mode_conflict", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  resetClarificationFlags();
  scriptOutputs([JSON.stringify({ clarification: null, edits: [{ nodeId: "node_0_topic_text_0", findText: ORIGINAL_PLAN[0].topic, replaceText: "Reworded topic" }] })], { scope: { clarification: null, plans: [{ sectionId: "table_instruction", action: "REFINE", ranges: [], cells: [{ rowNumber: 1, field: "topic" }], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 1 }] } });
  provider.forcedStrategy = forcedNarrowStrategy({
    scopeKeys: ["table_instruction"],
    // §72: the resolver attaches the deterministic binding; the service must
    // route to this bounded scope instead of firing the full-mode guard.
    effectiveBinding: { basis: "week_default", keys: ["table_instruction"], ambiguous: false },
  });
  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
      mode: "full",
      instruction: "reword the topic for week 3",
      onEvent: (type, message) => events.push({ type, message }),
    }));
    assert.equal(events.some(e => e.type === "clarification" && /full-syllabus regeneration/.test(e.message)), false,
      "a deterministically week-bound instruction must not raise the full-mode conflict");
    assert.ok(result.proposal, "the bounded result reaches a proposal");
  } finally { db.restore(); resetClarificationFlags(); }
});

test("PIPE-CLARIFY-01d: segment mode with a matching narrow strategy keeps its existing behavior", async () => {
  const draft = createDraft();
  draft.contents.notes = "";
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  resetClarificationFlags();
  scriptOutputs([{ notes: "Recorded presentation requirements." }], { asObject: true, scope: false });
  provider.forcedStrategy = forcedNarrowStrategy({
    strategy: "regenerate_sections", action: "rewrite_sections", coverage: "targets",
    sectionKeys: ["notes"], scopeKeys: [],
  });
  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
      mode: "segment", includeKeys: ["notes"],
      instruction: "Add the selected book to Suggested Additional References.",
      onEvent: (type, message) => events.push({ type, message }),
    }));
    assert.equal(events.some(e => e.type === "clarification" && /full-syllabus regeneration/.test(e.message)), false,
      "the new full-mode guard does not fire in segment mode");
    assert.ok(result.proposal, "the segment-mode run still reaches a proposal");
    assert.deepEqual(result.proposal.groups.map(g => g.targetSection), ["notes"]);
    assert.equal(db.aiUpdates.size, 1);
  } finally { db.restore(); resetClarificationFlags(); }
});

test("PIPE-CLARIFY-01e: a classifier that already requires clarification wins over the new check", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  resetClarificationFlags();
  scriptOutputs([]);
  provider.forcedStrategy = forcedNarrowStrategy({
    requiresClarification: true, clarificationPrompt: "Which section did you mean?",
  });
  try {
    await assert.rejects(
      ai.generateSyllabusSuggestion(generationParams(draft, {
        mode: "full",
        instruction: "Add the selected books to Suggested Additional References.",
        onEvent: (type, message) => events.push({ type, message }),
      })),
      (err) => {
        assert.equal(err.status, 422);
        assert.equal(err.requiresClarification, true);
        assert.equal(err.message, "Which section did you mean?");
        return true;
      },
    );
    assert.equal(events.some(e => /full-syllabus regeneration/.test(e.message)), false,
      "the pre-existing classifier question wins; the new check is skipped");
    assert.equal(provider.calls.length, 0);
    assert.equal(db.aiUpdates.size, 0);
  } finally { db.restore(); resetClarificationFlags(); }
});

test("PIPE-CLARIFY-02: a segment request whose strategy routes outside the selection attaches the scope-conflict descriptor", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  resetClarificationFlags();
  scriptOutputs([]);
  // Explicit selection is "notes"; the classifier routes to "course_outcomes",
  // i.e. outside the selection — the §43 strategyOutsideSelection guard.
  provider.forcedStrategy = forcedNarrowStrategy({
    strategy: "operations", action: "edit", coverage: "selection",
    sectionKeys: ["course_outcomes"], scopeKeys: [],
  });
  try {
    await assert.rejects(
      ai.generateSyllabusSuggestion(generationParams(draft, {
        mode: "segment", includeKeys: ["notes"],
        instruction: "Revise the course outcomes.",
        onEvent: (type, message) => events.push({ type, message }),
      })),
      (err) => {
        assert.equal(err.status, 422);
        assert.equal(err.requiresClarification, true);
        assert.match(err.message, /This request targets course_outcomes, but the current selection is notes/);
        // PROMPT-ONLY terminal descriptor (handoff §50).
        assert.equal(err.clarificationKind, "scope_conflict");
        assert.equal(err.clarificationAction.type, "scope_conflict");
        assert.deepEqual(err.clarificationAction.requestedKeys, ["course_outcomes"]);
        assert.deepEqual(err.clarificationAction.currentSelection, ["notes"]);
        return true;
      },
    );
    assert.equal(events.filter(e => e.type === "clarification").length, 1);
    assert.equal(provider.calls.length, 0, "no generation call before the conflict is raised");
    assert.equal(db.aiUpdates.size, 0, "no proposal is persisted");
  } finally { db.restore(); resetClarificationFlags(); }
});

// Exercise the authorized update path with a controlled finalizer outcome.
async function runRefineWithFinalizer({ question = null, emptyChangeSet = false } = {}) {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  resetClarificationFlags();
  scriptOutputs([JSON.stringify({ clarification: null, edits: [{ nodeId: "node_0_topic_text_0", findText: ORIGINAL_PLAN[0].topic, replaceText: "Updated orientation topic" }] })], {
    scope: { clarification: null, plans: [{ sectionId: "table_instruction", action: "REFINE", ranges: [], cells: [{ rowNumber: 1, field: "topic" }], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 1 }] },
  });
  provider.finalizeQuestion = question;
  provider.forceEmptyChangeSet = emptyChangeSet;
  const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
    mode: "section",
    targetSection: STRUCTURE.loops[0].semantic.id,
    instruction: 'Refine the topic of the "Orientation and course policy" row in the learning plan.',
    onEvent: (type, message) => events.push({ type, message }),
  }));
  return { draft, db, events, result };
}

test("PIPE-CLARIFY-02a: empty change set plus an unsupported-selection question sets the flag post-validation", async () => {
  const { db, events, result } = await runRefineWithFinalizer({ question: partialQuestion, emptyChangeSet: true });
  try {
    assert.equal(result.proposal.requiresClarification, true);
    assert.ok(result.proposal.clarificationPrompt);
    assert.match(result.proposal.clarificationPrompt, /3 selected book\(s\) could not be supported and no reviewable change was produced/);
    assert.match(result.proposal.clarificationPrompt, /Choose whether to exclude them, move them to Suggested Additional References, or include them anyway under an explicit instructor override/);
    assert.deepEqual(result.proposal.clarification, partialQuestion, "the structured question is still attached");
    assert.equal(result.proposal.groups[0].metadata.clarification.kind, "unsupported_selection");
    assert.equal(result.proposal.status, "PROPOSED");
    assert.equal(db.aiUpdates.size, 1);
    assert.equal(events.some(e => e.type === "clarification" && /full-syllabus regeneration/.test(e.message)), false);
  } finally { db.restore(); resetClarificationFlags(); }
});

test("PIPE-CLARIFY-02b: a question with a non-empty change set leaves the flag false", async () => {
  const { db, result } = await runRefineWithFinalizer({ question: partialQuestion, emptyChangeSet: false });
  try {
    assert.equal(result.proposal.requiresClarification, false);
    assert.equal(result.proposal.clarificationPrompt, null);
    assert.deepEqual(result.proposal.clarification, partialQuestion);
    assert.equal(result.proposal.status, "PROPOSED");
    assert.equal(db.aiUpdates.size, 1);
  } finally { db.restore(); resetClarificationFlags(); }
});

test("PIPE-CLARIFY-02c: an empty change set without a question leaves the flag false", async () => {
  const { db, result } = await runRefineWithFinalizer({ question: null, emptyChangeSet: true });
  try {
    assert.equal(result.proposal.requiresClarification, false);
    assert.equal(result.proposal.clarificationPrompt, null);
    assert.equal(result.proposal.clarification ?? null, null);
    assert.equal(result.proposal.status, "PROPOSED");
    assert.equal(db.aiUpdates.size, 1, "the bulk-path refusal, not this flag, governs an empty change set without a question");
  } finally { db.restore(); resetClarificationFlags(); }
});

test("PIPE-CLARIFY-02d: validateProposal rejects a pre-set flag, so the flag is set only after validation", async () => {
  const proposalService = require("../src/modules/ai/generation/proposal-service");
  const { db, draft, result } = await runRefineWithFinalizer({ question: partialQuestion, emptyChangeSet: true });
  try {
    // The persisted proposal carries the flag and is still PROPOSED.
    assert.equal(result.proposal.requiresClarification, true);
    assert.equal(result.proposal.status, "PROPOSED");
    assert.equal(db.aiUpdates.size, 1);
    // Feeding that flag back through validation is rejected — exactly why the
    // production code sets it after validateProposal has already passed.
    const check = proposalService.validateProposal(result.proposal, draft.contents, { structure: draft.template.structure });
    assert.equal(check.valid, false);
    assert.deepEqual(check.errors, [result.proposal.clarificationPrompt]);
  } finally { db.restore(); resetClarificationFlags(); }
});

// ---------------------------------------------------------------------------
// Scope "Auto" (§85): the empty-selection UI choice carries auto:true so a
// classifier-bound instruction routes to its scope instead of raising the
// explicit-Full guard. Explicit-Full reruns (auto:false) keep the old conflict.
// ---------------------------------------------------------------------------

const SDG_INSTRUCTION = "add topic sdgs for the content area, do not change already existing topics therea";
const classifierBinding = keys => ({ basis: "classifier", keys, ambiguous: false });

test("AUTO-01: Auto + classifier-bound SDG instruction routes to one bounded key, no full_mode_conflict", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  resetClarificationFlags();
  scriptOutputs([JSON.stringify({ clarification: null, edits: [{ nodeId: "node_0_topic_text_0", findText: ORIGINAL_PLAN[0].topic, replaceText: "SDG-aligned topic" }] })], {
    scope: { clarification: null, plans: [{ sectionId: "table_instruction", action: "REFINE", ranges: [], cells: [{ rowNumber: 1, field: "topic" }], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 1 }] },
  });
  provider.forcedStrategy = forcedNarrowStrategy({
    scopeKeys: ["table_instruction"], effectiveBinding: classifierBinding(["table_instruction"]),
  });
  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
      mode: "full", auto: true, instruction: SDG_INSTRUCTION,
      onEvent: (type, message) => events.push({ type, message }),
    }));
    assert.equal(events.some(e => e.type === "clarification" && /full-syllabus regeneration/.test(e.message)), false);
    assert.ok(result.proposal, "the bounded result reaches a proposal");
    assert.deepEqual(result.proposal.groups.map(g => g.targetSection), ["table_instruction"]);
    assert.equal(db.aiUpdates.size, 1);
  } finally { db.restore(); resetClarificationFlags(); }
});

test("AUTO-02: Auto + several routed keys asks a neutral section_choice instead of a conflict", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const routed = ["table_instruction", "course_outcomes"];
  resetClarificationFlags();
  scriptOutputs([]);
  provider.forcedStrategy = forcedNarrowStrategy({
    scopeKeys: routed, effectiveBinding: classifierBinding(routed),
  });
  try {
    await assert.rejects(
      ai.generateSyllabusSuggestion(generationParams(draft, {
        mode: "full", auto: true, instruction: "Add SDGs to the content area and rewrite the course outcomes.",
      })),
      (err) => {
        assert.equal(err.status, 422);
        assert.equal(err.requiresClarification, true);
        assert.equal(err.reasonCode, "SECTION_CHOICE");
        assert.equal(err.clarificationKind, "section_choice");
        assert.equal(err.clarificationAction.type, "section_choice");
        assert.equal(err.clarificationAction.instruction, "Add SDGs to the content area and rewrite the course outcomes.");
        assert.deepEqual(err.clarificationAction.options.map(option => option.key), routed);
        assert.ok(err.clarificationAction.options.every(option => typeof option.label === "string" && option.label.length > 0));
        assert.equal(typeof err.clarificationAction.message, "string");
        return true;
      },
    );
    assert.equal(provider.calls.length, 0, "the ask happens before any generation call");
    assert.equal(provider.chunkedCalls.length, 0);
    assert.equal(db.aiUpdates.size, 0);
  } finally { db.restore(); resetClarificationFlags(); }
});

test("AUTO-03: Auto + regenerate_full/whole still reaches a full-document proposal", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  resetClarificationFlags();
  scriptOutputs([]);
  provider.forcedStrategy = forcedNarrowStrategy({
    strategy: "regenerate_full", action: "regenerate_full", coverage: "whole",
    sectionKeys: [], scopeKeys: [], effectiveBinding: classifierBinding([]),
  });
  provider.chunkedHandler = async () => ({
    table_instruction: draft.contents.table_instruction.map(row => ({ ...row, topic: `${row.topic} (revised)` })),
    course_outcomes: draft.contents.course_outcomes.map(row => ({ ...row, description: `${row.description} (revised)` })),
    notes: "<p>Regenerated consultation hours.</p>",
  });
  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
      mode: "full", auto: true, instruction: "Regenerate the complete syllabus in full.",
      onEvent: (type, message) => events.push({ type, message }),
    }));
    assert.equal(events.some(e => e.type === "clarification" && /full-syllabus regeneration/.test(e.message)), false);
    assert.ok(result.proposal);
    assert.deepEqual(new Set(result.proposal.groups.map(g => g.targetSection)),
      new Set(["table_instruction", "course_outcomes", "notes"]));
  } finally { provider.chunkedHandler = null; db.restore(); resetClarificationFlags(); }
});

test("AUTO-04: explicit Full (auto:false) + SDG instruction keeps the full_mode_conflict unchanged", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  resetClarificationFlags();
  scriptOutputs([]);
  provider.forcedStrategy = forcedNarrowStrategy({
    scopeKeys: ["table_instruction"], effectiveBinding: classifierBinding(["table_instruction"]),
  });
  try {
    await assert.rejects(
      ai.generateSyllabusSuggestion(generationParams(draft, {
        mode: "full", auto: false, instruction: SDG_INSTRUCTION,
        onEvent: (type, message) => events.push({ type, message }),
      })),
      (err) => {
        assert.equal(err.status, 422);
        assert.equal(err.requiresClarification, true);
        assert.equal(err.clarificationKind, "full_mode_conflict");
        assert.deepEqual(err.clarificationAction.routedKeys, ["table_instruction"]);
        assert.equal(err.clarificationAction.instruction, SDG_INSTRUCTION);
        return true;
      },
    );
    assert.equal(events.filter(e => e.type === "clarification").length, 1);
    assert.equal(provider.calls.length, 0);
    assert.equal(db.aiUpdates.size, 0);
  } finally { db.restore(); resetClarificationFlags(); }
});

test("AUTO-05: selected section + SDG instruction stays a bounded segment, no full conflict", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  resetClarificationFlags();
  scriptOutputs([JSON.stringify({ clarification: null, edits: [{ nodeId: "node_0_topic_text_0", findText: ORIGINAL_PLAN[0].topic, replaceText: "SDG-aligned topic" }] })], {
    scope: { clarification: null, plans: [{ sectionId: "table_instruction", action: "REFINE", ranges: [], cells: [{ rowNumber: 1, field: "topic" }], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 1 }] },
  });
  provider.forcedStrategy = forcedNarrowStrategy({
    scopeKeys: ["table_instruction"], effectiveBinding: classifierBinding(["table_instruction"]),
  });
  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
      mode: "segment", includeKeys: ["table_instruction"], auto: false, instruction: SDG_INSTRUCTION,
      onEvent: (type, message) => events.push({ type, message }),
    }));
    assert.equal(events.some(e => e.type === "clarification" && /full-syllabus regeneration/.test(e.message)), false);
    assert.ok(result.proposal);
    assert.deepEqual(result.proposal.groups.map(g => g.targetSection), ["table_instruction"]);
  } finally { db.restore(); resetClarificationFlags(); }
});

test("AUTO-06: empty instruction + Auto runs a full generation without clarification", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  resetClarificationFlags();
  scriptOutputs([], { scope: false });
  provider.chunkedHandler = async () => ({
    table_instruction: draft.contents.table_instruction.map(row => ({ ...row, topic: `${row.topic} (revised)` })),
    course_outcomes: draft.contents.course_outcomes.map(row => ({ ...row, description: `${row.description} (revised)` })),
    notes: "<p>Regenerated consultation hours.</p>",
  });
  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
      mode: "full", auto: true,
      onEvent: (type, message) => events.push({ type, message }),
    }));
    assert.equal(events.some(e => e.type === "clarification"), false);
    assert.equal(provider.chunkedCalls.length, 1);
    assert.ok(result.proposal);
    assert.deepEqual(new Set(result.proposal.groups.map(g => g.targetSection)),
      new Set(["table_instruction", "course_outcomes", "notes"]));
  } finally { provider.chunkedHandler = null; db.restore(); resetClarificationFlags(); }
});

test("AUTO-07: empty instruction + selected section runs a segment generation for that section", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  resetClarificationFlags();
  scriptOutputs([{ table_instruction: draft.contents.table_instruction.map(row => ({ ...row, topic: `${row.topic} (revised)` })) }], { asObject: true, scope: false });
  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
      mode: "segment", includeKeys: ["table_instruction"], auto: false,
      onEvent: (type, message) => events.push({ type, message }),
    }));
    assert.equal(events.some(e => e.type === "clarification"), false);
    assert.equal(provider.calls.length, 1, "one selected section uses the single-call section path");
    assert.ok(result.proposal);
    assert.deepEqual(result.proposal.groups.map(g => g.targetSection), ["table_instruction"]);
  } finally { db.restore(); resetClarificationFlags(); }
});

test("AUTO-08: Auto + week binding keeps its deterministic bounded route (no new conflict)", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  resetClarificationFlags();
  scriptOutputs([JSON.stringify({ clarification: null, edits: [{ nodeId: "node_0_topic_text_0", findText: ORIGINAL_PLAN[0].topic, replaceText: "Reworded topic" }] })], {
    scope: { clarification: null, plans: [{ sectionId: "table_instruction", action: "REFINE", ranges: [], cells: [{ rowNumber: 1, field: "topic" }], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 1 }] },
  });
  provider.forcedStrategy = forcedNarrowStrategy({
    scopeKeys: ["table_instruction"],
    effectiveBinding: { basis: "week_default", keys: ["table_instruction"], ambiguous: false },
  });
  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
      mode: "full", auto: true, instruction: "reword the topic for week 3",
      onEvent: (type, message) => events.push({ type, message }),
    }));
    assert.equal(events.some(e => e.type === "clarification" && /full-syllabus regeneration/.test(e.message)), false);
    assert.ok(result.proposal);
    assert.deepEqual(result.proposal.groups.map(g => g.targetSection), ["table_instruction"]);
  } finally { db.restore(); resetClarificationFlags(); }
});

test("AUTO-09: Auto + a named Learning Plan outranks a multi-key classifier route, no SECTION_CHOICE", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  resetClarificationFlags();
  scriptOutputs([JSON.stringify({ clarification: null, edits: [{ nodeId: "node_0_topic_text_0", findText: ORIGINAL_PLAN[0].topic, replaceText: "GAD policy and Responsible Use of AI" }] })], {
    scope: { clarification: null, plans: [{ sectionId: "table_instruction", action: "REFINE", ranges: [], cells: [{ rowNumber: 1, field: "topic" }], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 1 }] },
  });
  // Live e6920a51e9ac626154915544: the classifier routed three keys while the
  // instruction literally named the Learning Plan (the synthetic template's
  // learning-plan loop is table_instruction).
  provider.forcedStrategy = forcedNarrowStrategy({
    scopeKeys: ["table_instruction", "course_outcomes"],
    effectiveBinding: { basis: "named_section", keys: ["table_instruction"], ambiguous: false },
  });
  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
      mode: "full", auto: true,
      instruction: "Create the learning plan. For Week 1, explicitly include GAD policy and Responsible Use of AI as topics.",
      onEvent: (type, message) => events.push({ type, message }),
    }));
    assert.equal(events.some(e => e.type === "clarification" && /Which section/.test(e.message)), false,
      "the deterministic named binding must not raise the neutral section_choice");
    assert.ok(result.proposal);
    assert.deepEqual(result.proposal.groups.map(g => g.targetSection), ["table_instruction"],
      "the classifier's course_outcomes guess is not part of the narrowed route");
    assert.equal(db.aiUpdates.size, 1);
  } finally { db.restore(); resetClarificationFlags(); }
});

test("AUTO-10: Auto + two instructor-named sections still asks the neutral section_choice", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  resetClarificationFlags();
  scriptOutputs([]);
  provider.forcedStrategy = forcedNarrowStrategy({
    scopeKeys: ["table_instruction", "course_outcomes"],
    effectiveBinding: { basis: "named_section", keys: ["table_instruction"], ambiguous: false },
  });
  const instruction = "Rewrite the learning plan and course outcomes.";
  try {
    await assert.rejects(
      ai.generateSyllabusSuggestion(generationParams(draft, {
        mode: "full", auto: true, instruction,
      })),
      (err) => {
        assert.equal(err.status, 422);
        assert.equal(err.requiresClarification, true);
        assert.equal(err.reasonCode, "SECTION_CHOICE");
        assert.deepEqual(err.clarificationAction.options.map(option => option.key), ["table_instruction", "course_outcomes"]);
        assert.equal(err.clarificationAction.instruction, instruction);
        return true;
      },
    );
    assert.equal(provider.calls.length, 0, "the ask still happens before any generation call");
    assert.equal(db.aiUpdates.size, 0);
  } finally { db.restore(); resetClarificationFlags(); }
});

test("Auto + routed keys covering every editable section falls through instead of asking section_choice", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const { editableSectionKeys } = require("../src/modules/ai/generation/template-lock");
  const allKeys = editableSectionKeys(draft.template.structure, {});
  assert.ok(allKeys.length > 1, "fixture template has several editable sections");
  resetClarificationFlags();
  scriptOutputs([]);
  provider.forcedStrategy = forcedNarrowStrategy({
    scopeKeys: allKeys, effectiveBinding: classifierBinding(allKeys),
  });
  try {
    let caught = null;
    try {
      await ai.generateSyllabusSuggestion(generationParams(draft, {
        mode: "full", auto: true, instruction: "Create a syllabus for ITEC 312",
      }));
    } catch (err) { caught = err; }
    assert.notEqual(caught?.reasonCode, "SECTION_CHOICE",
      "covering every editable section must not raise section_choice");
    assert.notEqual(caught?.clarificationKind, "section_choice");
    assert.ok(provider.calls.length > 0, "generation was attempted past the Auto gate");
  } finally { db.restore(); resetClarificationFlags(); }
});

test("Auto + two routed sections of the full catalogue still asks section_choice", async () => {
  const draft = createDraft();
  useDraft(draft);
  const db = withDb(draft);
  const routed = ["table_instruction", "course_outcomes"];
  resetClarificationFlags();
  scriptOutputs([]);
  provider.forcedStrategy = forcedNarrowStrategy({
    scopeKeys: routed, effectiveBinding: classifierBinding(routed),
  });
  const instruction = "Update the grading system and the assessment measures.";
  try {
    await assert.rejects(
      ai.generateSyllabusSuggestion(generationParams(draft, {
        mode: "full", auto: true, instruction,
      })),
      (err) => {
        assert.equal(err.status, 422);
        assert.equal(err.requiresClarification, true);
        assert.equal(err.reasonCode, "SECTION_CHOICE");
        assert.equal(err.clarificationKind, "section_choice");
        assert.deepEqual(err.clarificationAction.options.map(option => option.key), routed);
        return true;
      },
    );
    assert.equal(provider.calls.length, 0, "the ask still happens before any generation call");
    assert.equal(db.aiUpdates.size, 0);
  } finally { db.restore(); resetClarificationFlags(); }
});


// §138 Phase 2 — A/B-guarded fill split. Off by default; this test opts in
// with inline env only and verifies authorization, additivity and group shape.
test("§140: split fill issues one authorized pass per section and keeps the proposal group shape", async () => {
  const draft = createDraft();
  draft.contents.table_instruction[0] = { ...draft.contents.table_instruction[0], topic: "" };
  draft.contents.notes = "";
  useDraft(draft);
  const db = withDb(draft);
  const previousSplit = process.env.AI_SECTION_SPLIT;
  process.env.AI_SECTION_SPLIT = "true";
  const keys = ["table_instruction", "notes"];
  provider.forcedStrategy = forcedNarrowStrategy({
    strategy: "regenerate_sections", scopeKeys: [], sectionKeys: keys,
    fillMissingRequested: true, preserveExplicit: true, fillMissingKeys: keys,
    regenerateKeys: [], referenceActions: [],
  });
  scriptOutputs([
    { table_instruction: draft.contents.table_instruction.map((row, index) => index === 0
      ? { ...row, topic: "Orientation and laboratory safety" } : row) },
    { notes: "<p>Added consultation note.</p>" },
  ], { asObject: true, scope: false,
    strategy: { coverage: "selection", targets: [{ phrase: "empty cells", keys }], action: "edit",
      referenceActions: [], fillMissingRequested: true, preserveExplicit: true,
      existingContentPolicy: "preserve_existing", confidence: 0.99 } });
  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
      mode: "segment", includeKeys: keys,
      instruction: "Fill every empty cell in the learning plan, outcomes and notes. Keep existing content.",
    }));
    const sectionCalls = provider.calls.filter(call => call.schemaOptions?.mode === "segment");
    assert.equal(sectionCalls.length, keys.length, "one generation call per section");
    assert.ok(sectionCalls.every(call => Array.isArray(call.schemaOptions.includeKeys) && call.schemaOptions.includeKeys.length === 1),
      "each pass is restricted to its own section");
    assert.deepEqual(sectionCalls.map(call => call.schemaOptions.includeKeys[0]), keys, "input order preserved");
    assert.deepEqual(result.proposal.groups.map(group => group.targetSection).sort(), [...keys].sort(), "proposal group set unchanged");
    // The blank Week-1 topic is filled by the generator; every other populated
    // cell must survive verbatim (additivity).
    assert.deepEqual(result.suggestion.table_instruction.slice(1).map(row => row.topic),
      draft.contents.table_instruction.slice(1).map(row => row.topic), "additivity: populated cells preserved");
    assert.deepEqual(db.state.contents, draft.contents, "generation never applies its proposal");
  } finally {
    db.restore();
    resetClarificationFlags();
    if (previousSplit === undefined) delete process.env.AI_SECTION_SPLIT;
    else process.env.AI_SECTION_SPLIT = previousSplit;
  }
});

// A fixed scalar in template.lockedFields must not be counted as an editable
// section by the full-mode guard, and a model that echoes it must not be able
// to overwrite the value the DB fixed mapping owns.
test("FIXED-MAP-01: a fixed scalar in lockedFields does not fabricate a full_mode_conflict", async () => {
  const structure = {
    ...STRUCTURE,
    variables: [
      ...STRUCTURE.variables,
      { name: "grading_policy", semantic: { confirmed: true, role: "generic" }, label: "Grading Policy" },
    ],
  };
  const FIXED_POLICY = "<p>Percentage weight system.</p>";
  const draft = createDraft({ id: "syl_fixed_map_1" });
  draft.template = {
    id: "template_locked",
    structure,
    // The scalar's own locked flag is false; only the DB mapping pins it.
    lockedFields: { grading_policy: FIXED_POLICY },
  };
  draft.contents = { ...draft.contents, grading_policy: FIXED_POLICY };
  useDraft(draft);
  const db = withDb(draft);
  const events = [];
  resetClarificationFlags();
  scriptOutputs([JSON.stringify({ clarification: null, edits: [{ nodeId: "node_0_topic_text_0", findText: ORIGINAL_PLAN[0].topic, replaceText: "Reworded topic" }] })], {
    scope: { clarification: null, plans: [{ sectionId: "table_instruction", action: "REFINE", ranges: [], cells: [{ rowNumber: 1, field: "topic" }], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 1 }] },
  });
  // Explicit Full (auto:false) keeps the full-mode guard active. The classifier
  // routes every section that is editable once the fixed scalar is excluded:
  // if the guard still counted `grading_policy` as an editable section, its
  // absence from `routed` would fabricate a full_mode_conflict.
  provider.forcedStrategy = forcedNarrowStrategy({
    scopeKeys: ["table_instruction", "course_outcomes", "notes"],
    effectiveBinding: classifierBinding(["table_instruction", "course_outcomes", "notes"]),
  });
  try {
    const result = await ai.generateSyllabusSuggestion(generationParams(draft, {
      mode: "full", auto: false, instruction: "Refine the first week of the learning plan and update the notes.",
      onEvent: (type, message) => events.push({ type, message }),
    }));
    // Explicit success: no clarification ask, a real proposal over the routed
    // editable sections, and a persisted update row.
    assert.equal(events.some(e => e.type === "clarification"), false);
    assert.ok(result?.proposal?.proposalId, "the run reaches a durable proposal");
    assert.ok(result.proposal.groups.length > 0);
    assert.equal(result.proposal.groups.some(group => group.targetSection === "grading_policy"), false);
    assert.equal(db.aiUpdates.size, 1);
    // The fixed scalar is not routed as a section.
    assert.equal(result.proposal.groups.some(group => group.targetSection === "grading_policy"), false);
  } finally { db.restore(); resetClarificationFlags(); }
});
