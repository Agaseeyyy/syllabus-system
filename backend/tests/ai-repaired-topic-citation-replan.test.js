"use strict";

// Repaired-topic citation re-plan: citation planning runs before the §150
// blank-cell repair, so a row whose topic cell was blank has no mapping after
// the repair fills it. These tests pin the scoped re-plan (topic fields only),
// the preserved assessment run/budget, and the honest failure metadata.

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const {
  replanRepairedTopicCitations, repairedTopicRows, parseRepairKey,
} = require("../src/modules/ai/generation/repaired-topic-citation-replan");
const { repairBlankGeneratedCells } = require("../src/modules/ai/generation/blank-cell-repair");
const { createCitationAssessmentRun } = require("../src/modules/ai/references/citation-assessment-run");
const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { createCatalogEvidenceStore } = require("../src/modules/ai/references/catalog-evidence-store");
const { reviewFromMapping } = require("../src/modules/ai/references/topic-citation-bindings");
const { citationLinesFromReferenceText } = require("../src/modules/ai/references/citation-matching");
const proposalService = require("../src/modules/ai/generation/proposal-service");
const { persistFreshGenerationProposal } = require("../src/modules/ai/generation/fresh-generation-proposal");
const { classifyProvenance } = require("../src/modules/book-lookup/utils/evidence-provenance");
const plannerPath = require.resolve("../src/modules/ai/references/topic-citation-planner");

const STRUCTURE = {
  variables: [],
  loops: [{
    name: "learning_plan",
    valueSource: "user",
    semantic: { role: "learning_plan", confirmed: true },
    fields: [
      { name: "week", valueSource: "user", semantic: { role: "week_range", confirmed: true } },
      { name: "topic", valueSource: "user", semantic: { role: "learning_content", confirmed: true } },
      { name: "desired_learning_outcomes", valueSource: "user", semantic: { role: "learning_outcomes", confirmed: true } },
      { name: "refs", valueSource: "user", semantic: { role: "references", confirmed: true } },
    ],
  }],
};

// Weekly citations are independent of the additional-reference view, so this
// structure mirrors the path where a repaired row can hold its own citation.
const WEEKLY_STRUCTURE = {
  variables: [{
    name: "additional",
    resourceContent: "references",
    referencePurpose: "additional",
    semantic: { role: "references", confirmed: true },
  }],
  loops: STRUCTURE.loops,
};

const EXISTING_MAPPING = {
  contractVersion: 1,
  sourceMembership: "weekly",
  rowId: "row-0",
  rowIndex: 0,
  topicField: "topic",
  topicHash: "hash-0",
  topicText: "Orientation",
  classification: "instructional",
  topics: [],
  sources: [],
  evidence: [],
  assignments: [],
  gaps: [{ componentId: "t1:c1", phrase: "Orientation", status: "unavailable", reason: "no_usable_candidates" }],
  status: "unavailable",
  citationCellHash: "cell-hash-0",
  renderedCitations: [],
  policyVersion: "v1",
};

function appliedKey(section, rowIndex, field) {
  return `${section}\u0000${rowIndex}\u0000${field}`;
}

function emptySuggestion(rows = 5) {
  return {
    learning_plan: Array.from({ length: rows }, (_, index) => ({
      week: `Week ${index + 1}`,
      topic: "",
      desired_learning_outcomes: "Outcome",
      refs: "",
    })),
  };
}

test("only repaired TOPIC fields are in scope; DLO and other fields are ignored", () => {
  const applied = [
    appliedKey("learning_plan", 3, "topic"),
    appliedKey("learning_plan", 1, "topic"),
    appliedKey("learning_plan", 4, "desired_learning_outcomes"),
    appliedKey("learning_plan", 6, "refs"),
    appliedKey("other_section", 2, "topic"),
    "malformed-key",
  ];
  assert.deepEqual(repairedTopicRows({ structure: STRUCTURE, applied }), { learning_plan: [1, 3] });
  assert.deepEqual(repairedTopicRows({
    structure: STRUCTURE,
    applied: [appliedKey("learning_plan", 4, "desired_learning_outcomes")],
  }), {}, "a DLO-only repair cannot change citation requirements");
  assert.deepEqual(parseRepairKey(appliedKey("learning_plan", 7, "topic")),
    { section: "learning_plan", rowIndex: 7, field: "topic" });
});

