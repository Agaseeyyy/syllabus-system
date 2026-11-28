"use strict";

// Offline acceptance fixtures for catalog-assisted learning-plan generation
// (proposal-catalog-assisted-learning-plan.md §8, corrected after the read-only
// review). Fixed inputs derived from the retained sample findings; no provider,
// no database, no DOCX extraction.
//
// These run the REAL resolution path - draft annotations -> row identity ->
// buildScheduledBlocks -> canonical requirements -> planner - and stub only the
// model, catalog discovery and database at their own boundaries.

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const { spawnSync } = require("node:child_process");
const net = require("node:net");
const tls = require("node:tls");

// Refuse every real boundary BEFORE any project module loads, so a cached
// module cannot hold a live client. Asserted again in test.after below.
const violations = [];
net.Socket.prototype.connect = function () { violations.push("net.Socket.connect"); throw new Error("network blocked in offline fixtures"); };
tls.connect = function () { violations.push("tls.connect"); throw new Error("network blocked in offline fixtures"); };
global.fetch = function () { violations.push("fetch"); return Promise.reject(new Error("network blocked in offline fixtures")); };
test.after(() => { assert.deepEqual(violations, [], `offline fixtures reached a real boundary: ${violations.join(", ")}`); });

const plannerPath = require.resolve("../src/modules/ai/references/topic-citation-planner");
const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
const { buildTopicRequirements, contentItemKey } = require("../src/modules/ai/references/plan-topics");
const { validateRowMapping } = require("../src/modules/ai/references/topic-citation-bindings");
const { resolveDraftAnnotations, parseDraftAnnotations, indexRetainedSources } = require("../src/modules/ai/references/proposed-bindings");
const { catalogRefId } = require("../src/modules/ai/references/catalog-format");
const { createCatalogEvidenceStore } = require("../src/modules/ai/references/catalog-evidence-store");
const { citationPolicy, defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { createCitationAssessmentRun } = require("../src/modules/ai/references/citation-assessment-run");
const { citationCourseSubjectFrom } = require("../src/modules/ai/generation/reference-postprocess");
const { getSyllabusPrompt } = require("../src/modules/ai/llm/prompts");
const { buildScheduledBlocks } = require("../src/modules/ai/generation/scheduled-blocks");
const { CATALOG_SOURCE_TAGS } = require("../src/modules/ai/references/constants");
const bookLookup = require("../src/modules/book-lookup");

const COLUMNS = { weekField: "week", topicField: "topic", referencesField: "refs" };
const COURSE = { title: "Methods of Research in Computing", code: "ITA-315", description: "Research processes, design and ethics for computing investigations." };
const PATH_STATUSES = { title: "completed", vector: "completed", description: "completed", contents: "completed", subjects: "completed", chunks: "completed" };
const POLICY = citationPolicy(defaultCitationRequest(), []);
const READ = { courseSubject: COURSE, citationPolicy: POLICY, sourceTags: CATALOG_SOURCE_TAGS, yearFloor: null };

function campusBook(id, title, description, options = {}) {
  return { id, title, subtitle: null, description, publishYear: options.publishYear ?? 2023, publisher: "Academic Press",
    isbn10: null, isbn13: null, sourceTags: options.sourceTags ?? ["CSPC_LIBRARY"],
    sourceUrls: options.sourceUrls ?? [`https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=${options.biblio ?? id}`],
    rawData: { tableOfContents: options.tableOfContents ?? [] }, authors: [{ name: "Credited Author" }] };
}

// The store the drafting tool would have left behind, retained under exactly the
// course identity the planner reads it back with.
function retainedStore(books, courseSubject = COURSE) {
  const store = createCatalogEvidenceStore();
  for (const [query, candidates] of books) {
    store.retain({ query, contextQuery: `${courseSubject.title}. ${query}`, courseSubject, citationPolicy: POLICY,
      sourceTags: CATALOG_SOURCE_TAGS, yearFloor: null,
      result: { candidates, chunksByBookId: new Map(), status: { ...PATH_STATUSES } } });
  }
  return store;
}

function planStructure() {
  const field = (name, role) => ({ name, valueSource: "user", semantic: { role, confirmed: true } });
  return { variables: [], loops: [{ name: "plan", valueSource: "user", minRows: 1, semantic: { role: "learning_plan", confirmed: true },
    fields: [field("week", "week_range"), field("topic", "learning_content"), field("refs", "references")] }] };
}

/**
 * Take fixed draft annotations through the same two builds the generator uses:
 * an unclassified build supplies the content of record the annotations must
 * account for, the classified rebuild is what the request cites from. This is
 * the handoff the review found broken, so it is exercised here rather than
 * mocked.
 */
function resolveDraft(rows, annotations, store) {
  const contents = { plan: rows };
  const validation = buildScheduledBlocks(contents, planStructure());
  const resolved = resolveDraftAnnotations(parseDraftAnnotations(annotations).annotations,
    new Map(validation.map(schedule => [schedule.planKey, schedule.requirements])),
    indexRetainedSources(store.read(READ).candidates));
  const schedules = buildScheduledBlocks(contents, planStructure(), { itemClassifications: resolved.classifications });
  return { ...resolved, requirements: schedules[0].requirements,
    bindings: resolved.bindings.plan ?? new Map(), declared: resolved.declared.plan ?? new Set(),
    annotations: parseDraftAnnotations(annotations).annotations };
}

// The default reviewer: it accepts only when the excerpt it was given actually
// names the required phrase, and calls anything else a partial treatment, so
// every fixture verdict stays traceable to the record behind it.
function judgeFromEvidence(item) {
  const teaches = String(item.evidence ?? "").toLowerCase().includes(String(item.topic).toLowerCase());
  return teaches
    ? { verdict: "supported", quote: item.topic, sameInstructionalMeaning: true, substantiveCoverage: true,
      coverageRelation: "full_component", reason: "Names the required subject and task." }
    : { verdict: "unsupported", sameInstructionalMeaning: true, substantiveCoverage: true,
      coverageRelation: "partial_component", reason: "Names the subject but stops short of the required task." };
}

/**
 * Run the real planner with discovery replaced by a call recorder and the model
 * replaced by a bounded decision table, so a fixture can prove the assisted path
 * issues no per-component search.
 */
async function withAssistedPlanner({ rows, requirements, bindings, declared, annotationTransport = "ok", store, decisions = {}, course = COURSE, modelFails = false, maxCalls, assessmentRun: suppliedRun = null, citationScope = null }, run) {
  const originalLoad = Module._load;
  const searches = [];
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === plannerPath && request === "../../book-lookup") {
      return {
        classifyProvenance: require("../src/modules/book-lookup/utils/evidence-provenance").classifyProvenance,
        discoverCandidates: async (query, options) => {
          searches.push({ query, ...options });
          return { candidates: [], chunksByBookId: new Map(), status: { ...PATH_STATUSES } };
        },
        findBooksByVectorSimilarity: async () => [],
      };
    }
    if (parent?.filename === plannerPath && request === "../../../shared/lib/db") {
      return { prisma: { book: { findMany: async ({ where }) => (where?.id?.in ?? []).map(id => ({ id, authors: [] })) } } };
    }
    return originalLoad.call(this, request, parent, ...args);
  };
  const callModel = async options => {
    if (modelFails) throw new Error("reviewer unavailable");
    const cases = JSON.parse(options.syllabusPrompt).cases ?? [];
    return { decisions: cases.map(item => {
      // A fixture override is passed through exactly as written, so a case can
      // omit a field the real reviewer might fail to report.
      const override = decisions[item.topic];
      if (override) return { id: item.id, ...override };
      return { id: item.id, ...judgeFromEvidence(item) };
    }) };
  };
  let planner;
  try {
    delete require.cache[plannerPath];
    ({ planWeeklyCitations: planner } = require(plannerPath));
  } finally {
    Module._load = originalLoad;
  }
  const originalResolver = bookLookup.resolveCatalogCandidates;
  bookLookup.resolveCatalogCandidates = async () => [];
  try {
    const assessmentRun = suppliedRun ?? createCitationAssessmentRun(maxCalls === undefined ? {} : { maxCalls });
    const outcome = await planner(structuredClone(rows), COLUMNS, {
      requirements, referenceText: "", sourceMembership: "weekly", allowBibliographyAdditions: true,
      citationPolicy: POLICY, courseSubject: course,
      catalogEvidence: store, assessmentRun, decisionCache: assessmentRun.decisionCache,
      callModel, catalogAssisted: true, proposedBindings: bindings,
      // The oracle is an external boundary; fixtures must not inherit a live
      // .env toggle and reach the network from a rescue pass. An empty oracle
      // supplies no evidence and keeps the fixture offline.
      evidenceOracle: { collect: async () => ({ records: [], sources: [], attempts: [], fetches: 0 }) },
      declaredBindings: declared ?? new Set(), annotationTransport,
      ...(citationScope ? { citationScope } : {}),
    });
    return await run({ outcome, searches, assessmentRun });
  } finally {
    bookLookup.resolveCatalogCandidates = originalResolver;
    delete require.cache[plannerPath];
  }
}

// Fixture entry point: build the schedule from the rows first (which mints
// their identities and classifies their items), then run the assisted planner
// over the same rows, exactly as generation does.
async function withDraftAssist({ rows, annotations, books, decisions = {}, store = null, annotationTransport = "ok", maxCalls, modelFails = false, citationScope = null }, run) {
  const catalogStore = store ?? retainedStore([["draft", books ?? []]]);
  const draft = resolveDraft(rows, annotations, catalogStore);
  return withAssistedPlanner({ rows, requirements: draft.requirements, bindings: draft.bindings, declared: draft.declared,
    annotationTransport, store: catalogStore, decisions, maxCalls, modelFails, citationScope }, outcome => run({ ...outcome, draft }));
}

// ---------------------------------------------------------------------------
// §3 steps 4-6: review the draft's own bindings, repair only what failed.
// ---------------------------------------------------------------------------

const MIXED_WEEK = "<ul><li>Research ethics</li><li>Gender responsiveness</li><li>Responsible AI</li></ul>";

test("catalog-assisted review judges the draft's own records without a second catalog search", async t => {
  const rows = [{ week: "Weeks 1-2", topic: "Research ethics and academic integrity", refs: "" }];
  const book = campusBook("research-eth", "Research Ethics in Computing",
    "Covers research ethics and academic integrity for computing students, including consent and data handling.");
  await withDraftAssist({
    rows, books: [book],
    annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Research ethics and academic integrity", purpose: "academic_instruction", sourceIds: [catalogRefId(book)] }] }],
  }, ({ outcome, searches, assessmentRun }) => {
    assert.deepEqual(searches, [], "a compatible draft must not relaunch per-component discovery");
    const mapping = outcome.mappings[0];
    assert.equal(mapping.status, "complete");
    assert.equal(mapping.topics[0].components.length, 2, "one annotated line, two independently required components");
    assert.equal(mapping.assignments.length, 2);
    assert.equal(mapping.sources[0].bookId, "research-eth");
    assert.equal(mapping.repairRound, undefined, "a proposal that passed needs no repair round");
    assert.equal(assessmentRun.stats.calls, 1, "one reviewed batch costs exactly one assessment call");
    assert.ok(validateRowMapping(mapping).ok);
    assert.equal(outcome.summary.catalogAssisted, true, "the pass reports which mode ran");
    assert.equal(outcome.summary.searchStats.campusQueries + outcome.summary.searchStats.backupQueries, 0);
    t.diagnostic(`two components from one retained record: searches=${searches.length}, `
      + `reviewed pairs=${outcome.summary.searchStats.proposedCandidates}, assessment calls=${assessmentRun.stats.calls}`);
  });
});

test("a suitable reading names the component it fell short on and carries the reviewer's explanation", async () => {
  const rows = [{ week: "Weeks 1-2", topic: "Binary arithmetic and two's complement representation", refs: "" }];
  const book = campusBook("number-systems", "Number System Fundamentals",
    "Covers binary arithmetic at length, and mentions two's complement representation once without teaching it.");
  await withDraftAssist({
    rows, books: [book],
    decisions: { "two's complement representation": { verdict: "unsupported", sameInstructionalMeaning: true, substantiveCoverage: true,
      coverageRelation: "partial_component", reason: "The required conversion procedure is not taught." } },
    annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Binary arithmetic and two's complement representation", purpose: "academic_instruction", sourceIds: [catalogRefId(book)] }] }],
  }, ({ outcome, searches }) => {
    assert.deepEqual(searches, []);
    const mapping = outcome.mappings[0];
    assert.equal(mapping.status, "partial", "a partially covering source cannot close the remaining requirement");
    assert.deepEqual(mapping.gaps.map(gap => gap.phrase), ["two's complement representation"]);
    assert.equal(mapping.suitableReadings.length, 1);
    const reading = mapping.suitableReadings[0];
    assert.equal(reading.verdict, "suitable_reading");
    assert.equal(reading.sourceId, "number-systems");
    assert.equal(reading.phrase, "two's complement representation", "suitability keeps the content item it was about");
    assert.ok(mapping.topics.flatMap(topic => topic.components).some(component => component.id === reading.componentId));
    assert.ok(reading.reason.includes("conversion procedure is not taught"), "the reviewer's own bounded explanation survives");
    assert.ok(reading.evidence.contentHash.length >= 8, "the anchored excerpt keeps its identity");
    assert.ok(validateRowMapping(mapping).ok);
    assert.ok(!mapping.renderedCitations.join("\n").match(/suitable|partial/i), "the printed citation stays a plain full citation");
  });
});

test("an unsuitable review is recorded as neither coverage nor a cited source", async () => {
  const rows = [{ week: "Weeks 1-2", topic: "Software testing strategies", refs: "" }];
  const adjacent = campusBook("diesel", "Diesel Engine Maintenance", "Covers fuel injection, mechanical testing and engine overhaul strategy.");
  await withDraftAssist({
    rows, books: [adjacent],
    decisions: { "Software testing strategies": { verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false,
      coverageRelation: "none", reason: "Testing here is mechanical, not software." } },
    annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Software testing strategies", purpose: "academic_instruction", sourceIds: [catalogRefId(adjacent)] }] }],
  }, ({ outcome }) => {
    const mapping = outcome.mappings[0];
    assert.equal(mapping.status, "unsupported");
    assert.equal(mapping.assignments.length, 0);
    assert.equal(mapping.sources.length, 0, "an unsuitable source is never cited");
    assert.equal(mapping.suitableReadings[0].verdict, "not_suitable");
    assert.ok(validateRowMapping(mapping).ok);
  });
});

test("one targeted repair round supplements a failed binding from the same retained pool and stops", async t => {
  const weakFit = campusBook("productivity", "Office Productivity Basics", "Covers documents, spreadsheets and configuration of report templates.");
  const networks = campusBook("networks", "Computer Networking", "Teaches network configuration, addressing and routing for campus networks.");
  const rows = [{ week: "Weeks 1-2", topic: "Network configuration", refs: "" }];
  await withDraftAssist({
    rows, books: [weakFit, networks],
    annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Network configuration", purpose: "academic_instruction", sourceIds: [catalogRefId(weakFit)] }] }],
  }, ({ outcome, searches, assessmentRun }) => {
    assert.deepEqual(searches, [], "the repair reuses retained records instead of searching again");
    const mapping = outcome.mappings[0];
    assert.equal(mapping.repairRound, 1, "the single bounded repair round ran");
    assert.equal(mapping.status, "complete");
    assert.equal(mapping.sources[0].bookId, "networks", "the repair replaced the failed reference, never the lesson");
    assert.equal(outcome.summary.searchStats.proposedCandidates, 1);
    assert.ok(outcome.summary.searchStats.repairCandidates >= 1, "the repair round saw the untried retained record");
    assert.ok(assessmentRun.stats.calls <= 2, `review plus one repair is bounded, got ${assessmentRun.stats.calls}`);
    assert.ok(validateRowMapping(mapping).ok);
    t.diagnostic(`failed binding repaired from the retained pool: searches=${searches.length}, `
      + `proposed=${outcome.summary.searchStats.proposedCandidates}, repair=${outcome.summary.searchStats.repairCandidates}, `
      + `assessment calls=${assessmentRun.stats.calls}`);
  });
});

test("complementary sources jointly serve a block and one passing source cannot erase the other requirement", async () => {
  const rows = [{ week: "Weeks 1-2", topic: "CPU architecture and motherboard buses", refs: "" }];
  const cpu = campusBook("cpu", "Computer Architecture", "Explains cpu architecture and how instructions execute.");
  const board = campusBook("board", "The Motherboard Handbook", "Describes motherboard buses, slots and expansion.");
  const annotations = sourceIds => [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
    { text: "CPU architecture and motherboard buses", purpose: "academic_instruction", sourceIds }] }];
  await withDraftAssist({
    rows, books: [cpu, board],
    annotations: annotations([catalogRefId(cpu), catalogRefId(board)]),
  }, ({ outcome }) => {
    const mapping = outcome.mappings[0];
    assert.equal(mapping.status, "complete");
    assert.deepEqual(mapping.sources.map(source => source.bookId).sort(), ["board", "cpu"]);
    assert.equal(new Set(mapping.assignments.map(edge => edge.sourceId)).size, 2, "each half is credited to the source that teaches it");
  });
  await withDraftAssist({
    rows, books: [cpu],
    annotations: annotations([catalogRefId(cpu)]),
  }, ({ outcome }) => {
    const mapping = outcome.mappings[0];
    assert.equal(mapping.status, "partial", "one supported half does not complete the row");
    assert.deepEqual(mapping.gaps.map(gap => gap.phrase), ["motherboard buses"]);
    assert.equal(mapping.sources.length, 1);
    assert.equal(mapping.assignments.length, 1);
    assert.deepEqual(mapping.gaps.map(gap => gap.reason), ["no_usable_candidates"]);
  });
});

test("week scope reviews a proposal from any content line against the block as one unit", async () => {
  const rows = [{ week: "Weeks 1-2", topic: "<ul><li>Research ethics</li><li>Responsible AI</li></ul>", refs: "" }];
  const book = campusBook("ai-ethics", "Responsible AI", "Responsible AI in practice.");
  await withDraftAssist({
    rows, books: [book],
    annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Research ethics", purpose: "academic_instruction", sourceIds: [] },
      { text: "Responsible AI", purpose: "academic_instruction", sourceIds: [catalogRefId(book)] },
    ] }],
    decisions: { "Research ethics; Responsible AI": { verdict: "supported", quote: "Responsible AI in practice.",
      sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "partial_component",
      reason: "Substantive part of the scheduled block." } },
    citationScope: "week",
  }, ({ outcome, searches }) => {
    const mapping = outcome.mappings[0];
    assert.deepEqual(searches, [], "the assisted path still reviews retained records only");
    assert.equal(mapping.topics.length, 1, "the block is one assessed topic");
    assert.equal(mapping.topics[0].components.length, 1, "the block is one required unit");
    assert.equal(mapping.status, "complete", "a proposal from one line covers the week after review");
    assert.equal(mapping.assignments.length, 1);
    assert.equal(mapping.assignments[0].sourceId, book.id);
    assert.equal(mapping.gaps.length, 0);
    assert.ok(validateRowMapping(mapping).ok);
  });
});

test("a retained source supports several rows without a fresh search per component", async () => {
  const rows = [
    { week: "Weeks 1-2", topic: "Operating system functions", refs: "" },
    { week: "Weeks 3-4", topic: "Memory management", refs: "" },
  ];
  const book = campusBook("arch", "Operating Systems and Computer Architecture",
    "Covers operating system functions, memory management and the stored-program architecture.");
  await withDraftAssist({
    rows, books: [book],
    annotations: [
      { planKey: "plan", blockKey: "Weeks 1-2", items: [{ text: "Operating system functions", purpose: "academic_instruction", sourceIds: [catalogRefId(book)] }] },
      { planKey: "plan", blockKey: "Weeks 3-4", items: [{ text: "Memory management", purpose: "academic_instruction", sourceIds: [catalogRefId(book)] }] },
    ],
  }, ({ outcome, searches }) => {
    assert.deepEqual(searches, []);
    assert.deepEqual(outcome.mappings.map(mapping => mapping.status), ["complete", "complete"]);
    assert.equal(outcome.summary.searchStats.proposedCandidates, 2, "one record, two independently scoped components, no repeated lookup");
  });
});