test("a DLO-only repair does not call the citation planner", async () => {
  let calls = 0;
  const suggestion = emptySuggestion(3);
  const result = await replanRepairedTopicCitations({
    suggestion,
    structure: STRUCTURE,
    applied: [appliedKey("learning_plan", 2, "desired_learning_outcomes")],
    assessmentRun: createCitationAssessmentRun(),
    planner: async () => { calls++; },
  });
  assert.equal(calls, 0);
  assert.equal(result.replanned, false);
  assert.equal(result.suggestion, suggestion, "no repair means no clone and no rewrite");
});

test("the scoped re-plan passes exactly the repaired rows, a fresh plan map and the same run", async () => {
  const assessmentRun = createCitationAssessmentRun();
  const decisionCache = assessmentRun.decisionCache;
  const suggestion = emptySuggestion(5);
  suggestion.learning_plan[0] = {
    ...suggestion.learning_plan[0], topic: "Orientation", refs: "Existing. 2020. Book. Press.",
    referenceMapping: EXISTING_MAPPING,
  };
  const secondMapping = { ...EXISTING_MAPPING, rowId: "row-1", rowIndex: 1, topicText: "Data" };
  suggestion.learning_plan[1] = {
    ...suggestion.learning_plan[1], topic: "Data", refs: "Second. 2021. Book. Press.",
    referenceMapping: secondMapping,
  };
  let captured = null;
  const planner = async (rows, structure, options) => {
    captured = { rows, structure, options };
    for (const rowIndex of options.scopedRowIndices.learning_plan) {
      rows.learning_plan[rowIndex].referenceMapping = { ...EXISTING_MAPPING, rowId: `new-${rowIndex}`, rowIndex };
    }
  };
  const result = await replanRepairedTopicCitations({
    suggestion,
    structure: STRUCTURE,
    applied: [
      appliedKey("learning_plan", 4, "topic"),
      appliedKey("learning_plan", 2, "topic"),
      appliedKey("learning_plan", 3, "desired_learning_outcomes"),
    ],
    assessmentRun,
    decisionCache,
    catalogEvidence: { marker: "catalog" },
    course: { title: "Networking", description: "Networks" },
    currentContents: { learning_plan: [] },
    instruction: "Cite sources for subnetting",
    citationRequest: { allowedSourceTags: ["CSPC_LIBRARY"] },
    referenceEvidenceByKey: { additional: [] },
    requestedConcepts: ["subnetting"],
    priorityBookIds: ["book-1"],
    exclusiveBooks: true,
    allowedKeys: ["learning_plan", "additional"],
    callModel: async () => null,
    planner,
  });

  assert.deepEqual(captured.options.scopedRowIndices, { learning_plan: [2, 4] });
  assert.deepEqual(captured.options.planKeys, ["learning_plan"], "only repaired loops are re-planned");
  assert.deepEqual(captured.options.allowedKeys, ["learning_plan", "additional"],
    "the original writable citation keys are preserved");
  assert.ok(captured.options.citationPlans instanceof Map);
  assert.equal(captured.options.citationPlans.size, 0, "the stale chunked/cached plan is not reused");
  assert.equal(captured.options.assessmentRun, assessmentRun, "the request's run is reused");
  assert.equal(captured.options.decisionCache, decisionCache, "the request's decision cache is reused");
  assert.deepEqual(captured.options.requestedConcepts, ["subnetting"]);
  assert.deepEqual(captured.options.priorityBookIds, ["book-1"]);
  assert.equal(captured.options.exclusiveBooks, true);
  assert.equal(captured.options.course.description, "Networks");
  assert.notEqual(captured.rows, suggestion, "the planner works on a clone");
  assert.equal(result.replanned, true);
  assert.deepEqual(result.suggestion.learning_plan[0].referenceMapping, EXISTING_MAPPING,
    "an existing mapping on another row survives byte-for-byte");
  assert.deepEqual(result.suggestion.learning_plan[1].referenceMapping, secondMapping,
    "the second existing mapping also survives");
  assert.equal(suggestion.learning_plan[2].referenceMapping, undefined, "the caller's object is not mutated");
  assert.ok(result.suggestion.learning_plan[2].referenceMapping);
  assert.ok(result.suggestion.learning_plan[4].referenceMapping);
  assert.equal(result.suggestion.learning_plan[3].referenceMapping, undefined, "the DLO repair is not scoped");
});