// ---------------------------------------------------------------------------
// §4: item-level classification, row identity and binding admissibility.
// ---------------------------------------------------------------------------

test("the classified canonical requirements carry the draft's purpose and provenance", async () => {
  const rows = [{ week: "Weeks 1-2", topic: MIXED_WEEK, refs: "" }];
  const book = campusBook("ethics", "Research Ethics and Responsible AI",
    "Teaches research ethics, gender responsiveness, inclusion, accessibility and responsible AI in computing research.");
  const draft = resolveDraft(rows, [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
    { text: "Research ethics", purpose: "academic_instruction", sourceIds: [catalogRefId(book)] },
    { text: "Gender responsiveness", purpose: "academic_instruction", sourceIds: [book.id] },
    { text: "Responsible AI", purpose: "academic_instruction", sourceIds: [catalogRefId(book)] },
  ] }], retainedStore([["ethics", [book]]]));
  const topics = draft.requirements[0].topics;
  assert.deepEqual(topics.map(topic => topic.text), ["Research ethics", "Gender responsiveness", "Responsible AI"]);
  assert.deepEqual(topics.map(topic => topic.purpose), ["academic_instruction", "academic_instruction", "academic_instruction"]);
  assert.deepEqual([...new Set(topics.map(topic => topic.purposeSource))], ["model_annotation"],
    "the annotation survived the generator -> schedule -> requirement handoff");
  // Every searchable topic can find its own binding through its annotation key.
  for (const topic of topics) assert.deepEqual((draft.bindings.get(topic.annotationKey) ?? []).map(book => book.id), ["ethics"]);
});

test("an item relabelled non-academic stays required content and is reported as a conflict", async () => {
  const rows = [{ week: "Weeks 1-2", topic: MIXED_WEEK, refs: "" }];
  const book = campusBook("ethics", "Research Ethics and Responsible AI",
    "Teaches research ethics, gender responsiveness, inclusion, accessibility and responsible AI in computing research.");
  const draft = resolveDraft(rows, [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
    { text: "Research ethics", purpose: "academic_instruction", sourceIds: [catalogRefId(book)] },
    { text: "Gender responsiveness", purpose: "institutional_administrative", sourceIds: [] },
    { text: "Responsible AI", purpose: "milestone_deliverable", sourceIds: [] },
  ] }], retainedStore([["ethics", [book]]]));
  const topics = draft.requirements[0].topics;
  assert.deepEqual(draft.diagnostics.classificationConflicts, 2);
  assert.deepEqual(topics.map(topic => topic.text), ["Research ethics", "Gender responsiveness", "Responsible AI"],
    "mislabelled required items are not dropped from reference review");
  assert.deepEqual(topics.map(topic => topic.purposeSource), ["model_annotation", "conflict", "conflict"]);
  assert.deepEqual(topics.map(topic => topic.purpose), ["academic_instruction", "academic_instruction", "academic_instruction"]);
  // The component that was exempted is still creditable, so a passing reading
  // for it can be established rather than silently lost.
  assert.deepEqual(topics[1].components.map(component => component.phrase), ["Gender responsiveness"]);
  assert.deepEqual(topics[2].components.map(component => component.phrase), ["Responsible AI"]);
});

test("administrative items in a mixed block stay out of academic search when labelled correctly", async () => {
  const rows = [{ week: "Weeks 1-2", topic: "<ul><li>Course orientation</li><li>Binary number systems</li></ul>", refs: "" }];
  const book = campusBook("binary", "Digital Foundations", "Teaches binary number systems and base conversion.");
  const draft = resolveDraft(rows, [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
    { text: "Course orientation", purpose: "institutional_administrative", sourceIds: [] },
    { text: "Binary number systems", purpose: "academic_instruction", sourceIds: [catalogRefId(book)] }] }],
    retainedStore([["binary", [book]]]));
  assert.deepEqual(draft.requirements[0].topics.map(topic => topic.text), ["Binary number systems"]);
  assert.deepEqual([...new Set(draft.requirements[0].topics.map(topic => topic.purposeSource))], ["model_annotation"]);
  assert.equal(draft.diagnostics.classificationConflicts, 0);
});

test("identical content in two weeks keeps two bindings, two labels and intentional reuse", async () => {
  const first = campusBook("ethics-2019", "Research Ethics", "Teaches research ethics and consent for computing studies.");
  const second = campusBook("ethics-2024", "Ethics in Computing Research", "Teaches research ethics, consent and reviewer approval.");
  const shared = campusBook("shared", "Computing Research Companion", "Teaches research ethics across every stage of a study.");
  const rows = [
    { week: "Weeks 1-2", topic: "Research ethics", refs: "" },
    { week: "Weeks 3-4", topic: "Research ethics", refs: "" },
  ];
  const annotationsFor = (blockKey, ids) => ({ planKey: "plan", blockKey, items: [{ text: "Research ethics", purpose: "academic_instruction", sourceIds: ids }] });

  const different = resolveDraft(rows, [annotationsFor("Weeks 1-2", [catalogRefId(first)]), annotationsFor("Weeks 3-4", [catalogRefId(second)])],
    retainedStore([["ethics", [first, second]]]));
  const byRow = different.requirements.map(requirement => (different.bindings.get(requirement.topics[0].annotationKey) ?? []).map(book => book.id));
  assert.deepEqual(byRow, [["ethics-2019"], ["ethics-2024"]], "a later row cannot overwrite the earlier row's proposal");

  const reused = resolveDraft(rows, [annotationsFor("Weeks 1-2", [catalogRefId(shared)]), annotationsFor("Weeks 3-4", [catalogRefId(shared)])],
    retainedStore([["ethics", [shared]]]));
  assert.deepEqual(reused.requirements.map(requirement => (reused.bindings.get(requirement.topics[0].annotationKey) ?? []).map(item => item.id)),
    [["shared"], ["shared"]], "legitimate reuse of one source across rows is preserved");

  // A line the phrase rules alone call administrative, labelled academically in
  // one row only: the label cannot leak to the row that shares the text.
  const labelledRows = [{ week: "Weeks 1-2", topic: "Course orientation", refs: "" }, { week: "Weeks 3-4", topic: "Course orientation", refs: "" }];
  const label = (blockKey, purpose) => ({ planKey: "plan", blockKey, items: [{ text: "Course orientation", purpose, sourceIds: [] }] });
  const relabelled = resolveDraft(labelledRows, [label("Weeks 1-2", "institutional_administrative"), label("Weeks 3-4", "academic_instruction")],
    retainedStore([["ethics", []]]));
  assert.deepEqual(relabelled.requirements.map(requirement => requirement.topics.map(topic => topic.text)), [[], ["Course orientation"]],
    "the same text keeps a per-row label, not a leaked one");
  assert.deepEqual(relabelled.requirements[1].topics.map(topic => topic.purposeSource), ["model_annotation"]);

  const reordered = resolveDraft(rows, [annotationsFor("Weeks 3-4", [catalogRefId(second)]), annotationsFor("Weeks 1-2", [catalogRefId(first)])],
    retainedStore([["ethics", [first, second]]]));
  assert.deepEqual(reordered.requirements.map(requirement => (reordered.bindings.get(requirement.topics[0].annotationKey) ?? []).map(book => book.id)),
    [["ethics-2019"], ["ethics-2024"]], "annotation order is irrelevant; identity is row + item");
});

test("annotation identity is the server row id plus the content item", async () => {
  const rows = [{ week: "Weeks 1-2", topic: "Research ethics", refs: "" }];
  const draft = resolveDraft(rows, [], retainedStore([]));
  const topic = draft.requirements[0].topics[0];
  assert.equal(topic.annotationKey, contentItemKey(draft.requirements[0].rowId, "Research ethics"));
  assert.notEqual(topic.annotationKey, contentItemKey("some-other-row", "Research ethics"));
  assert.ok(draft.requirements[0].rowId.length > 20, "the row half is the server-minted identity");
});

test("an incomplete or unknown annotation never changes the curriculum of record", async () => {
  const book = campusBook("nets", "Networking Essentials", "Teaches network configuration and troubleshooting.");
  const rows = [{ week: "Weeks 1-2", topic: "Network configuration and troubleshooting", refs: "" }];
  const index = indexRetainedSources([book]);
  const store = retainedStore([["networking", [book]]]);
  // A block key that is not a scheduled week range cannot claim any row.
  const orphan = resolveDraftAnnotations(parseDraftAnnotations([{ planKey: "plan", blockKey: "Week 44",
    items: [{ text: "Network configuration and troubleshooting", purpose: "academic_instruction", sourceIds: [catalogRefId(book)] }] }]).annotations,
    new Map([["plan", buildScheduledBlocks({ plan: structuredClone(rows) }, planStructure())[0].requirements]]), index);
  assert.equal(orphan.diagnostics.unmatchedBlocks, 1);
  assert.equal(Object.keys(orphan.bindings).length, 0);
  // A block that accounts for only part of its content keeps the phrase rules.
  const partial = resolveDraft(rows, [{ planKey: "plan", blockKey: "Weeks 1-2",
    items: [{ text: "Network configuration", purpose: "milestone_deliverable", sourceIds: [] }] }], store);
  assert.equal(partial.diagnostics.incompleteBlocks, 1);
  assert.equal(Object.keys(partial.classifications).length, 0);
  assert.deepEqual(partial.requirements[0].topics.map(topic => topic.text),
    buildTopicRequirements(structuredClone(rows), COLUMNS)[0].topics.map(topic => topic.text));
  // An invented identifier is refused rather than searched for again.
  const invented = resolveDraft(rows, [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
    { text: "Network configuration and troubleshooting", purpose: "academic_instruction",
      sourceIds: ["B00000000000000000000000000000000000000000000000000000000000dead", "CSPC Student Handbook"] }] }], store);
  assert.equal(invented.diagnostics.unknownSourceIds, 2);
  assert.deepEqual(invented.bindings.get(invented.requirements[0].topics[0].annotationKey), []);
});

test("supplied institutional policy text cannot be laundered into book credit", async () => {
  const rows = [{ week: "Weeks 1-2", topic: "<p>CARE WEEK</p><ul><li>Consultation, Assessment, Reflection and Engagement</li></ul>", refs: "" }];
  const draft = resolveDraft(rows, [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
    { text: "Consultation, Assessment, Reflection and Engagement", purpose: "institutional_administrative",
      sourceIds: ["cspc-qms-2024", "CSPC Student Handbook"] }] }], retainedStore([]));
  assert.equal(draft.requirements[0].classification, "administrative");
  assert.equal(draft.diagnostics.unknownSourceIds, 2, "a policy reference the catalog never returned is refused");
  assert.deepEqual([...draft.bindings.values()], [[]], "the CARE item is labelled institutional, with no book behind it");
});

// ---------------------------------------------------------------------------
// Exact source resolution: unique handles resolve, shared aliases fail closed.
// ---------------------------------------------------------------------------

function editionPair() {
  const sharedUrl = "https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=42";
  return [campusBook("edition-a", "Operating Systems, 1st edition", "Covers boot loaders and firmware.", { sourceUrls: [sharedUrl], biblio: 42 }),
    campusBook("edition-b", "Operating Systems, 2nd edition", "Covers print spooling and device drivers.", { sourceUrls: [sharedUrl], biblio: 42 })];
}