test("an HTML-empty topic repaired to <p>...</p> is re-planned", async () => {
  const baseline = [{
    week: "Week 1", topic: "Orientation", desired_learning_outcomes: "Saved", refs: "",
  }];
  const suggestion = {
    learning_plan: [
      ...baseline.map(row => ({ ...row })),
      { week: "Week 2", topic: "<p></p>", desired_learning_outcomes: "Explain normalization", refs: "" },
    ],
  };
  const repaired = await repairBlankGeneratedCells({
    suggestion,
    structure: STRUCTURE,
    currentContents: { learning_plan: baseline },
    callModel: async () => ({
      repairs: [{
        section: "learning_plan", rowIndex: 1, field: "topic", value: "<p>Normalization</p>",
      }],
    }),
  });
  assert.deepEqual(repaired.applied, [appliedKey("learning_plan", 1, "topic")],
    "the HTML-empty cell is repaired");
  let captured = null;
  const result = await replanRepairedTopicCitations({
    suggestion: repaired.suggestion,
    structure: STRUCTURE,
    repaired,
    assessmentRun: createCitationAssessmentRun(),
    planner: async (rows, structure, options) => {
      captured = options;
      rows.learning_plan[1].referenceMapping = { ...EXISTING_MAPPING, rowIndex: 1 };
    },
  });
  assert.deepEqual(captured.scopedRowIndices, { learning_plan: [1] });
  assert.equal(result.suggestion.learning_plan[1].topic, "<p>Normalization</p>");
  assert.ok(result.suggestion.learning_plan[1].referenceMapping);
});

test("a failed re-plan attaches an honest unassessed review and never writes a citation", async () => {
  const suggestion = emptySuggestion(2);
  suggestion.learning_plan[1].topic = "Normalization";
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = message => warnings.push(String(message));
  let result;
  try {
    result = await replanRepairedTopicCitations({
      suggestion,
      structure: STRUCTURE,
      applied: [appliedKey("learning_plan", 1, "topic")],
      assessmentRun: createCitationAssessmentRun(),
      planner: async () => { throw new Error("planner exploded"); },
    });
  } finally {
    console.warn = originalWarn;
  }
  const row = result.suggestion.learning_plan[1];
  assert.equal(result.replanned, false);
  assert.equal(result.error, "planner exploded");
  assert.equal(row.referenceMapping, undefined, "no fabricated mapping");
  assert.equal(row.refs, "", "no citation line is written");
  assert.equal(row.referenceReview.rowStatus, "unavailable");
  assert.equal(row.referenceReview.advisoryVerdict, "unsupported");
  assert.equal(row.referenceReview.coverageAssessment, "not_assessed_after_repair");
  assert.equal(row.referenceReview.reasonCode, "coverage_not_assessed_after_repair");
  assert.match(row.referenceReview.note, /Coverage was not assessed after the blank topic cell was repaired/);
  assert.match(row.referenceReview.note, /planner exploded/);
  assert.ok(warnings.some(message => /repaired-topic citation re-plan failed/.test(message)));
});

test("a topic repair without the request's assessment run is not re-planned", async () => {
  const suggestion = emptySuggestion(2);
  let calls = 0;
  const result = await replanRepairedTopicCitations({
    suggestion,
    structure: STRUCTURE,
    applied: [appliedKey("learning_plan", 1, "topic")],
    planner: async () => { calls++; },
  });
  assert.equal(calls, 0, "a second assessment run/budget is never created");
  assert.equal(result.replanned, false);
  assert.equal(result.suggestion.learning_plan[1].referenceReview.coverageAssessment, "not_assessed_after_repair");
});