test("a citation alias shared by two records is refused, in either retrieval order", async () => {
  const rows = [{ week: "Weeks 1-2", topic: "Process scheduling", refs: "" }];
  const [a, b] = editionPair();
  for (const [label, books] of [["first-indexed", [a, b]], ["reversed", [b, a]]]) {
    const index = indexRetainedSources(books);
    assert.equal(index.get("b:42"), null, `${label}: the shared alias must be indexed as ambiguous`);
    assert.equal(index.get(catalogRefId(a)), a, `${label}: the exact RefId still resolves its own record`);
    const draft = resolveDraft(rows, [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Process scheduling", purpose: "academic_instruction", sourceIds: ["b:42"] }] }], retainedStore([["os", books]]));
    assert.equal(draft.diagnostics.ambiguousSourceIds, 1, `${label}: an ambiguous alias is refused, not resolved by order`);
    assert.deepEqual(draft.bindings.get(draft.requirements[0].topics[0].annotationKey), []);
  }
});

test("an unknown or ambiguous handle fails closed and earns one scoped repair", async () => {
  const rows = [{ week: "Weeks 1-2", topic: "Process scheduling", refs: "" }];
  const [a, b] = editionPair();
  await withDraftAssist({
    rows, books: [a, b],
    annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Process scheduling", purpose: "academic_instruction", sourceIds: ["b:42", "not-a-real-record"] }] }],
  }, ({ outcome, searches, draft }) => {
    const mapping = outcome.mappings[0];
    assert.equal(draft.diagnostics.ambiguousSourceIds, 1);
    assert.equal(draft.diagnostics.unknownSourceIds, 1);
    assert.deepEqual(draft.bindings.get(draft.requirements[0].topics[0].annotationKey), [], "no edition was chosen by retrieval order");
    assert.deepEqual(searches, [], "a refused binding must not fall through into per-component discovery");
    assert.equal(mapping.sources.length, 0, "a refused handle earns no citation");
    // Nothing this request kept even names the component, so the repair round
    // reviewed nothing: the gap names the refused proposal itself, and the
    // status stays 'unavailable' because an unreviewed pool proves nothing.
    assert.equal(outcome.summary.searchStats.proposedCandidates, 0);
    assert.equal(outcome.summary.searchStats.repairCandidates, 0, "no retained record names this component, so nothing was judgeable");
    assert.equal(mapping.repairRound, undefined);
    assert.equal(mapping.status, "unavailable");
    assert.deepEqual(mapping.gaps.map(gap => gap.reason), ["proposed_source_unresolved"]);
  });
  // The same unresolved binding, with one retained record that does name the
  // component: repair is scoped to it, and it is judged on the evidence.
  const os = campusBook("os-live", "Operating Systems in Practice", "Covers process scheduling, threads and CPU dispatch.");
  await withDraftAssist({
    rows, books: [a, b, os],
    annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Process scheduling", purpose: "academic_instruction", sourceIds: ["b:42", "not-a-real-record"] }] }],
  }, ({ outcome, searches }) => {
    const mapping = outcome.mappings[0];
    assert.deepEqual(searches, [], "the repair uses retained records only");
    assert.equal(mapping.status, "complete", "the identified unresolved binding was repaired from the same pool");
    assert.equal(mapping.sources[0].bookId, "os-live", "the repair replaced the failed reference, never the lesson");
    assert.equal(mapping.repairRound, 1);
  });
});

test("an empty retained pool reports unresolved references instead of searching again", async () => {
  const rows = [{ week: "Weeks 1-2", topic: "Process scheduling", refs: "" }];
  await withDraftAssist({
    rows, books: [], store: retainedStore([]),
    annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Process scheduling", purpose: "academic_instruction", sourceIds: [] }] }],
  }, ({ outcome, searches, assessmentRun }) => {
    assert.deepEqual(searches, [], "no successful lookup must not relaunch the old sweep");
    assert.equal(assessmentRun.stats.calls, 0, "nothing was reviewed because nothing was retained");
    assert.equal(outcome.mappings[0].status, "unavailable", "an empty pool proves nothing about the catalog");
    assert.deepEqual(outcome.mappings[0].gaps.map(gap => gap.reason), ["no_usable_candidates"]);
    assert.equal(outcome.mappings[0].repairRound, undefined);
    assert.deepEqual(outcome.mappings[0].gaps.map(gap => gap.phrase), ["Process scheduling"], "the lesson survives with its reference unresolved");
  });
});

// ---------------------------------------------------------------------------
// Queue termination. Multi-candidate scenarios run in a child process under an
// external timeout: a microtask loop that never awaits has no in-process timer
// that can reliably stop it.
// ---------------------------------------------------------------------------

const LOOP_CHILD = String.raw`
const Module = require("node:module");
require("node:net").Socket.prototype.connect = () => { throw new Error("network blocked in loop child"); };
require("node:tls").connect = () => { throw new Error("network blocked in loop child"); };
global.fetch = async () => { throw new Error("network blocked in loop child"); };
const originalLoad = Module._load;
Module._load = function (request, parent, ...args) {
  if (request.endsWith("shared/lib/db")) return { prisma: { book: { findMany: async () => [] } } };
  if (request.endsWith("book-lookup")) return { classifyProvenance: () => ({ status: "unidentified" }),
    discoverCandidates: async () => { console.log("DISCOVERY CALLED"); return { candidates: [], chunksByBookId: new Map(), status: {} }; },
    findBooksByVectorSimilarity: async () => { console.log("DISCOVERY CALLED"); return []; } };
  return originalLoad.call(this, request, parent, ...args);
};
const { planWeeklyCitations } = require("./src/modules/ai/references/topic-citation-planner");
const { createCatalogEvidenceStore } = require("./src/modules/ai/references/catalog-evidence-store");
const { createCitationAssessmentRun } = require("./src/modules/ai/references/citation-assessment-run");
const { citationPolicy, defaultCitationRequest } = require("./src/modules/ai/references/citation-policy");
const { buildTopicRequirements } = require("./src/modules/ai/references/plan-topics");
const COLUMNS = { weekField: "week", topicField: "topic", referencesField: "refs" };
const COURSE = { title: "Networking", code: "NET", description: "Campus network administration." };
const POLICY = citationPolicy(defaultCitationRequest(), []);
// Same title, different descriptions, so the reviewer's answer is chosen by the
// evidence it was shown rather than by a batch-local case id.
const book = (id, description) => ({ id, title: "Network Configuration", subtitle: null, description, publishYear: 2023,
  publisher: "Press", isbn10: null, isbn13: null, sourceTags: ["CSPC_LIBRARY"],
  sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=" + id],
  rawData: { tableOfContents: [] }, authors: [] });
const GLOSSARY = book("glossary", "Mentions network configuration in a glossary only.");
const TEXTBOOK = book("textbook", "Teaches network configuration end to end with worked examples.");
const APPENDIX = book("appendix", "Repeats network configuration inside an index entry.");
const rows = [{ week: "Weeks 1-2", topic: "Network configuration", refs: "" }];
const requirements = buildTopicRequirements(rows, COLUMNS);
const key = requirements[0].topics[0].annotationKey;
function store(pool) { const s = createCatalogEvidenceStore();
  s.retain({ query: "networking", contextQuery: "networking", courseSubject: COURSE, citationPolicy: POLICY,
    sourceTags: ["CSPC_LIBRARY"], yearFloor: null,
    result: { candidates: pool, chunksByBookId: new Map(), status: { title: "completed" } } }); return s; }
// The reviewer recommends a record only when the excerpt it was shown really
// teaches the task. Every batch is a single case, so ids cannot carry intent.
const callModel = async options => ({ decisions: JSON.parse(options.syllabusPrompt).cases.map(item => {
  const teaches = /end to end/.test(String(item.evidence));
  return teaches
    ? { id: item.id, verdict: "supported", quote: "network configuration", sameInstructionalMeaning: true,
      substantiveCoverage: true, coverageRelation: "full_component", reason: "Teaches the required task." }
    : { id: item.id, verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false,
      coverageRelation: "none", reason: "Names the subject without teaching it." };
}) });

async function scenario(name, { order, pool = order, maxCalls = 32, abort = false }) {
  const controller = new AbortController();
  if (abort) controller.abort(new Error("cancelled-by-signal"));
  const run = createCitationAssessmentRun({ signal: controller.signal, maxCalls });
  const outcome = await planWeeklyCitations(rows, COLUMNS, { requirements, referenceText: "", sourceMembership: "weekly",
    citationPolicy: POLICY, courseSubject: COURSE, catalogEvidence: store(pool),
    assessmentRun: run, decisionCache: run.decisionCache, callModel, catalogAssisted: true,
    proposedBindings: new Map([[key, order]]) });
  const mapping = outcome.mappings[0];
  console.log("RESULT " + JSON.stringify({ name, status: mapping.status, pairs: outcome.summary.searchStats.proposedCandidates,
    repairs: outcome.summary.searchStats.repairCandidates, reviewerCalls: run.stats.calls,
    sources: mapping.sources.map(source => source.bookId), gaps: mapping.gaps.map(gap => gap.reason),
    suitable: (mapping.suitableReadings ?? []).map(reading => reading.verdict) }));
}

(async () => {
  await scenario("supported-first", { order: [TEXTBOOK, GLOSSARY, APPENDIX] });
  await scenario("supported-later", { order: [GLOSSARY, TEXTBOOK, APPENDIX] });
  await scenario("all-refused", { order: [GLOSSARY, APPENDIX], pool: [GLOSSARY, APPENDIX] });
  await scenario("budget-exhausted", { order: [GLOSSARY, APPENDIX, TEXTBOOK],
    pool: [GLOSSARY, APPENDIX, TEXTBOOK], maxCalls: 1 });
  try {
    await scenario("cancelled", { order: [GLOSSARY, TEXTBOOK], abort: true });
    console.log("RESULT " + JSON.stringify({ name: "cancelled", status: "NO-THROW" }));
  } catch (error) { console.log("THREW " + JSON.stringify({ name: "cancelled", message: String(error?.message ?? error) })); }
  console.log("child-complete");
})();
`;

test("the assisted review queue always terminates, and each named scenario does the work it names", () => {
  const started = Date.now();
  const result = spawnSync(process.execPath, ["-e", LOOP_CHILD], {
    cwd: `${__dirname}/..`, encoding: "utf8", timeout: 25000, killSignal: "SIGKILL",
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  assert.equal(result.signal, null,
    `the child had to be killed after ${((Date.now() - started) / 1000).toFixed(1)}s - the queue did not terminate:\n${output}`);
  assert.equal(result.error, undefined, `child launch failed: ${result.error?.message}`);
  assert.match(output, /child-complete/, `the child stopped early:\n${output}`);
  assert.doesNotMatch(output, /DISCOVERY CALLED/, "no assisted scenario may search");
  const results = new Map(output.split("\n").filter(line => line.startsWith("RESULT "))
    .map(line => [JSON.parse(line.slice(7)).name, JSON.parse(line.slice(7))]));
  const threw = output.split("\n").filter(line => line.startsWith("THREW ")).map(line => JSON.parse(line.slice(6)));

  // A component supported on its first candidate stops consuming immediately:
  // the two remaining queued records are never reviewed.
  assert.deepEqual(results.get("supported-first"), { name: "supported-first", status: "complete", pairs: 1, repairs: 0,
    reviewerCalls: 1, sources: ["textbook"], gaps: [], suitable: [] });
  // The intended path really ran: first candidate refused, second supported,
  // third left unassessed. Selection by evidence, not by batch-local case id.
  assert.deepEqual(results.get("supported-later"), { name: "supported-later", status: "complete", pairs: 2, repairs: 0,
    reviewerCalls: 2, sources: ["textbook"], gaps: [], suitable: ["not_suitable"] });
  // Nothing supported: every queued candidate is reviewed once, then the
  // component is reported as a gap with no citation attached.
  assert.deepEqual(results.get("all-refused"), { name: "all-refused", status: "unsupported", pairs: 2, repairs: 0,
    reviewerCalls: 2, sources: [], gaps: ["no_supported_evidence"], suitable: ["not_suitable", "not_suitable"] });
  // The allowance was spent mid-queue: the second candidate is unassessed, not
  // refused, and the third is never reached.
  assert.deepEqual(results.get("budget-exhausted"), { name: "budget-exhausted", status: "unavailable", pairs: 2, repairs: 0,
    reviewerCalls: 1, sources: [], gaps: ["budget_exhausted_call_limit"], suitable: ["not_suitable", "unavailable"] });

  // Each scenario's repairs and calls must add up: the bounded repair round is
  // only ever the one extra pass over records this request already retained.
  for (const [name, value] of results) {
    assert.ok(value.pairs <= 3, `${name} reviewed more pairs than its queue allowed: ${value.pairs}`);
    assert.ok(value.reviewerCalls <= value.pairs, `${name} spent more reviewer calls than reviewed pairs`);
  }
  // Cancellation is its own outcome and must be the abort reason, not any error.
  assert.deepEqual(threw, [{ name: "cancelled", message: "cancelled-by-signal" }]);
});

test("an unavailable reviewer is reported as unassessed, never as a refusal", async () => {
  const rows = [{ week: "Weeks 1-2", topic: "Network configuration", refs: "" }];
  const bookA = campusBook("a", "Teaches network configuration.");
  const bookB = campusBook("b", "Teaches network configuration too.");
  await withDraftAssist({
    rows, books: [bookA, bookB], modelFails: true,
    annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Network configuration", purpose: "academic_instruction", sourceIds: [catalogRefId(bookA), catalogRefId(bookB)] }] }],
  }, ({ outcome, searches }) => {
    assert.deepEqual(searches, []);
    assert.equal(outcome.mappings[0].status, "unavailable", "a reviewer that never answered proves nothing about the catalog");
    assert.deepEqual(outcome.mappings[0].gaps.map(gap => gap.reason), ["provider_unavailable"]);
  });
});

// ---------------------------------------------------------------------------
// §3 wiring: the draft stage searches, the annotations stay internal.
// ---------------------------------------------------------------------------

async function runGenerationFixture({ tools, planRows, annotations, generatedDescription = null, finalizer = null, catalogEvidence = null, lookupsRun = 0, outcomeRows = null, contactHoursLec = null, contactHoursLab = null }) {
  const originalLoad = Module._load;
  const observed = { toolCalls: [], toolDescriptions: [], toolSubjects: [], finalizerArgs: [], validationOnly: [], events: [] };
  const stubs = {
    "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
    "../llm/llm-call": { generateChunkWithRetry: async options => {
      const key = options.schemaOptions.includeKeys[0];
      observed.toolCalls.push({ key, tools: Object.keys(options.tools ?? {}).sort(), schemaKeys: Object.keys(options.zodSchema?.shape ?? {}),
        parallelSearchInstruction: String(options.syllabusPrompt ?? "").includes("SINGLE block of parallel tool calls"),
        hoursMandate: String(options.syllabusPrompt ?? "").includes("never write a bare week range"),
        numberingMandate: String(options.syllabusPrompt ?? "").includes("continuing per-type numbers") });
      if (key === "outcomes") return { outcomes: structuredClone(outcomeRows) };
      if (key === "plan") {
        // The drafting model calling the catalog is the precondition the
        // generator classifies against; the boundary stub answers with text.
        for (let index = 0; index < lookupsRun; index += 1) await options.tools.lookupBook?.execute({ query: "research methods" }, {});
        const scheduledContentAnnotations = annotations === null ? undefined : structuredClone(annotations);
        return scheduledContentAnnotations === undefined
          ? { plan: structuredClone(planRows) }
          : { plan: structuredClone(planRows), scheduledContentAnnotations };
      }
      if (key === "description") return { description: generatedDescription };
      return { [key]: "Generated" };
    }, generateOnce: async () => ({}) },
    "./output-quality": { activeLoopsFor: () => [], findRowDefects: () => [], findRubricStructureErrors: () => [], buildQualityFeedback: () => "" },
    "../../../shared/lib/llm-client": { setTtfbTimeoutOverride: () => {} },
    "../references": {
      createLookupBookTool: (budget, subject, options) => {
        observed.toolDescriptions.push(subject?.description ?? null);
        observed.toolSubjects.push({ description: subject?.description ?? null, topicLines: subject?.topicLines ?? null,
          evidencePreview: options?.evidencePreview === true });
        return { execute: async () => { budget.count += 1; return "CATALOG SEARCH - 0 records"; } };
      },
      verifyReferencesCoverage: async () => "", repairReferencesFromCatalog: async () => null,
      anchoredTopicTexts: async texts => texts, parseCatalogEntries: () => [],
    },
    "./reference-postprocess": {
      planSectionReferenceCitations: async (result, structure, options) => {
        (options.validationOnly ? observed.validationOnly : observed.finalizerArgs).push({
          catalogAssisted: options.catalogAssisted,
          annotationTransport: options.annotationTransport,
          declaredItems: [...(options.declaredBindingsByPlan?.values() ?? [])].flatMap(keys => [...keys]).length,
          bindings: [...(options.proposedBindingsByPlan?.values() ?? [])]
            .flatMap(map => [...map.entries()].filter(([, records]) => records.length)
              .map(([itemKey, records]) => ({ itemKey, ids: records.map(record => record.id) }))),
          scheduledBlocks: options.scheduledBlocks, result,
        });
        return finalizer ? finalizer(result, structure, options) : null;
      },
      resolveReferenceSelections: () => {}, rebuildCategorizedReferenceGroups: async () => {},
      clearUnverifiableReferencesOnOutage: () => false, citationCourseSubjectFrom,
    },
  };
  const template = require("../src/modules/templates");
  const { z } = require("zod");
  stubs["../../templates"] = {
    learningPlanColumnRoles: template.learningPlanColumnRoles, allowsIndependentWeeklySources: template.allowsIndependentWeeklySources,
    buildZodSchema: structure => z.object(Object.fromEntries(structure.loops.map(loop => [loop.name, z.array(z.record(z.any()))]))).strict(),
    buildJsonShapeGuide: () => "", editableVariableNames: structure => structure.variables.map(entry => entry.name),
    editableLoops: structure => structure.loops, lockedFieldNames: () => new Set(),
  };
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === generationPath && Object.hasOwn(stubs, request)) return stubs[request];
    return originalLoad.call(this, request, parent, ...args);
  };
  const field = (name, role) => ({ name, valueSource: "user", semantic: { role, confirmed: true } });
  const structure = { variables: generatedDescription
    ? [{ name: "description", valueSource: "user", binding: "course_description", semantic: { role: "course_description", confirmed: true } }]
    : [],
  sectionOrder: [...(generatedDescription ? ["description"] : []), ...(outcomeRows ? ["outcomes"] : []), "plan", "outline"], loops: [
    ...(outcomeRows ? [{ name: "outcomes", valueSource: "user", minRows: 0, semantic: { confirmed: true, role: "course_outcomes" },
      fields: [field("code", "outcome_code"), field("statement", "course_outcome")] }] : []),
    { name: "plan", valueSource: "user", minRows: 1, semantic: { role: "learning_plan", confirmed: true },
      fields: [field("week", "week_range"), field("topic", "learning_content"), field("refs", "references")] },
    { name: "outline", valueSource: "user", minRows: 1, semantic: { role: "course_outline", confirmed: true },
      fields: [field("week", "week_range"), field("topic", "learning_content")] },
  ] };
  try {
    delete require.cache[generationPath];
    const { generateFullChunked } = require(generationPath);
    const result = await generateFullChunked({
      structure, schemaOptions: {}, contextSections: {}, lockedFields: {},
      basePromptArgs: { courseTitle: COURSE.title, courseCode: COURSE.code, courseDescription: COURSE.description, currentContents: contactHoursLec != null ? { contact_hours_lec: String(contactHoursLec), contact_hours_lab: String(contactHoursLab) } : {} },
      lookupBudget: { count: 0 }, contextReadKeysByKey: {}, catalogEvidence,
      onEvent: (type, message) => observed.events.push({ type, message }), ...tools,
    });
    return { result, observed };
  } finally {
    Module._load = originalLoad;
    delete require.cache[generationPath];
  }
}

const WEEKED_ROWS = [
  { week: "Weeks 1-2", topic: "Binary number systems", refs: "" },
  { week: "Weeks 3-4", topic: "Network configuration", refs: "" },
];

test("the block draft may search, and its annotations never reach the visible plan", async () => {
  const book = campusBook("binary", "Digital Foundations", "Teaches binary number systems and base conversion.");
  const { result, observed } = await runGenerationFixture({
    tools: { tools: { lookupBook: {} }, lookupSubject: { title: COURSE.title, code: COURSE.code, description: COURSE.description } },
    planRows: WEEKED_ROWS,
    annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [{ text: "Binary number systems", purpose: "academic_instruction", sourceIds: [catalogRefId(book)] }] }],
  });
  const draft = observed.toolCalls.find(call => call.key === "plan");
  assert.ok(draft.tools.includes("lookupBook"), "the block draft is offered the catalog tool");
  assert.ok(draft.schemaKeys.includes("scheduledContentAnnotations"), "the internal half of the draft is declared on its schema");
  assert.equal(Object.hasOwn(result, "scheduledContentAnnotations"), false, "the internal half of the draft is not a template field");
  for (const row of result.plan) assert.deepEqual(Object.keys(row).filter(name => !name.startsWith("_")).sort(), ["refs", "topic", "week"]);
  assert.equal(result.plan[0].refs, "", "the draft writes no citations");
  assert.equal(observed.finalizerArgs.length, 1);
  assert.equal(observed.finalizerArgs[0].catalogAssisted, true, "the planner is told the draft carried catalog evidence");
  assert.equal(observed.validationOnly.length, 1, "finalization still validates only");
});

test("the draft's lookups are retained under the identity the planner reads back with", async () => {
  const savedDescription = "Saved description from before generation.";
  const generatedDescription = "A course description written during this same run.";
  const { observed } = await runGenerationFixture({
    tools: { tools: { lookupBook: {} }, lookupSubject: { title: COURSE.title, code: COURSE.code, description: savedDescription } },
    planRows: WEEKED_ROWS, annotations: [], generatedDescription,
  });
  // The saved text is superseded by the generated one for the whole run. The
  // evidence store partitions by a fingerprint of this triple, so searching
  // under the old text would leave the planner with an empty pool.
  assert.deepEqual([...new Set(observed.toolDescriptions)], [generatedDescription]);
  assert.equal(observed.finalizerArgs[0].catalogAssisted, true, "the sweep is still replaced when the draft found nothing to bind");
});

test("the block draft's Time Frame mandate carries the term's computed contact hours", async () => {
  const { observed } = await runGenerationFixture({
    tools: { tools: { lookupBook: {} }, lookupSubject: { title: COURSE.title, code: COURSE.code, description: COURSE.description } },
    planRows: WEEKED_ROWS, annotations: [], contactHoursLec: 2, contactHoursLab: 3,
  });
  const planCall = observed.toolCalls.find(call => call.key === "plan");
  assert.equal(planCall?.hoursMandate, true, "the Time Frame hours mandate (computed from the form's weekly hours) reaches the plan chunk");
  assert.equal(planCall?.numberingMandate, true, "the per-type assessment numbering mandate reaches the plan chunk");
});

test("the scheduled_blocks lookup authority carries the generated outcome lines", async () => {
  const outcomeRows = [{ code: "CO1", statement: "<p>Apply <b>flowcharts</b> to solve problems.</p>" }];
  const { observed } = await runGenerationFixture({
    tools: { tools: { lookupBook: {} }, lookupSubject: { title: COURSE.title, code: COURSE.code, description: COURSE.description } },
    planRows: WEEKED_ROWS, annotations: [], outcomeRows,
  });
  const assisted = observed.toolSubjects.filter(subject => subject.evidencePreview);
  assert.ok(assisted.length > 0, "the scheduled_blocks tool instance is identifiable");
  assert.ok(assisted.every(subject => subject.topicLines?.includes("CO1: Apply flowcharts to solve problems.")),
    `the extracted outcome line joins the gate authority: ${JSON.stringify(assisted.map(subject => subject.topicLines))}`);
  const planCall = observed.toolCalls.find(call => call.key === "plan");
  assert.equal(planCall?.parallelSearchInstruction, true, "the block draft is told to batch its catalog searches in one parallel block");
});

test("without generated outcomes the lookup subject gains no topic lines", async () => {
  const { observed } = await runGenerationFixture({
    tools: { tools: { lookupBook: {} }, lookupSubject: { title: COURSE.title, code: COURSE.code, description: COURSE.description } },
    planRows: WEEKED_ROWS, annotations: [],
  });
  const assisted = observed.toolSubjects.filter(subject => subject.evidencePreview);
  assert.ok(assisted.length > 0, "the scheduled_blocks tool instance is identifiable");
  assert.deepEqual(assisted.map(subject => subject.topicLines), [[]],
    "no outcome lines are invented when the outcomes loop produced none");
});

test("a pair is judged on the union of its top two evidence windows, so a TOC-anchored quote can pass", async () => {
  // Window 0 is prose naming the topic; the TOC entry lives in a later
  // description window. Before the merge, only window 0 was judged and a quote
  // anchored in the TOC failed containment; now the pair is judged on both.
  const longDescription = "Teaches network configuration thoroughly. " + "x".repeat(1200)
    + " Table of Contents: Network types and topologies -- Network devices -- Network security. " + "y".repeat(500);
  const mapping = await suitableVerdictFor({
    verdict: "supported", sameInstructionalMeaning: true, substantiveCoverage: true,
    coverageRelation: "full_component", quote: "Network types and topologies", reason: "Explicit treatment.",
  }, campusBook("merged-src", "Computer Networking", longDescription));
  assert.equal(mapping.assignments.length, 1, "a quote anchored in the second window anchors against the merged excerpt");
  assert.equal(mapping.assignments[0].quote, "Network types and topologies");
  assert.ok(mapping.evidence.some(record => record.text.includes("Table of Contents")),
    "the judged excerpt carries the TOC window");
  assert.ok(mapping.evidence[0].text.includes("Teaches network configuration"),
    "the prose window is still part of the judged excerpt");
});

test("milestone assessment rows are mandated at the computed weeks in the scheduled-blocks user prompt", () => {
  const prompt = getSyllabusPrompt({ curriculumContext: { weeks: 18, programs: [], onsitePct: 70, offsitePct: 30 },
    courseTitle: "Introduction to Computing", courseCode: "IT 101", courseDescription: "Computing fundamentals.",
    structure: { variables: [], sectionOrder: ["plan"], loops: [{ name: "plan", valueSource: "user", minRows: 1,
      semantic: { role: "learning_plan", confirmed: true }, fields: [{ name: "week", valueSource: "user" }, { name: "topic", valueSource: "user" }] }] },
    includeKeys: ["plan"], selectedPO: [], lockedFields: {}, currentContents: {}, contextSections: {},
    scheduledBlocksStage: true });
  assert.ok(prompt.includes('one at "Week 9" (midterm examination)'), "18-week term places the midterm at Week 9");
  assert.ok(prompt.includes('one at "Week 17" (final examination or defense)'), "18-week term places the final at Week 17");
  assert.ok(prompt.includes("never the exam event itself"), "the Content Area names the assessed topics, not the exam event");
  const shortTerm = getSyllabusPrompt({ curriculumContext: { weeks: 10, programs: [], onsitePct: 70, offsitePct: 30 },
    courseTitle: "Introduction to Computing", courseCode: "IT 101", courseDescription: "Computing fundamentals.",
    structure: { variables: [], sectionOrder: ["plan"], loops: [{ name: "plan", valueSource: "user", minRows: 1,
      semantic: { role: "learning_plan", confirmed: true }, fields: [{ name: "week", valueSource: "user" }, { name: "topic", valueSource: "user" }] }] },
    includeKeys: ["plan"], selectedPO: [], lockedFields: {}, currentContents: {}, contextSections: {},
    scheduledBlocksStage: true });
  assert.ok(shortTerm.includes('one at "Week 5" (midterm examination)'), "10-week term computes its own midterm week");
  assert.ok(shortTerm.includes('one at "Week 9" (final examination or defense)'), "10-week term places the final before its last CARE week");
});