// Offline harness for the real planner: discovery is replaced with a fixed
// catalog record and the database lookup is a no-op.
async function withPlannerStubs(catalog, run) {
  const originalLoad = Module._load;
  const calls = [];
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === plannerPath && request === "../../book-lookup") {
      return {
        classifyProvenance,
        discoverCandidates: async (query, options) => {
          calls.push({ query, ...options });
          return {
            candidates: (catalog[query] ?? []).filter(book =>
              options.sourceTags.some(tag => book.sourceTags?.includes(tag))),
            chunksByBookId: new Map(),
            status: { title: "completed", vector: "completed", description: "completed", contents: "completed", subjects: "completed", chunks: "completed" },
          };
        },
      };
    }
    if (parent?.filename === plannerPath && request === "../../../shared/lib/db") {
      return { prisma: { book: { findMany: async ({ where }) => (where?.id?.in ?? []).map(id => ({ id, authors: [] })) } } };
    }
    return originalLoad.call(this, request, parent, ...args);
  };
  try {
    delete require.cache[plannerPath];
    const { planWeeklyCitations } = require(plannerPath);
    return await run(planWeeklyCitations, calls);
  } finally {
    Module._load = originalLoad;
    delete require.cache[plannerPath];
  }
}

function fixedJudge(verdict = "unsupported") {
  return async ({ syllabusPrompt, zodSchema }) => {
    const { cases } = JSON.parse(syllabusPrompt);
    return zodSchema.parse({
      decisions: cases.map(item => (verdict === "supported"
        ? { id: item.id, verdict: "supported", quote: item.evidence.slice(0, 60), sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "full_component", reason: "Covered." }
        : { id: item.id, verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false, coverageRelation: "none", reason: "No treatment." })),
    });
  };
}

test("the real planner leaves a repaired row with an unavailable/unsupported mapping and review", async () => {
  const catalog = {
    Normalization: [{
      id: "db-book",
      title: "Database Systems",
      description: "Normalization removes redundancy from relational schemas.",
      sourceTags: ["CSPC_LIBRARY"],
      sourceUrls: ["https://lib/biblionumber=200"],
      rawData: {},
    }],
  };
  await withPlannerStubs(catalog, async () => {
    const suggestion = {
      additional: "",
      learning_plan: [
        { _rowId: "row-0", week: "Week 1", topic: "Orientation", desired_learning_outcomes: "Saved", refs: "", referenceMapping: EXISTING_MAPPING },
        { week: "Week 2", topic: "Normalization", desired_learning_outcomes: "Explain normalization", refs: "" },
      ],
    };
    const result = await replanRepairedTopicCitations({
      suggestion,
      structure: WEEKLY_STRUCTURE,
      applied: [appliedKey("learning_plan", 1, "topic")],
      assessmentRun: createCitationAssessmentRun(),
      catalogEvidence: createCatalogEvidenceStore(),
      course: { title: "Databases", description: "Relational databases" },
      currentContents: {},
      instruction: "",
      citationRequest: defaultCitationRequest(),
      referenceEvidenceByKey: {},
      callModel: fixedJudge("unsupported"),
    });
    assert.equal(result.replanned, true);
    const row = result.suggestion.learning_plan[1];
    assert.ok(row.referenceMapping, "the repaired row is not left without citation metadata");
    assert.ok(["unavailable", "unsupported", "partial"].includes(row.referenceMapping.status),
      `no synthetic complete mapping (got ${row.referenceMapping.status})`);
    assert.equal(row.refs, "", "the refused source writes no citation line");
    const review = reviewFromMapping(row.referenceMapping);
    assert.notEqual(review.rowStatus, "complete");
    assert.notEqual(review.advisoryVerdict, "supported");
    assert.deepEqual(result.suggestion.learning_plan[0].referenceMapping, EXISTING_MAPPING,
      "the existing mapping on row 0 survives the real planner");
    assert.equal(result.suggestion.learning_plan[0].citationDiagnostics, undefined,
      "loop-wide planner diagnostics do not leak onto a row outside the repair scope");
  });
});