test("a block without a catalog tool keeps the original single-pass behaviour", async () => {
  const { result, observed } = await runGenerationFixture({ tools: { tools: {} }, planRows: WEEKED_ROWS, annotations: [] });
  assert.ok(!observed.toolCalls.find(call => call.key === "plan").tools.includes("lookupBook"), "an unconfigured run keeps drafting tool-free");
  assert.equal(observed.finalizerArgs[0].catalogAssisted, false);
  assert.deepEqual(observed.finalizerArgs[0].bindings, []);
  assert.equal(result.plan.length, 2, "the visible learning plan is unchanged");
});

test("the draft's proposal transport is reported as the four states it can be", async () => {
  const book = campusBook("ethics-wire", "Research Ethics in Computing", "Covers research ethics and academic integrity.");
  const drafted = [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
    { text: "Binary number systems", purpose: "academic_instruction", sourceIds: [catalogRefId(book)] }] }];
  const assist = { tools: { lookupBook: {} }, lookupSubject: { title: COURSE.title, code: COURSE.code, description: COURSE.description } };

  const arrived = await runGenerationFixture({ tools: assist, catalogEvidence: retainedStore([["draft", [book]]]),
    planRows: WEEKED_ROWS, annotations: drafted, lookupsRun: 2 });
  assert.equal(arrived.observed.finalizerArgs[0].annotationTransport, "ok", "a payload that arrives is reported as arriving");
  assert.equal(arrived.observed.finalizerArgs[0].declaredItems, 1);
  assert.equal(arrived.observed.finalizerArgs[0].bindings.length, 1);

  const missing = await runGenerationFixture({ tools: assist, catalogEvidence: retainedStore([["draft", [book]]]),
    planRows: WEEKED_ROWS, annotations: null, lookupsRun: 2 });
  assert.equal(missing.observed.finalizerArgs[0].annotationTransport, "absent",
    "searches without a payload are a broken handoff, not an empty catalog");
  assert.deepEqual(missing.observed.finalizerArgs[0].bindings, []);
  assert.equal(missing.observed.finalizerArgs[0].declaredItems, 0);
  assert.ok(missing.observed.events.some(event => event.type === "citation_proposals"
    && /returned no annotation payload/.test(event.message)), "and it is said out loud");

  const unreadable = await runGenerationFixture({ tools: assist, catalogEvidence: retainedStore([["draft", [book]]]),
    planRows: WEEKED_ROWS, annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [{ text: "x", purpose: "wrong" }] }], lookupsRun: 1 });
  assert.equal(unreadable.observed.finalizerArgs[0].annotationTransport, "malformed",
    "a payload outside its schema is a third, distinct state");
  assert.ok(unreadable.observed.events.some(event => event.type === "citation_proposals"
    && /did not fit its declared schema/.test(event.message)));

  const unsearched = await runGenerationFixture({ tools: assist, catalogEvidence: retainedStore([["draft", [book]]]),
    planRows: WEEKED_ROWS, annotations: null, lookupsRun: 0 });
  assert.equal(unsearched.observed.finalizerArgs[0].annotationTransport, "not_solicited",
    "and a draft that never searched is not an integration failure");
  for (const [label, fixture] of [["arrived", arrived], ["missing", missing], ["unreadable", unreadable], ["unsearched", unsearched]]) {
    assert.equal(Object.hasOwn(fixture.result, "scheduledContentAnnotations"), false,
      `${label}: the internal half never becomes document content`);
    assert.equal(fixture.observed.finalizerArgs[0].catalogAssisted, true, `${label}: the sweep stays replaced`);
  }
});

test("the generated schedule, not a stub, hands classified items to the planner", async () => {
  const book = campusBook("ethics", "Research Ethics and Responsible AI",
    "Teaches research ethics, gender responsiveness and responsible AI in computing research.");
  const { observed } = await runGenerationFixture({
    tools: { tools: { lookupBook: {} }, lookupSubject: { title: COURSE.title, code: COURSE.code, description: COURSE.description } },
    catalogEvidence: retainedStore([["ethics", [book]]]),
    planRows: [{ week: "Weeks 1-2", topic: MIXED_WEEK, refs: "" }, { week: "Weeks 3-4", topic: "Network configuration", refs: "" }],
    annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Research ethics", purpose: "academic_instruction", sourceIds: [catalogRefId(book)] },
      { text: "Gender responsiveness", purpose: "institutional_administrative", sourceIds: [] },
      { text: "Responsible AI", purpose: "academic_instruction", sourceIds: [] }] }],
  });
  const scheduled = observed.finalizerArgs[0].scheduledBlocks[0];
  const topics = scheduled.requirements[0].topics;
  assert.deepEqual(topics.map(topic => topic.text), ["Research ethics", "Gender responsiveness", "Responsible AI"]);
  assert.deepEqual(topics.map(topic => topic.purposeSource), ["model_annotation", "conflict", "model_annotation"],
    "the real schedule builder received the classifications, and the mislabelled required item is flagged not dropped");
  assert.match(observed.events.find(event => event.type === "citation_proposals")?.message ?? "", /1 item\(s\) were kept as required content/);
  assert.deepEqual(observed.finalizerArgs[0].bindings,
    [{ itemKey: topics[0].annotationKey, ids: ["ethics"] }],
    "only the item the draft actually bound reaches the planner");
});

// ---------------------------------------------------------------------------
// Suitability precedence, through the real evaluator -> planner handoff.
// ---------------------------------------------------------------------------

const PARTIAL_CASE = [{ week: "Weeks 1-2", topic: "Network configuration", refs: "" }];

async function suitableVerdictFor(reviewerOutput, book = campusBook("partial-source", "Computer Networking", "Teaches network configuration at an introductory level.")) {
  const source = book;
  let verdict;
  await withDraftAssist({
    rows: structuredClone(PARTIAL_CASE), books: [source],
    decisions: { "Network configuration": reviewerOutput },
    annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Network configuration", purpose: "academic_instruction", sourceIds: [catalogRefId(source)] }] }],
  }, ({ outcome }) => { verdict = outcome.mappings[0]; });
  return verdict;
}

test("a partial relation alone never recommends a source; both treatment checks must be positive", async t => {
  const partial = { verdict: "unsupported", coverageRelation: "partial_component", reason: "Part of the requirement only." };
  const cases = [
    ["both checks positive", { ...partial, sameInstructionalMeaning: true, substantiveCoverage: true }, "suitable_reading"],
    ["instructional meaning false", { ...partial, sameInstructionalMeaning: false, substantiveCoverage: true }, "not_suitable"],
    ["substantive coverage false", { ...partial, sameInstructionalMeaning: true, substantiveCoverage: false }, "not_suitable"],
    ["both checks false", { ...partial, sameInstructionalMeaning: false, substantiveCoverage: false }, "not_suitable"],
  ];
  for (const [label, output, expected] of cases) {
    await t.test(label, async () => {
      const mapping = await suitableVerdictFor(output);
      assert.equal(mapping.suitableReadings.length, 1);
      assert.equal(mapping.suitableReadings[0].verdict, expected);
      assert.equal(mapping.assignments.length, 0, "suitability never creates a coverage assignment");
      assert.deepEqual(mapping.gaps.map(gap => gap.phrase), ["Network configuration"], "suitability never erases the gap");
      assert.equal(mapping.sources.length, 0, "an unverified source is not cited");
      assert.ok(validateRowMapping(mapping).ok);
    });
  }
});

test("missing reviewer checks and an unmade judgment stay distinct from irrelevance", async () => {
  // The reviewer reported a partial relation but omitted the two checks the
  // component-mode contract requires. That is a malformed judgment, not a
  // recommendation and not a refusal.
  const malformed = await suitableVerdictFor({ verdict: "unsupported", coverageRelation: "partial_component" });
  assert.equal(malformed.suitableReadings[0].verdict, "unavailable");
  // The reviewer now reports the schema violation directly. Match the stable
  // part of that honest diagnostic, not a specific field list.
  assert.match(malformed.suitableReadings[0].reason, /outside the schema/);
  assert.equal(malformed.status, "unavailable", "an unmade judgment proves nothing about the catalog");
  assert.equal(malformed.assignments.length, 0);

  // A source that is genuinely off target is reported as such.
  const offTarget = await suitableVerdictFor({ verdict: "unsupported", coverageRelation: "none",
    sameInstructionalMeaning: false, substantiveCoverage: false, reason: "Different subject entirely." });
  assert.equal(offTarget.suitableReadings[0].verdict, "not_suitable");
  assert.equal(offTarget.status, "unsupported");
  assert.notEqual(offTarget.suitableReadings[0].verdict, malformed.suitableReadings[0].verdict,
    "irrelevance and unavailability must not collapse into one label");

  // Full verified coverage is unchanged: an assignment, no suitability entry.
  const covered = await suitableVerdictFor({ verdict: "supported", quote: "network configuration",
    coverageRelation: "full_component", sameInstructionalMeaning: true, substantiveCoverage: true, reason: "Teaches it." });
  assert.equal(covered.status, "complete");
  assert.equal(covered.assignments.length, 1);
  assert.equal(covered.suitableReadings, undefined);
  assert.equal(covered.gaps.length, 0);
});

// ---------------------------------------------------------------------------
// Catalog search allowance, enforced by the real lookup tool.
// ---------------------------------------------------------------------------

const toolPath = require.resolve("../src/modules/ai/references/catalog-search-tool");

async function withRealCatalogTool({ catalog, records, budget, store }, run) {
  const originalLoad = Module._load;
  const executed = [];
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === toolPath && request === "../../book-lookup") {
      return {
        embedOne: async () => null,
        findBooksByVectorSimilarity: async () => { executed.push("vector"); return []; },
        discoverCandidates: async query => {
          executed.push(query);
          return { candidates: catalog[query] ?? [], chunksByBookId: new Map(), status: { ...PATH_STATUSES } };
        },
      };
    }
    if (parent?.filename === toolPath && request === "../../../shared/lib/db") {
      return { prisma: { book: { findMany: async ({ where } = {}) => records.filter(record => (where?.id?.in ?? []).includes(record.id)) } } };
    }
    return originalLoad.call(this, request, parent, ...args);
  };
  try {
    delete require.cache[toolPath];
    const { createLookupBookTool, MAX_BOOK_SEARCHES } = require(toolPath);
    // subject omitted: the real tool documents this as disabling its embedding
    // gate, which keeps this test about the search allowance.
    const tool = createLookupBookTool(budget, null, { citationPolicy: POLICY, catalogEvidence: store });
    return await run({ tool, MAX_BOOK_SEARCHES, executed });
  } finally {
    Module._load = originalLoad;
    delete require.cache[toolPath];
  }
}

test("the real lookup tool enforces its existing search allowance", async () => {
  const wrong = campusBook("glossary", "Office Basics", "Mentions network configuration in a glossary only.");
  const budget = { count: 0 };
  const store = createCatalogEvidenceStore();
  await withRealCatalogTool({ catalog: { q: [wrong] }, records: [wrong], budget, store }, async ({ tool, MAX_BOOK_SEARCHES, executed }) => {
    for (let index = 0; index < MAX_BOOK_SEARCHES; index++) {
      const text = await tool.execute({ query: "q" });
      assert.match(text, /CATALOG SEARCH/, `search ${index + 1} should have run`);
    }
    assert.equal(executed.length, MAX_BOOK_SEARCHES, "each call inside the allowance executed exactly one catalog search");
    assert.equal(budget.count, MAX_BOOK_SEARCHES);

    const stopped = await tool.execute({ query: "q" });
    assert.match(stopped, /BOOK_SEARCH_LIMIT_REACHED/, "the call past the allowance must refuse");
    assert.equal(executed.length, MAX_BOOK_SEARCHES, "a refused call must not execute another catalog search");
    assert.equal(budget.count, MAX_BOOK_SEARCHES + 1);
  });
});

test("review and repair consume no catalog search and never reset the draft's allowance", async () => {
  // The proposed record names a token of the requirement without teaching it,
  // so the reviewer refuses it and the bounded repair has a job to do.
  const proposed = campusBook("glossary", "Office Basics", "Mentions network topology and configuration screens only.");
  const retained = campusBook("networks", "Computer Networking", "Teaches network configuration, addressing and routing.");
  const budget = { count: 0 };
  const store = retainedStore([["networking", [proposed, retained]]]);
  await withRealCatalogTool({ catalog: { networking: [proposed, retained] }, records: [proposed, retained], budget, store },
    async ({ tool, MAX_BOOK_SEARCHES }) => {
      await tool.execute({ query: "networking" });
      assert.equal(budget.count, 1);
      const rows = [{ week: "Weeks 1-2", topic: "Network configuration", refs: "" }];
      await withDraftAssist({
        rows, store,
        annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
          { text: "Network configuration", purpose: "academic_instruction", sourceIds: [catalogRefId(proposed)] }] }],
      }, ({ outcome, searches, draft }) => {
        assert.equal(budget.count, 1, "the bounded repair round cannot reset or expand the draft's search allowance");
        assert.equal(draft.bindings.get(draft.requirements[0].topics[0].annotationKey).length, 1);
        assert.deepEqual(searches, [], "review and repair issued no catalog search of their own");
        assert.equal(outcome.mappings[0].repairRound, 1);
        assert.deepEqual(outcome.mappings[0].sources.map(source => source.bookId), ["networks"]);
        assert.ok(budget.count <= MAX_BOOK_SEARCHES);
      });
    });
});

// ---------------------------------------------------------------------------
// One common template: administrative treatment must not depend on the
// program label. Sample course names are illustrative inputs, not rules.
// ---------------------------------------------------------------------------

test("the same template and administrative inputs get the same default treatment for any program", async () => {
  const administrativeTopic = "<ul><li>Course orientation</li><li>VMGO and institutional policies</li><li>Grading system</li></ul>";
  const careTopic = "<p>CARE WEEK</p>";
  const policyHandle = "cspc-student-handbook";
  const rowsFor = programLabel => [
    // The only difference between the two runs is the label the programme
    // carries; the template and its administrative rows are identical.
    { week: "Weeks 1-2", topic: administrativeTopic, outcome: `Understand ${programLabel} course policies.`, activities: "", assessment: "", refs: "", hours: "5 hours" },
    { week: "Week 3", topic: careTopic, outcome: "", activities: "", assessment: "", refs: "", hours: "5 hours" },
  ];
  const annotationsFor = () => [
    { planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Course orientation", purpose: "institutional_administrative", sourceIds: [] },
      { text: "VMGO and institutional policies", purpose: "institutional_administrative", sourceIds: [] },
      { text: "Grading system", purpose: "institutional_administrative", sourceIds: [] }] },
    { planKey: "plan", blockKey: "Week 3", items: [
      { text: "CARE WEEK", purpose: "institutional_administrative", sourceIds: [policyHandle] }] },
  ];

  // Two different program labels, one template, one set of administrative rows.
  const outcomes = ["BS Computer Science", "IT Capstone"].map(programLabel => {
    const rows = rowsFor(programLabel);
    const store = retainedStore([]);
    const draft = resolveDraft(rows, annotationsFor(), store);
    return {
      classifications: draft.requirements.map(requirement => requirement.classification),
      topics: draft.requirements.map(requirement => requirement.topics.map(topic => topic.text)),
      purposes: draft.requirements.flatMap(requirement => requirement.topics.map(topic => `${topic.purpose}/${topic.purposeSource}`)),
      unknownHandles: draft.diagnostics.unknownSourceIds,
      boundItems: [...draft.bindings.values()].flatMap(map => [...map.values()]).filter(records => records.length).length,
      weeks: rows.map(row => row.week),
      outcomeCells: rows.map(row => row.outcome),
      // Nothing was inferred into a blank cell, and the policy handle earned no
      // book credit anywhere.
      refs: rows.map(row => row.refs),
      citations: draft.requirements.map(requirement => requirement.topics.map(topic => topic.text).join()),
    };
  });

  assert.deepEqual({ ...outcomes[0], outcomeCells: undefined }, { ...outcomes[1], outcomeCells: undefined },
    "the program label must not change the default administrative treatment");
  assert.notDeepEqual(outcomes[0].outcomeCells, outcomes[1].outcomeCells, "the two runs really differed by program label");
  assert.deepEqual(outcomes[0].classifications, ["administrative", "administrative"]);
  assert.deepEqual(outcomes[0].topics, [[], []], "no administrative item becomes a book search under either label");
  assert.deepEqual(outcomes[0].purposes, []);
  assert.equal(outcomes[0].unknownHandles, 1, "an institutional policy identifier is refused, not credited as a book");
  assert.equal(outcomes[0].boundItems, 0);
  assert.deepEqual(outcomes[0].refs, ["", ""], "template defaults are followed; nothing is inferred into a blank cell");
});

test("week scope keeps multiple verified sources for one week, like the real syllabus References cell", async () => {
  const bookA = campusBook("multi-a", "Computer Networking Essentials", "Teaches network configuration, devices and protocols.");
  const bookB = campusBook("multi-b", "Networking in Practice", "Covers network configuration, topologies and cabling.");
  let mapping;
  await withDraftAssist({
    rows: PARTIAL_CASE,
    books: [bookA, bookB],
    annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Network configuration", purpose: "academic_instruction", sourceIds: [catalogRefId(bookA), catalogRefId(bookB)] }] }],
    decisions: { "Network configuration": { verdict: "supported", sameInstructionalMeaning: true, substantiveCoverage: true,
      coverageRelation: "full_component", quote: "network configuration", reason: "Explicit treatment." } },
    citationScope: "week",
  }, ({ outcome }) => { mapping = outcome.mappings[0]; });
  assert.ok(mapping.assignments.length >= 2, `both verified sources are kept for the week: ${mapping.assignments.length}`);
  assert.deepEqual(new Set(mapping.assignments.map(a => a.sourceId)).size, mapping.assignments.length, "distinct books");
  assert.ok(mapping.sources.length >= 2, "the week cell renders both sources");
  assert.ok(validateRowMapping(mapping).ok);
});

test("zero-proposal fallback sweeps unproposed weeks and reports no_supported_evidence when replacement is assessed and refused", async () => {
  const book = campusBook("fallback-cand", "Computer Networking Essentials", "Teaches network configuration, devices and protocols.");
  let mapping;
  await withDraftAssist({
    rows: PARTIAL_CASE,
    books: [book],
    annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Network configuration", purpose: "academic_instruction", sourceIds: [] }] }],
    decisions: { "Network configuration": { verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false,
      coverageRelation: "none", reason: "Different subject." } },
    citationScope: "week",
  }, ({ outcome }) => { mapping = outcome.mappings[0]; });

  assert.equal(mapping.assignments.length, 0);
  assert.equal(mapping.status, "unsupported");
  assert.equal(mapping.gaps.length, 1);
  assert.equal(mapping.gaps[0].reason, "no_supported_evidence", "gap reason reflects evaluated candidate refusal rather than no_proposal");
  assert.equal(mapping.gaps[0].status, "unsupported");
});

test("assessor tolerates subjectiveCoverage typo and evaluates support successfully", async () => {
  const book = campusBook("typo-book", "Computer Networking Essentials", "Teaches network configuration, devices and protocols.");
  let mapping;
  await withDraftAssist({
    rows: PARTIAL_CASE,
    books: [book],
    annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Network configuration", purpose: "academic_instruction", sourceIds: [catalogRefId(book)] }] }],
    decisions: { "Network configuration": { verdict: "supported", sameInstructionalMeaning: true, subjectiveCoverage: true,
      coverageRelation: "full_component", quote: "network configuration", reason: "Explicit treatment." } },
    citationScope: "week",
  }, ({ outcome }) => { mapping = outcome.mappings[0]; });

  assert.equal(mapping.assignments.length, 1);
  assert.equal(mapping.status, "complete");
  assert.equal(mapping.gaps.length, 0);
});