async function persistLearningPlanGroup(suggestion, structure = WEEKLY_STRUCTURE) {
  const originals = {
    createProposal: proposalService.createProposal,
    validateProposal: proposalService.validateProposal,
    persistProposal: proposalService.persistProposal,
  };
  proposalService.createProposal = args => ({ proposalId: "proposal_repaired_topic_test", ...args });
  proposalService.validateProposal = () => ({ valid: true, errors: [] });
  proposalService.persistProposal = async proposal => proposal;
  try {
    const proposal = await persistFreshGenerationProposal({
      suggestion,
      structure,
      currentContents: { additional: "", bibliography: "", learning_plan: [] },
      instruction: "",
      syllabusId: "syllabus_repaired_topic_test",
      actorId: "user_qa",
      baseUpdatedAt: "2026-11-29T00:00:00.000Z",
      standardsRevision: "rev_test",
    });
    return proposal.groups.find(group => group.targetSection === "learning_plan");
  } finally {
    Object.assign(proposalService, originals);
  }
}

function mappingRow(rowId, rowIndex) {
  return {
    ...EXISTING_MAPPING,
    rowId,
    rowIndex,
    status: "partial",
    assignments: [{ componentId: "t1:c1", sourceId: "book-0", evidenceId: "ev-0", basis: "catalog_title", method: "direct_phrase" }],
    evidence: [{ evidenceId: "ev-0", sourceId: "book-0", basis: "catalog_title", text: "Orientation in practice.", locator: "title" }],
    sources: [{ kind: "catalog", sourceId: "book-0", bookId: "book-0", citationId: "book:0", title: "Mapped Book",
      role: "credited", identityFingerprint: "fingerprint-0", campus: true, inBibliography: true }],
    gaps: [],
    renderedCitations: ["Mapped Book. 2020. Campus Press."],
  };
}

function fallbackReview() {
  return {
    rowIndex: 1,
    status: "needs_review",
    evidenceStatus: "unavailable",
    advisoryVerdict: "unsupported",
    uncoveredSubtopics: ["Normalization"],
    rowStatus: "unavailable",
    coverageAssessment: "not_assessed_after_repair",
    reasonCode: "coverage_not_assessed_after_repair",
    note: "Coverage was not assessed after the blank topic cell was repaired. planner exploded",
  };
}

test("persisted group metadata merges a repaired fallback review with mapping-derived reviews", async () => {
  const suggestion = {
    additional: "",
    learning_plan: [
      { _rowId: "row-0", week: "Week 1", topic: "Orientation", desired_learning_outcomes: "Saved", refs: "Mapped Book. 2020. Campus Press.",
        referenceMapping: mappingRow("row-0", 0) },
      { _rowId: "row-1", week: "Week 2", topic: "Normalization", desired_learning_outcomes: "Explain normalization", refs: "",
        referenceReview: fallbackReview() },
    ],
  };
  const group = await persistLearningPlanGroup(suggestion);
  const reviews = group.metadata.referenceReview;
  assert.equal(reviews.length, 2, "both the mapping row and the repaired fallback row are visible");
  const mapped = reviews.find(review => review.rowIndex === 0);
  const repaired = reviews.find(review => review.rowIndex === 1);
  assert.equal(mapped.advisoryVerdict, "partial", "row 0 stays mapping-derived");
  assert.equal(mapped.bookTitle, "Mapped Book");
  assert.equal(mapped.rowStatus, "partial");
  assert.equal(repaired.advisoryVerdict, "unsupported");
  assert.equal(repaired.rowStatus, "unavailable");
  assert.equal(repaired.coverageAssessment, "not_assessed_after_repair");
  assert.match(repaired.note, /Coverage was not assessed after the blank topic cell was repaired/);
  assert.equal(group.metadata.referenceMapping.length, 1, "the fallback review never creates a mapping");
  assert.equal(group.metadata.referenceMapping[0].rowIndex, 0);
});

test("a no-assessment-run fallback review still reaches the persisted group", async () => {
  const suggestion = {
    additional: "",
    learning_plan: [
      { _rowId: "row-0", week: "Week 1", topic: "Orientation", desired_learning_outcomes: "Saved", refs: "Mapped Book. 2020. Campus Press.",
        referenceMapping: mappingRow("row-0", 0) },
      { week: "Week 2", topic: "Normalization", desired_learning_outcomes: "Explain normalization", refs: "" },
    ],
  };
  let plannerCalls = 0;
  const replanned = await replanRepairedTopicCitations({
    suggestion,
    structure: STRUCTURE,
    applied: [appliedKey("learning_plan", 1, "topic")],
    planner: async () => { plannerCalls++; },
  });
  assert.equal(plannerCalls, 0, "no run means no planner call");
  const group = await persistLearningPlanGroup(replanned.suggestion);
  const repaired = group.metadata.referenceReview.find(review => review.rowIndex === 1);
  assert.ok(repaired, "the fallback review survives persistence even though another row has a mapping");
  assert.equal(repaired.advisoryVerdict, "unsupported");
  assert.equal(repaired.rowStatus, "unavailable");
  assert.equal(repaired.coverageAssessment, "not_assessed_after_repair");
  assert.match(repaired.note, /Coverage was not assessed after the blank topic cell was repaired/);
});

// A bibliography-membership template (not an additional-reference view): the
// repaired row's citation must be written into the shared bibliography.
test("bibliography membership writes the repaired row's citation into the bibliography", async () => {
  const structure = {
    variables: [{ name: "bibliography", resourceContent: "references", semantic: { role: "references", confirmed: true } }],
    loops: STRUCTURE.loops,
  };
  const catalog = {
    Normalization: [{
      id: "db-book",
      title: "Database Systems",
      description: "Normalization removes redundancy from relational schemas.",
      sourceTags: ["CSPC_LIBRARY"],
      sourceUrls: ["https://lib/biblionumber=300"],
      rawData: {},
    }],
  };
  await withPlannerStubs(catalog, async () => {
    const suggestion = {
      bibliography: "",
      learning_plan: [
        { _rowId: "row-0", week: "Week 1", topic: "Orientation", desired_learning_outcomes: "Saved", refs: "" },
        { week: "Week 2", topic: "Normalization", desired_learning_outcomes: "Explain normalization", refs: "" },
      ],
    };
    const result = await replanRepairedTopicCitations({
      suggestion,
      structure,
      applied: [appliedKey("learning_plan", 1, "topic")],
      assessmentRun: createCitationAssessmentRun(),
      catalogEvidence: createCatalogEvidenceStore(),
      course: { title: "Databases", description: "Relational databases" },
      currentContents: {},
      instruction: "",
      citationRequest: defaultCitationRequest(),
      referenceEvidenceByKey: {},
      callModel: fixedJudge("supported"),
      allowedKeys: ["learning_plan", "bibliography"],
    });
    const row = result.suggestion.learning_plan[1];
    assert.ok(row.referenceMapping, "the repaired row receives a mapping");
    assert.equal(row.referenceMapping.status, "complete");
    assert.equal(row.referenceMapping.sourceMembership, "bibliography");
    assert.ok(row.referenceMapping.renderedCitations.length);
    const bibliographyLines = citationLinesFromReferenceText(result.suggestion.bibliography);
    for (const line of row.referenceMapping.renderedCitations) {
      assert.ok(bibliographyLines.includes(line), `the mapping citation "${line}" is present in the bibliography`);
    }
    assert.equal(row.refs, row.referenceMapping.renderedCitations.join("\n"));
  });
});

test("a bibliography-membership re-plan without the reference key never claims an absent citation", async () => {
  const structure = {
    variables: [{ name: "bibliography", resourceContent: "references", semantic: { role: "references", confirmed: true } }],
    loops: STRUCTURE.loops,
  };
  const catalog = {
    Normalization: [{
      id: "db-book",
      title: "Database Systems",
      description: "Normalization removes redundancy from relational schemas.",
      sourceTags: ["CSPC_LIBRARY"],
      sourceUrls: ["https://lib/biblionumber=300"],
      rawData: {},
    }],
  };
  await withPlannerStubs(catalog, async () => {
    const suggestion = {
      bibliography: "",
      learning_plan: [
        { _rowId: "row-0", week: "Week 1", topic: "Orientation", desired_learning_outcomes: "Saved", refs: "" },
        { week: "Week 2", topic: "Normalization", desired_learning_outcomes: "Explain normalization", refs: "" },
      ],
    };
    const result = await replanRepairedTopicCitations({
      suggestion,
      structure,
      applied: [appliedKey("learning_plan", 1, "topic")],
      assessmentRun: createCitationAssessmentRun(),
      catalogEvidence: createCatalogEvidenceStore(),
      course: { title: "Databases", description: "Relational databases" },
      currentContents: {},
      instruction: "",
      citationRequest: defaultCitationRequest(),
      referenceEvidenceByKey: {},
      callModel: fixedJudge("supported"),
      allowedKeys: ["learning_plan"],
    });
    const row = result.suggestion.learning_plan[1];
    assert.equal(result.suggestion.bibliography, "", "no unauthorized bibliography write");
    assert.ok(row.referenceMapping, "the repaired row still carries honest metadata");
    assert.notEqual(row.referenceMapping.status, "complete");
    const bibliographyLines = citationLinesFromReferenceText(result.suggestion.bibliography);
    for (const line of row.referenceMapping.renderedCitations) {
      assert.ok(bibliographyLines.includes(line), "a claimed citation must already be in the bibliography");
    }
    assert.equal(row.refs, "", "no citation line is written into the repaired cell");
  });
});

test("persistWithBlankCellRepair re-plans after repair and before persistence", async () => {
  const helperModule = require("../src/modules/ai/generation/repaired-topic-citation-replan");
  const freshModule = require("../src/modules/ai/generation/fresh-generation-proposal");
  const repairModule = require("../src/modules/ai/generation/blank-cell-repair");
  const originalHelper = helperModule.replanRepairedTopicCitations;
  const originalPersist = freshModule.persistFreshGenerationProposal;
  const originalRepair = repairModule.repairBlankGeneratedCells;
  const servicePath = require.resolve("../src/modules/ai/ai.service");
  const events = [];
  let helperArgs = null;
  let persistArgs = null;
  const repairedSuggestion = emptySuggestion(2);
  repairedSuggestion.learning_plan[1].topic = "Normalization";
  const repaired = {
    suggestion: repairedSuggestion,
    missing: [{ section: "learning_plan", rowIndex: 1, field: "topic" }],
    applied: [appliedKey("learning_plan", 1, "topic")],
    unresolved: [],
  };
  const assessmentRun = createCitationAssessmentRun();

  helperModule.replanRepairedTopicCitations = async args => {
    events.push("replan");
    helperArgs = args;
    return { suggestion: args.suggestion, repairedRows: { learning_plan: [1] }, replanned: true, error: null };
  };
  repairModule.repairBlankGeneratedCells = async () => {
    events.push("repair");
    return repaired;
  };
  freshModule.persistFreshGenerationProposal = async args => {
    events.push("persist");
    persistArgs = args;
    return { groups: [] };
  };
  delete require.cache[servicePath];
  try {
    const { persistWithBlankCellRepair } = require(servicePath);
    await persistWithBlankCellRepair({
      persistArgs: {
        suggestion: emptySuggestion(2),
        structure: STRUCTURE,
        currentContents: { learning_plan: [] },
        instruction: "create the learning plan",
        course: { title: "Databases" },
        onEvent: () => {},
      },
      modelArgs: {},
      citationContext: {
        assessmentRun,
        decisionCache: assessmentRun.decisionCache,
        catalogEvidence: { marker: "catalog" },
        course: { title: "Databases", description: "Relational databases" },
        requestedConcepts: ["normalization"],
        selectedBooks: [],
        priorityBookIds: ["book-1"],
        exclusiveBooks: true,
        allowedKeys: ["learning_plan", "additional"],
        callModel: async () => null,
      },
    });
    assert.deepEqual(events, ["repair", "replan", "persist"],
      "the re-plan runs after repair and before persistence");
    assert.equal(helperArgs.assessmentRun, assessmentRun);
    assert.equal(helperArgs.decisionCache, assessmentRun.decisionCache);
    assert.equal(helperArgs.course.description, "Relational databases");
    assert.deepEqual(helperArgs.priorityBookIds, ["book-1"]);
    assert.deepEqual(helperArgs.allowedKeys, ["learning_plan", "additional"]);
    assert.equal(helperArgs.repaired, repaired);
    assert.equal(persistArgs.suggestion, repairedSuggestion);
    assert.equal(persistArgs.repairedCells, repaired, "repair diagnostics reach persistence");
  } finally {
    helperModule.replanRepairedTopicCitations = originalHelper;
    freshModule.persistFreshGenerationProposal = originalPersist;
    repairModule.repairBlankGeneratedCells = originalRepair;
    delete require.cache[servicePath];
  }
});
