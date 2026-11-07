"use strict";

// Boundaries the earlier offline fixtures bypassed, each exercised with the real
// code that failed in user-started job 9a69e6989e85ff81a7eeae66:
//
//  A. the real parse/coercion seam that dropped the draft's annotation payload,
//  B. the difference between "the proposals never arrived" and "the draft
//     proposed nothing", which decides whether any review runs at all,
//  C. a passing proposal that is never re-judged, on the request's own budget,
//  D. the prompt seams that copied the whole citation review into a detail call,
//  E. an oversized request that is attempted once, with the provider's reason.
//
// No provider, no database, no network. External model/catalog answers are
// injected at their own boundaries; nothing below stubs the parser, the
// coercion, the prompt builders, or the retry ladder being verified.

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const net = require("node:net");
const tls = require("node:tls");

const violations = [];
net.Socket.prototype.connect = function () { violations.push("net.Socket.connect"); throw new Error("network blocked in offline fixtures"); };
tls.connect = function () { violations.push("tls.connect"); throw new Error("network blocked in offline fixtures"); };
global.fetch = function () { violations.push("fetch"); return Promise.reject(new Error("network blocked in offline fixtures")); };
test.after(() => { assert.deepEqual(violations, [], `offline fixtures reached a real boundary: ${violations.join(", ")}`); });

const plannerPath = require.resolve("../src/modules/ai/references/topic-citation-planner");
const llmCallPath = require.resolve("../src/modules/ai/llm/llm-call");
const { parseAndValidate } = require("../src/modules/ai/llm/parse-validate");
const { isTransientProviderError } = require("../src/modules/ai/llm/retry");
const { buildZodSchema } = require("../src/modules/templates");
const { MAX_ANNOTATED_BLOCKS, parseDraftAnnotations, resolveDraftAnnotations, indexRetainedSources } = require("../src/modules/ai/references/proposed-bindings");
const { buildScheduledBlocks } = require("../src/modules/ai/generation/scheduled-blocks");
const { createDocumentContext } = require("../src/modules/ai/generation/document-context");
const { getSyllabusPrompt } = require("../src/modules/ai/llm/prompts");
const { createCatalogEvidenceStore } = require("../src/modules/ai/references/catalog-evidence-store");
const { citationPolicy, defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { citationCourseSubjectFrom } = require("../src/modules/ai/generation/reference-postprocess");
const { createCitationAssessmentRun } = require("../src/modules/ai/references/citation-assessment-run");
const { validateRowMapping } = require("../src/modules/ai/references/topic-citation-bindings");
const { catalogRefId } = require("../src/modules/ai/references/catalog-format");
const { CATALOG_SOURCE_TAGS } = require("../src/modules/ai/references/constants");
const { z } = require("zod");
const bookLookup = require("../src/modules/book-lookup");

const COLUMNS = { weekField: "week", topicField: "topic", referencesField: "refs" };
const COURSE = { title: "Methods of Research in Computing", code: "ITA-315", description: "Research processes, design and ethics for computing investigations." };
const PATH_STATUSES = { title: "completed", vector: "completed", description: "completed", contents: "completed", subjects: "completed", chunks: "completed" };
const POLICY = citationPolicy(defaultCitationRequest(), []);
const READ = { courseSubject: COURSE, citationPolicy: POLICY, sourceTags: CATALOG_SOURCE_TAGS, yearFloor: null };

function campusBook(id, title, description) {
  return { id, title, subtitle: null, description, publishYear: 2023, publisher: "Academic Press",
    isbn10: null, isbn13: null, sourceTags: ["CSPC_LIBRARY"],
    sourceUrls: [`https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=${id}`],
    rawData: { tableOfContents: [] }, authors: [{ name: "Credited Author" }] };
}

function retainedStore(byQuery, courseSubject = COURSE) {
  const store = createCatalogEvidenceStore();
  for (const [query, candidates] of Object.entries(byQuery)) {
    store.retain({ query, contextQuery: `${courseSubject.title}. ${query}`, courseSubject, citationPolicy: POLICY,
      sourceTags: CATALOG_SOURCE_TAGS, yearFloor: null,
      result: { candidates, chunksByBookId: new Map(), status: { ...PATH_STATUSES } } });
  }
  return store;
}

function planTemplate() {
  const field = (name, role) => ({ name, valueSource: "user", semantic: { role, confirmed: true } });
  return { variables: [], sectionOrder: ["plan"], loops: [{ name: "plan", valueSource: "user", minRows: 1,
    semantic: { role: "learning_plan", confirmed: true },
    fields: [field("week", "week_range"), field("topic", "learning_content"), field("refs", "references")] }] };
}

// ---------------------------------------------------------------------------
// A. The transport seam itself: raw model text through the real parser.
// ---------------------------------------------------------------------------

/**
 * The chunk schema the block-draft stage really builds - the real template
 * builder plus the one internal declaration generate-chunked adds - so this
 * exercises the coercion that dropped the payload, not a stand-in for it.
 */
function draftStageSchema(structure) {
  return buildZodSchema(structure, { mode: "segment", includeKeys: ["plan"] }).extend({
    scheduledContentAnnotations: z.unknown().optional(),
  });
}

test("a malformed annotation shape degrades the citation pass instead of failing the document", async () => {
  const structure = planTemplate();
  const schema = draftStageSchema(structure);
  const options = { mode: "segment", includeKeys: ["plan"] };
  const validRows = [{ week: "Weeks 1-2", topic: "Research ethics and academic integrity", refs: "" }];
  const oversized = Array.from({ length: MAX_ANNOTATED_BLOCKS + 1 }, (_, index) => ({
    planKey: "plan", blockKey: `Weeks ${index + 1}-${index + 2}`,
    items: [{ text: "Research ethics and academic integrity", purpose: "academic_instruction", sourceIds: [] }] }));
  const shapes = [
    ["null", null],
    ["an object", { planKey: "plan", blockKey: "Weeks 1-2", items: [] }],
    ["a string", "scheduledContentAnnotations: none"],
    ["one entry over the block limit", oversized],
    ["an unreadable purpose", [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Research ethics and academic integrity", purpose: "course_content", sourceIds: [] }] }]],
    ["a stray field inside an entry", [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Research ethics and academic integrity", purpose: "academic_instruction", sourceIds: [], note: "invented" }] }]],
  ];
  for (const [label, annotations] of shapes) {
    const parsed = parseAndValidate(JSON.stringify({ plan: validRows, scheduledContentAnnotations: annotations }), schema, structure, options);
    assert.equal(parsed.scheduledContentAnnotations !== undefined, true,
      `${label}: the supplied payload reaches the classifier rather than throwing at the parse boundary`);
    const classified = parseDraftAnnotations(parsed.scheduledContentAnnotations);
    assert.deepEqual(classified.annotations, [], `${label}: yields no annotations`);
    assert.ok(classified.error, `${label}: is reported as malformed, not silently accepted`);
    assert.equal(parsed.plan[0].topic, "Research ethics and academic integrity", `${label}: valid document content survives`);
  }
  // The absent state must stay distinguishable from every malformed shape.
  const missing = parseAndValidate(JSON.stringify({ plan: validRows }), schema, structure, options);
  assert.equal(Object.hasOwn(missing, "scheduledContentAnnotations"), false, "a payload that never carried the field stays absent");
  // A valid empty proposal set is neither of those.
  const empty = parseAndValidate(JSON.stringify({ plan: validRows, scheduledContentAnnotations: [] }), schema, structure, options);
  assert.deepEqual(parseDraftAnnotations(empty.scheduledContentAnnotations).annotations, [], "a valid empty set validates cleanly");
  assert.equal(parseDraftAnnotations(empty.scheduledContentAnnotations).error, null, "with no error to classify");
  // Document validation itself is untouched: a payload that is not a document
  // at all still fails, whether or not annotation junk rode along with it.
  for (const [label, rawText] of [
    ["a bare provider apology", "I could not complete that."],
    ["a document that is not an object", JSON.stringify(["plan", DRAFT_ROWS])],
  ]) {
    let threw = null;
    try { parseAndValidate(rawText, schema, structure, options); } catch (error) { threw = error; }
    assert.ok(threw, `${label}: must still fail the parse boundary`);
  }
  // The generator's own completeness guard is where an unusable table is
  // rejected; the annotation tolerance does not reach it.
  let guard = null;
  try {
    await runDraftTransport({ planScripts: [JSON.stringify({ scheduledContentAnnotations: null })], lookupsRun: 1 });
  } catch (error) { guard = error; }
  assert.match(String(guard?.message), /incomplete|Regenerate|retry generation/i,
    "an empty drafted table is still rejected by the existing generator validation");
});

test("the real parse and coercion seam carries the draft's annotations through", () => {
  const structure = planTemplate();
  const annotation = { planKey: "plan", blockKey: "Weeks 1-2", items: [
    { text: "Research ethics and academic integrity", purpose: "academic_instruction", sourceIds: ["ref-1"] }] };
  // A stray top-level field is exactly what the strict schema has always
  // rejected; an unreadable annotation entry is what must degrade, not explode.
  const rawText = JSON.stringify({ plan: [{ week: "Weeks 1-2", topic: "Research ethics and academic integrity", refs: "" }],
    scheduledContentAnnotations: [annotation], inventedField: "should never survive" });
  const parsed = parseAndValidate(rawText, draftStageSchema(structure), structure, { mode: "segment", includeKeys: ["plan"] });

  assert.deepEqual(parsed.inventedField, undefined, "an undeclared field gains no permission to survive");
  assert.deepEqual(parsed.scheduledContentAnnotations, [annotation], "the declared internal key reaches the caller intact");
  assert.equal(parsed.plan[0].topic, "Research ethics and academic integrity", "template coercion still runs on the shipped rows");

  // And the declared internal key is really validated by the contract that
  // owns it: a made-up purpose fails here rather than reaching the planner.
  const badPayload = { plan: parsed.plan, scheduledContentAnnotations: [{ planKey: "plan", blockKey: "Weeks 1-2",
    items: [{ text: "x", purpose: "not_a_purpose", sourceIds: [] }] }] };
  const broken = parseAndValidate(JSON.stringify(badPayload), draftStageSchema(structure), structure, { mode: "segment", includeKeys: ["plan"] });
  const refused = parseDraftAnnotations(broken.scheduledContentAnnotations);
  assert.deepEqual(refused.annotations, [], "a payload outside the structured schema yields no annotations");
  assert.ok(refused.error, "and the failure is reported, not swallowed");
});

test("annotations that survive parsing resolve into proposals the planner reviews", async () => {
  const structure = planTemplate();
  const book = campusBook("ethics", "Research Ethics in Computing", "Covers research ethics and academic integrity for computing students.");
  const handle = catalogRefId(book);
  const store = retainedStore({ draft: [book] });
  const rows = [{ week: "Weeks 1-2", topic: "Research ethics and academic integrity", refs: "" }];
  const rawText = JSON.stringify({ plan: rows, scheduledContentAnnotations: [{ planKey: "plan", blockKey: "Weeks 1-2",
    items: [{ text: "Research ethics and academic integrity", purpose: "academic_instruction", sourceIds: [handle] }] }] });
  const parsed = parseAndValidate(rawText, draftStageSchema(structure), structure, { mode: "segment", includeKeys: ["plan"] });
  const payload = parsed.scheduledContentAnnotations;
  delete parsed.scheduledContentAnnotations;
  assert.equal(Object.hasOwn(parsed, "scheduledContentAnnotations"), false, "the internal key is stripped before any merge");

  const validation = buildScheduledBlocks(parsed, structure);
  const resolved = resolveDraftAnnotations(parseDraftAnnotations(payload).annotations,
    new Map(validation.map(schedule => [schedule.planKey, schedule.requirements])),
    indexRetainedSources(store.read(READ).candidates));
  assert.deepEqual([...resolved.bindings.plan.values()].flat().map(candidate => candidate.id), ["ethics"],
    "the surviving payload becomes a real proposed binding");
  const schedules = buildScheduledBlocks(parsed, structure, { itemClassifications: resolved.classifications });

  const outcome = await runPlanner({ rows: parsed.plan, schedules, store, resolved });
  assert.equal(outcome.searches.length, 0, "reviewing a proposal issues no catalog search");
  assert.ok(outcome.summary.searchStats.proposedCandidates >= 1, "the proposal was reviewed");
  assert.equal(outcome.summary.searchStats.repairCandidates, 0, "a proposal that passed is not repaired");
  assert.equal(outcome.mappings[0].sources[0].bookId, "ethics");
  assert.equal(outcome.mappings[0].repairRound, undefined);
  assert.ok(validateRowMapping(outcome.mappings[0]).ok);
});

// ---------------------------------------------------------------------------
// The real planner, with only its external boundaries injected.
// ---------------------------------------------------------------------------

/**
 * Run planWeeklyCitations for real over prebuilt schedules. `decisionScript`
 * entries are returned by the injected reviewer in order; an entry that is a
 * function is called with the case, so a fixture can branch on what was asked.
 */
async function runPlanner({ rows, schedules, store, resolved, decisionScript = [], annotationTransport = "ok", declared = null, maxCalls }) {
  const originalLoad = Module._load;
  const searches = [];
  const judged = [];
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === plannerPath && request === "../../book-lookup") {
      return {
        classifyProvenance: require("../src/modules/book-lookup/utils/evidence-provenance").classifyProvenance,
        discoverCandidates: async (query, options) => { searches.push({ query, ...options }); return { candidates: [], chunksByBookId: new Map(), status: { ...PATH_STATUSES } }; },
        findBooksByVectorSimilarity: async () => [],
      };
    }
    if (parent?.filename === plannerPath && request === "../../../shared/lib/db") {
      return { prisma: { book: { findMany: async ({ where }) => (where?.id?.in ?? []).map(id => ({ id, authors: [] })) } } };
    }
    return originalLoad.call(this, request, parent, ...args);
  };
  const callModel = async options => {
    const cases = JSON.parse(options.syllabusPrompt).cases ?? [];
    return { decisions: cases.map(item => {
      judged.push({ ...item });
      const next = decisionScript.shift();
      if (typeof next === "function") return { id: item.id, ...next(item) };
      if (next) return { id: item.id, ...next };
      // The default reviewer accepts only a record whose own text names the
      // component, so every verdict below is traceable to the record judged.
      const teaches = String(item.evidence ?? "").toLowerCase().includes(String(item.topic ?? "").toLowerCase());
      return { id: item.id, ...(teaches
        ? { verdict: "supported", quote: item.topic, sameInstructionalMeaning: true, substantiveCoverage: true,
          coverageRelation: "full_component", reason: "Names the required subject and task." }
        : { verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false,
          coverageRelation: "partial_component", reason: "Names a subject but not this task." }) };
    }) };
  };
  const assessmentRun = createCitationAssessmentRun(maxCalls === undefined ? {} : { maxCalls });
  let planner;
  try {
    delete require.cache[plannerPath];
    ({ planWeeklyCitations: planner } = require(plannerPath));
    const planRows = structuredClone(rows);
    const outcome = await planner(planRows, COLUMNS, {
      requirements: schedules[0].requirements, referenceText: "", sourceMembership: "weekly", allowBibliographyAdditions: true,
      citationPolicy: POLICY, courseSubject: COURSE, catalogEvidence: store, assessmentRun, decisionCache: assessmentRun.decisionCache,
      callModel, catalogAssisted: true,
      proposedBindings: resolved ? resolved.bindings.plan ?? new Map() : new Map(),
      declaredBindings: declared ?? (resolved ? resolved.declared.plan ?? new Set() : new Set()),
      annotationTransport,
    });
    return { ...outcome, searches, judged, assessmentRun, planRows };
  } finally {
    Module._load = originalLoad;
    delete require.cache[plannerPath];
  }
}

// ---------------------------------------------------------------------------
// B. States that must never collapse into a whole-pool assessment.
// ---------------------------------------------------------------------------

const TWO_ROW_PLAN = [
  { week: "Weeks 1-2", topic: "Research ethics and academic integrity", refs: "" },
  { week: "Weeks 3-4", topic: "Sampling frames and respondent selection", refs: "" },
];

function scheduledWithBindings(rows, annotations) {
  const structure = planTemplate();
  const store = retainedStore({ draft: annotations.pool ?? [] });
  const contents = { plan: rows };
  const validation = buildScheduledBlocks(contents, structure);
  const resolved = resolveDraftAnnotations(parseDraftAnnotations(annotations.items ?? []).annotations,
    new Map(validation.map(schedule => [schedule.planKey, schedule.requirements])),
    indexRetainedSources(annotations.pool ?? []));
  return { structure, store, resolved, schedules: buildScheduledBlocks(contents, structure, { itemClassifications: resolved.classifications }) };
}

test("a proposal payload that never arrived is an integration gap, not an empty catalog", async () => {
  const pool = [campusBook("ethics-a", "Research Ethics in Computing", "Covers research ethics and academic integrity."),
    campusBook("sampling-a", "Survey Sampling", "Covers sampling frames and respondent selection.")];
  const base = scheduledWithBindings(TWO_ROW_PLAN, { pool, items: [] });
  for (const transport of ["absent", "malformed"]) {
    const outcome = await runPlanner({ rows: TWO_ROW_PLAN, schedules: base.schedules, store: base.store,
      resolved: base.resolved, annotationTransport: transport });
    assert.equal(outcome.searches.length, 0, `${transport}: a broken handoff must not relaunch discovery`);
    assert.equal(outcome.judged.length, 0, `${transport}: nothing was proposed, so nothing may be judged from the pool`);
    assert.equal(outcome.summary.annotationTransport, transport, `${transport}: the pass reports which state ran`);
    for (const mapping of outcome.mappings) {
      assert.equal(mapping.status, "unavailable", `${transport}: an unreviewed pool proves nothing`);
      assert.deepEqual([...new Set(mapping.gaps.map(gap => gap.reason))], ["annotation_transport_missing"],
        `${transport}: every gap names the transport, so none can be read as 'no source exists'`);
    }
  }
});

test("valid annotations that propose nothing stay a different state", async () => {
  const pool = [campusBook("ethics-b", "Research Ethics in Computing", "Covers research ethics and academic integrity."),
    campusBook("sampling-b", "Survey Sampling", "Covers sampling frames and respondent selection.")];
  const annotations = [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
    { text: "Research ethics and academic integrity", purpose: "academic_instruction", sourceIds: [] }] },
  { planKey: "plan", blockKey: "Weeks 3-4", items: [
    { text: "Sampling frames and respondent selection", purpose: "academic_instruction", sourceIds: [] }] }];
  const { structure, store, resolved, schedules } = scheduledWithBindings(TWO_ROW_PLAN, { pool, items: annotations });
  assert.equal(resolved.classifications.plan.size, 2, "the labels were accepted even with no source named");
  assert.equal(resolved.declared.plan.size, 0, "and nothing was declared, which is not the same as a broken payload");
  const outcome = await runPlanner({ rows: TWO_ROW_PLAN, schedules, store, resolved, annotationTransport: "ok" });
  assert.equal(outcome.searches.length, 0);
  assert.equal(outcome.judged.length, 0, "an explicit 'none of these fit' is not a failure to repair");
  assert.equal(outcome.summary.searchStats.repairCandidates, 0);
  for (const mapping of outcome.mappings) {
    assert.deepEqual([...new Set(mapping.gaps.map(gap => gap.reason))], ["no_proposal"],
      "every gap reports the state the draft actually left");
  }
  const broken = await runPlanner({ rows: TWO_ROW_PLAN, schedules, store, resolved, annotationTransport: "malformed" });
  assert.deepEqual([...new Set(broken.mappings[0].gaps.map(gap => gap.reason))], ["annotation_transport_missing"],
    "the two unresolved states are distinguishable in the saved mapping");
  assert.equal(structure.loops.length, 1);
});

// ---------------------------------------------------------------------------
// C. Repair scope and budget.
// ---------------------------------------------------------------------------

test("repair re-judges a failed proposal once and never touches a passing one", async () => {
  const passing = campusBook("ethics-pass", "Research Ethics in Computing", "Covers research ethics and academic integrity.");
  const distractor = campusBook("ethics-extra", "Ethics for Engineers", "Covers engineering codes of conduct and liability.");
  const failing = campusBook("sampling-off", "Diesel Engine Maintenance", "Covers fuel injection and engine overhaul.");
  const repairBook = campusBook("sampling-fix", "Survey Sampling", "Covers sampling frames and respondent selection.");
  const annotations = [
    { planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Research ethics and academic integrity", purpose: "academic_instruction", sourceIds: [catalogRefId(passing)] }] },
    { planKey: "plan", blockKey: "Weeks 3-4", items: [
      { text: "Sampling frames and respondent selection", purpose: "academic_instruction", sourceIds: [catalogRefId(failing)] }] }];
  const { store, resolved, schedules } = scheduledWithBindings(TWO_ROW_PLAN,
    { pool: [passing, distractor, failing, repairBook], items: annotations });
  const outcome = await runPlanner({ rows: TWO_ROW_PLAN, schedules, store, resolved });

  const ethicsMapping = outcome.mappings.find(mapping => String(mapping.topicText).includes("ethics"));
  const samplingMapping = outcome.mappings.find(mapping => String(mapping.topicText).includes("Sampling"));
  assert.ok(ethicsMapping && samplingMapping, `both scheduled blocks are reported: ${outcome.mappings.map(mapping => mapping.topicText)}`);
  assert.equal(ethicsMapping.status, "complete", "the proposed record carried its block");
  assert.deepEqual(ethicsMapping.sources.map(source => source.bookId), ["ethics-pass"]);
  assert.equal(ethicsMapping.repairRound, undefined, "a passing binding is never marked as repaired");
  assert.equal(samplingMapping.status, "complete", "the failed binding was resolved by the one targeted round");
  assert.deepEqual(samplingMapping.sources.map(source => source.bookId), ["sampling-fix"],
    "the repair replaced the failed reference, never the lesson");
  assert.equal(samplingMapping.repairRound, 1);

  const ethicsJudgments = outcome.judged.filter(entry => String(entry.topic).toLowerCase().includes("ethics"));
  const ethicsProposals = ethicsJudgments.filter(entry => String(entry.evidence).toLowerCase().includes("research ethics"));
  assert.equal(ethicsJudgments.length, 1, `the passing binding was judged once, got ${ethicsJudgments.length}`);
  assert.ok(ethicsProposals.length >= 1);
  assert.equal(outcome.judged.filter(entry => String(entry.evidence).toLowerCase().includes("codes of conduct")).length, 0,
    "a record that was never proposed is not judged for a block that already passed");
  assert.equal(outcome.searches.length, 0, "the repair used retained records only");
  assert.equal(outcome.assessmentRun.stats.maxCalls, createCitationAssessmentRun().stats.maxCalls,
    "the repair ran on the request's existing allowance, not a fresh one");
  assert.ok(outcome.assessmentRun.stats.calls <= outcome.assessmentRun.stats.maxCalls);
  assert.ok(outcome.mappings.every(mapping => validateRowMapping(mapping).ok));
  assert.equal(outcome.summary.repairedRows, 1, "exactly one row is reported as repaired");
});

// ---------------------------------------------------------------------------
// D. Prompt size at the real construction seams.
// ---------------------------------------------------------------------------

/** Rows whose review state is representative of the failed live job: eleven
 *  mappings, suitability notes on every reviewed reject, evidence edges and
 *  gaps, all attached to the same plan the detail stage reads. */
function reviewedPlanRows(rowCount = 12) {
  const suitableReadings = Array.from({ length: 6 }, (_, index) => ({ sourceId: `src-${index}`,
    title: `A Book That Almost Fits ${index}`, publishYear: 2019 + index, verdict: "not_suitable",
    coverageRelation: "partial_component", reason: "Names the subject but stops short of the required task, which is a routine outcome of a bounded review.",
    evidence: { evidenceId: `ev-${index}`, basis: "catalog_description", text: "An excerpt long enough to be realistic, describing what the record covers." } }));
  return Array.from({ length: rowCount }, (_, index) => ({
    _rowId: `row-${index}`, week: `Weeks ${index * 2 + 1}-${index * 2 + 2}`,
    topic: `Required topic ${index}: literature triangulation and instrument design`, refs: `Author, A. (2023). Selected Sources ${index}. Academic Press.`,
    referenceMapping: { rowId: `row-${index}`, rowIndex: index, status: "partial", repairRound: 1,
      citationCellHash: `hash-${index}`, classification: "instructional",
      topics: [{ text: `Required topic ${index}`, components: [{ id: `c${index}`, phrase: "literature triangulation" }] }],
      sources: Array.from({ length: 3 }, (_, source) => ({ bookId: `src-${source}`, citationId: `b:${source}`, role: "credited",
        title: `Selected Sources ${source}`, publishYear: 2023, identityFingerprint: `fp-${index}-${source}` })),
      evidence: Array.from({ length: 4 }, (_, edge) => ({ evidenceId: `e-${index}-${edge}`, bookId: `src-${edge % 3}`,
        basis: "catalog_description", text: "Evidence excerpt describing the coverage of this component in reasonable length." })),
      assignments: Array.from({ length: 2 }, (_, edge) => ({ componentId: `c${index}`, sourceId: `src-${edge}`, evidenceId: `e-${index}-${edge}`,
        basis: "catalog_description", method: "semantic_judgment", quote: "literature triangulation" })),
      gaps: [{ componentId: `c${index}`, phrase: "instrument design", status: "unsupported", reason: "no_supported_evidence" }],
      retrievalStatus: { pathsCompleted: 3, truncated: false, unavailable: false },
      suitableReadings, renderedCitations: [`Author, A. (2023). Selected Sources ${index}. Academic Press.`] },
  }));
}

/** The real public prompt builder, with the args a chunked fresh run passes. */
function freshPrompt(args) {
  return getSyllabusPrompt({ curriculumContext: { weeks: 18, programs: [], onsitePct: 70, offsitePct: 30 },
    courseTitle: COURSE.title, courseDescription: COURSE.description, courseCode: COURSE.code,
    structure: planTemplate(), includeKeys: ["plan"], selectedPO: [], lockedFields: {}, currentContents: {}, contextSections: {}, ...args });
}

test("detail context carries the schedule and the selected citations, not the review record", () => {
  const rows = reviewedPlanRows();
  const structure = planTemplate();
  const contents = { plan: rows };
  const schedules = buildScheduledBlocks(contents, structure);
  const context = createDocumentContext({ contents, structure, course: COURSE, curriculumContext: { courseSdgIds: [] },
    scheduledBlocks: schedules, callModel: async () => ({}), llmModel: {} });
  const prompt = `${context.prompt}${freshPrompt({ contextSections: { plan: rows.map((row, index) => ({ ...row, _blockKey: `block_${index + 1}` })) } })}`;

  for (const bulky of ["referenceMapping", "suitableReadings", "evidenceId", "identityFingerprint", "retrievalStatus", "citationCellHash", "repairRound"]) {
    assert.equal(prompt.includes(bulky), false, `"${bulky}" must not reach a stage that does not assess citations`);
  }
  // What the stage still needs, in the same copy.
  assert.ok(context.prompt.includes("Weeks 1-2"), "the schedule survives");
  assert.ok(context.prompt.includes("literature triangulation"), "the required topic content survives");
  assert.ok(context.prompt.includes("Selected Sources 0"), "the selected citation lines survive");
  assert.ok(context.prompt.includes("citations"), "and they are named as citations, not as a mapping");

  // Same fixture, both shapes of the seam that carried the review record into
  // every request: the mapping copy versus the selected citation lines.
  const copyWithMappings = JSON.stringify(schedules.map(schedule => ({ ...schedule,
    blocks: schedule.blocks.map(block => ({ ...block, referenceMapping: rows[block.rowIndex].referenceMapping })) })));
  const copyWithCitations = JSON.stringify(schedules.map(schedule => ({ ...schedule,
    blocks: schedule.blocks.map(block => {
      const citations = rows[block.rowIndex].referenceMapping.renderedCitations;
      return citations.length ? { ...block, citations } : block;
    }) })));
  assert.ok(copyWithMappings.length > 3 * copyWithCitations.length,
    `the scheduled-block copy measured ${copyWithMappings.length} with the review record and ${copyWithCitations.length} with citation lines only`);
});

test("a section read back through the document tools carries no review state", async () => {
  const rows = reviewedPlanRows(3);
  const structure = planTemplate();
  const schedules = buildScheduledBlocks({ plan: rows }, structure);
  const context = createDocumentContext({ contents: { plan: rows }, structure, course: COURSE,
    curriculumContext: { courseSdgIds: [] }, scheduledBlocks: schedules, callModel: async () => ({}), llmModel: {} });
  const read = await context.tools.readSyllabusSection.execute({ sectionId: "plan" });
  assert.equal(JSON.stringify(read).includes("referenceMapping"), false, "a whole-section read is bounded to document text");
  assert.ok(JSON.stringify(read).includes("literature triangulation"), "and still returns the content being preserved");
  const row = await context.tools.readSyllabusSection.execute({ sectionId: "plan", rowId: rows[0]._rowId });
  assert.equal(JSON.stringify(row).includes("suitableReadings"), false, "a single-row read carries no review record");
});

test("previously generated and saved content in a fresh prompt carry no review state", () => {
  const rows = reviewedPlanRows(3);
  // The saved-plan seam only serializes sections the chunk is NOT authoring,
  // so this call focuses the outline and keeps the reviewed plan as context -
  // the shape a linked-section regeneration really sends.
  for (const [label, prompt] of [
    ["generated sections", freshPrompt({ contextSections: { plan: rows } })],
    ["saved authoritative sections", freshPrompt({ includeKeys: ["outline"], currentContents: { plan: rows } })],
  ]) {
    assert.equal(prompt.includes("suitableReadings"), false, `${label}: the review record is not model-facing content`);
    assert.equal(prompt.includes("identityFingerprint"), false, `${label}: nor are source identity fingerprints`);
    assert.ok(prompt.includes("literature triangulation"), `${label}: the curriculum itself is never dropped to shrink the prompt`);
    assert.ok(prompt.includes("Selected Sources 0"), `${label}: the visible citation text still reaches the model`);
  }
});

// ---------------------------------------------------------------------------
// E. The transport classifier itself, driven by the real orchestration.
// ---------------------------------------------------------------------------

const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
const DRAFT_ROWS = [{ week: "Weeks 1-2", topic: "Binary number systems", refs: "" },
  { week: "Weeks 3-4", topic: "Network configuration", refs: "" }];

/**
 * Run the real block-draft orchestration with the real parser standing in for
 * the model's transport: the stub only hands back the bytes a provider would
 * have sent, so the stage schema, template coercion, annotation validation,
 * accepted-row selection and transport classification are all production code.
 */
async function runDraftTransport({ planScripts, lookupsRun = 0, pool = [], useRealPrompts = false }) {
  const originalLoad = Module._load;
  const observed = { planAttempts: 0, finalizerArgs: [], events: [], results: [], prompts: [] };
  const store = retainedStore({ draft: pool });
  const outlineText = JSON.stringify({ outline: DRAFT_ROWS.map(row => ({ week: row.week, topic: row.topic })) });
  const stubs = {
    "../llm/prompts": useRealPrompts ? require("../src/modules/ai/llm/prompts")
      : { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
    "./output-quality": { activeLoopsFor: () => [],
      // Content-driven, like the real row-quality check: the first pass carries
      // a flagged row, the accepted pass does not.
      findRowDefects: value => Object.values(value ?? {}).flat().some(row => row?.topic === DEFECT_MARKER)
        ? [{ key: "plan", rowIndex: 0 }] : [],
      findRubricStructureErrors: () => [], buildQualityFeedback: () => "fix the flagged row" },
    "../../../shared/lib/llm-client": { setTtfbTimeoutOverride: () => {} },
    "../references": {
      createLookupBookTool: budget => ({ execute: async () => { budget.count += 1; return "CATALOG SEARCH - 0 records"; } }),
      verifyReferencesCoverage: async () => "", repairReferencesFromCatalog: async () => null,
      anchoredTopicTexts: async texts => texts, parseCatalogEntries: () => [],
    },
    "./reference-postprocess": {
      planSectionReferenceCitations: async (result, structure, options) => {
        observed.finalizerArgs.push({ transport: options.annotationTransport,
          catalogAssisted: options.catalogAssisted,
          declared: [...(options.declaredBindingsByPlan?.values() ?? [])].flatMap(keys => [...keys]).length,
          proposed: [...(options.proposedBindingsByPlan?.values() ?? [])]
            .flatMap(map => [...map.values()]).filter(records => records.length).length,
          proposedIds: [...(options.proposedBindingsByPlan?.values() ?? [])]
            .flatMap(map => [...map.values()]).flat().map(record => record.id),
          events: observed.events.length });
        return null;
      },
      resolveReferenceSelections: () => {}, rebuildCategorizedReferenceGroups: async () => {},
      clearUnverifiableReferencesOnOutage: () => false, citationCourseSubjectFrom,
    },
    "../llm/llm-call": {
      generateChunkWithRetry: async options => {
        const key = options.schemaOptions.includeKeys[0];
        observed.prompts.push({ key, system: options.systemPrompt, user: options.syllabusPrompt,
          schemaKeys: Object.keys(options.zodSchema.shape) });
        if (key !== "plan") return parseAndValidate(outlineText, options.zodSchema, options.structure, options.schemaOptions);
        const index = observed.planAttempts;
        observed.planAttempts += 1;
        // The drafting model running its catalog searches, as a real model would.
        for (let attempt = 0; attempt < lookupsRun; attempt += 1) await options.tools.lookupBook?.execute({ query: "binary systems" }, {});
        const rawText = planScripts[Math.min(index, planScripts.length - 1)];
        // The bytes a provider would have returned, through the production
        // parser: no stub of the boundary under test.
        const parsed = parseAndValidate(rawText, options.zodSchema, options.structure, options.schemaOptions);
        observed.results.push(structuredClone(parsed));
        return parsed;
      },
      generateOnce: async () => ({}),
    },
  };
  const field = (name, role) => ({ name, valueSource: "user", semantic: { role, confirmed: true } });
  const structure = { variables: [], sectionOrder: ["plan", "outline"], loops: [
    { name: "plan", valueSource: "user", minRows: 2, maxRows: 2, semantic: { role: "learning_plan", confirmed: true },
      fields: [field("week", "week_range"), field("topic", "learning_content"), field("refs", "references")] },
    { name: "outline", valueSource: "user", minRows: 2, maxRows: 2, semantic: { role: "course_outline", confirmed: true },
      fields: [field("week", "week_range"), field("topic", "learning_content")] }] };
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === generationPath && Object.hasOwn(stubs, request)) return stubs[request];
    return originalLoad.call(this, request, parent, ...args);
  };
  try {
    delete require.cache[generationPath];
    const { generateFullChunked } = require(generationPath);
    const result = await generateFullChunked({
      structure, schemaOptions: {}, contextSections: {}, lockedFields: {},
      basePromptArgs: { courseTitle: COURSE.title, courseCode: COURSE.code, courseDescription: COURSE.description, currentContents: {},
        curriculumContext: { weeks: 18, programs: [], onsitePct: 70, offsitePct: 30 }, selectedPO: [] },
      lookupBudget: { count: 0 }, contextReadKeysByKey: {}, catalogEvidence: store,
      onEvent: (type, message) => observed.events.push({ type, message }),
      tools: { lookupBook: {} }, lookupSubject: { title: COURSE.title, code: COURSE.code, description: COURSE.description },
    });
    const finalizer = observed.finalizerArgs.find(args => args.catalogAssisted) ?? observed.finalizerArgs[0];
    return { result, ...observed, ...finalizer };
  } finally {
    Module._load = originalLoad;
    delete require.cache[generationPath];
  }
}

const planPayload = annotations => JSON.stringify(annotations === MISSING
  ? { plan: DRAFT_ROWS }
  : { plan: DRAFT_ROWS, scheduledContentAnnotations: annotations });

const MISSING = Symbol("absent");
const DEFECT_MARKER = "REWRITE ME: half-filled shell row";
const goodProposal = handle => [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
  { text: "Binary number systems", purpose: "academic_instruction", sourceIds: [handle] }] },
{ planKey: "plan", blockKey: "Weeks 3-4", items: [
   { text: "Network configuration", purpose: "academic_instruction", sourceIds: [] }] }];

test("the real block-draft system contract permits the annotations requested by the stage", async () => {
  const observed = await runDraftTransport({ planScripts: [planPayload(MISSING)], lookupsRun: 1, useRealPrompts: true });
  const draft = observed.prompts.find(prompt => prompt.key === "plan");
  const guide = draft.system.slice(draft.system.indexOf("OUTPUT JSON SHAPE"));
  assert.match(draft.system, /Use EXACTLY the property names listed under OUTPUT JSON SHAPE/);
  assert.match(guide, /"scheduledContentAnnotations" \(internal array/);
  assert.ok(draft.schemaKeys.includes("scheduledContentAnnotations"), "the guide and stage validator declare the same internal key");
  for (const key of ["planKey", "blockKey", "items", "text", "purpose", "sourceIds"]) {
    assert.ok(guide.includes(`"${key}"`), `the system guide declares annotation field ${key}`);
  }
  for (const purpose of ["academic_instruction", "institutional_administrative", "assessment_review", "milestone_deliverable"]) {
    assert.ok(guide.includes(purpose), `the system guide names purpose ${purpose}`);
  }
  assert.match(draft.user, /In the same response return "scheduledContentAnnotations"/);
  assert.match(guide, /omit only when no search ran/);
  assert.equal(observed.transport, "absent", "missing annotations stay an honest transport failure");
  assert.equal(observed.planAttempts, 1, "listing the key must not add a mandatory-annotation retry");
  for (const prompt of observed.prompts.filter(prompt => prompt.key !== "plan")) {
    assert.equal(prompt.schemaKeys.includes("scheduledContentAnnotations"), false);
    assert.equal(prompt.system.includes("scheduledContentAnnotations"), false, "other stages do not request the internal draft payload");
  }
  assert.equal(Object.hasOwn(observed.result, "scheduledContentAnnotations"), false, "the internal field is never persisted as document content");
});

test("the orchestration classifies each proposal transport state from the real parsed payload", async () => {
  const book = campusBook("binary", "Digital Foundations", "Teaches binary number systems and base conversion.");
  const cases = [
    ["valid named proposals", { planScripts: [planPayload(goodProposal(catalogRefId(book)))], lookupsRun: 2, pool: [book] },
      { transport: "ok", proposed: 1, declared: 1 }],
    ["valid empty proposals", { planScripts: [planPayload([])], lookupsRun: 2, pool: [book] },
      { transport: "ok", proposed: 0, declared: 0 }],
    ["missing payload after searches", { planScripts: [planPayload(MISSING)], lookupsRun: 2, pool: [book] },
      { transport: "absent", proposed: 0, declared: 0 }],
    ["missing payload with no searches", { planScripts: [planPayload(MISSING)], lookupsRun: 0, pool: [book] },
      { transport: "not_solicited", proposed: 0, declared: 0 }],
    ["malformed payload with no searches", { planScripts: [planPayload(null)], lookupsRun: 0, pool: [book] },
      { transport: "malformed", proposed: 0, declared: 0 }],
    ["malformed payload after searches", { planScripts: [planPayload("see notes")], lookupsRun: 2, pool: [book] },
      { transport: "malformed", proposed: 0, declared: 0 }],
    ["oversized payload after searches", { planScripts: [planPayload(Array.from({ length: MAX_ANNOTATED_BLOCKS + 5 }, () => ({ planKey: "plan", blockKey: "Weeks 1-2", items: [] })))], lookupsRun: 1, pool: [book] },
      { transport: "malformed", proposed: 0, declared: 0 }],
  ];
  for (const [label, fixture, expected] of cases) {
    const observed = await runDraftTransport(fixture);
    assert.equal(observed.transport, expected.transport, `${label}: transport`);
    assert.equal(observed.proposed, expected.proposed, `${label}: proposed bindings handed on`);
    assert.equal(observed.declared, expected.declared, `${label}: declared bindings handed on`);
    assert.equal(observed.planAttempts, 1, `${label}: the annotation shape costs no extra draft request`);
    assert.equal(Object.hasOwn(observed.result, "scheduledContentAnnotations"), false, `${label}: internal payload is not document content`);
    for (const row of observed.result.plan) {
      assert.equal(Object.hasOwn(row, "scheduledContentAnnotations"), false, `${label}: nor inside a row`);
      assert.ok(String(row.topic).length > 0, `${label}: required curriculum survives`);
    }
    assert.deepEqual(observed.result.plan.map(row => row.week), ["Weeks 1-2", "Weeks 3-4"], `${label}: the schedule is unchanged`);
  }
});

test("accepted retry rows fall back to first-pass annotations only when the retry supplied none", async () => {
  const firstBook = campusBook("binary-first", "Digital Foundations", "Teaches binary number systems and base conversion.");
  const retryBook = campusBook("binary-retry", "Number Systems", "Teaches binary number systems and base conversion.");
  const firstPayload = goodProposal(catalogRefId(firstBook));
  for (const [label, retryPayload, expected] of [
    ["missing on the accepted pass", MISSING, firstBook.id],
    ["malformed on the accepted pass", null, firstBook.id],
    ["valid on the accepted pass", goodProposal(catalogRefId(retryBook)), retryBook.id],
  ]) {
    const defective = JSON.stringify({ plan: [{ ...DRAFT_ROWS[0], topic: DEFECT_MARKER }, DRAFT_ROWS[1]],
      scheduledContentAnnotations: firstPayload });
    const observed = await runDraftTransport({
      planScripts: [defective, planPayload(retryPayload)],
      lookupsRun: 1, pool: [firstBook, retryBook],
    });
    assert.equal(observed.planAttempts, 2, `${label}: the quality review re-requested the defective rows`);
    assert.equal(observed.transport, "ok", `${label}: a usable pass is reported, not the empty retry`);
    assert.equal(observed.proposed, 1, `${label}: the proposal handoff survives`);
    assert.deepEqual(observed.proposedIds, [expected], `${label}: the accepted pass wins when it has annotations; otherwise the first pass is used`);
    assert.equal(Object.hasOwn(observed.result, "scheduledContentAnnotations"), false, `${label}: stripped before merge`);
  }
});

test("a retry that changes only the week text still resolves the first pass's line bindings", async () => {
  const book = campusBook("binary", "Digital Foundations", "Teaches binary number systems and base conversion.");
  const defective = JSON.stringify({ plan: [{ ...DRAFT_ROWS[0], topic: DEFECT_MARKER }, DRAFT_ROWS[1]],
    scheduledContentAnnotations: goodProposal(catalogRefId(book)) });
  const changedWeek = JSON.stringify({ plan: [{ ...DRAFT_ROWS[0], week: "Week 1" }, { ...DRAFT_ROWS[1], week: "Weeks 2-4" }] });
  const observed = await runDraftTransport({
    planScripts: [defective, changedWeek],
    lookupsRun: 1, pool: [book],
  });
  assert.equal(observed.planAttempts, 2);
  assert.equal(observed.transport, "ok", "the first pass's annotations are admissible for the shipped lines");
  assert.deepEqual(observed.proposedIds, [book.id], "the exact line set resolves the stale week key");
  assert.equal(Object.hasOwn(observed.result, "scheduledContentAnnotations"), false);
});

test("a transport state the classifier produced really stops the assessment pass", async () => {
  const book = campusBook("binary", "Digital Foundations", "Teaches binary number systems and base conversion.");
  const observed = await runDraftTransport({ planScripts: [planPayload(null)], lookupsRun: 2, pool: [book] });
  assert.equal(observed.transport, "malformed");
  const structure = planTemplate();
  const schedules = buildScheduledBlocks({ plan: DRAFT_ROWS }, structure);
  const outcome = await runPlanner({ rows: DRAFT_ROWS, schedules, store: retainedStore({ draft: [book] }),
    resolved: { bindings: { plan: new Map() }, declared: { plan: new Set() } }, annotationTransport: observed.transport });
  assert.equal(outcome.judged.length, 0, "an unreadable payload launches no review");
  assert.equal(outcome.searches.length, 0, "and no discovery");
  assert.deepEqual([...new Set(outcome.mappings.flatMap(mapping => mapping.gaps).map(gap => gap.reason))], ["annotation_transport_missing"]);
  const empty = await runPlanner({ rows: DRAFT_ROWS, schedules, store: retainedStore({ draft: [book] }),
    resolved: { bindings: { plan: new Map() }, declared: { plan: new Set() } }, annotationTransport: "ok" });
  assert.deepEqual([...new Set(empty.mappings.flatMap(mapping => mapping.gaps).map(gap => gap.reason))], ["no_proposal"],
    "the same rows with a valid-but-empty proposal set report a different state");
  assert.equal(empty.judged.length, 0, "and it is not repaired either");
});

// ---------------------------------------------------------------------------
// F. One oversized request, attempted once, with the provider's reason kept.
// ---------------------------------------------------------------------------

const CONTEXT_LIMIT_BODY = JSON.stringify({ error: {
  message: "Input exceeds maximum input tokens for openai-compatible-chat/deepseek-v3.1: estimated 224083 input tokens, max input 163840. Reduce the prompt or route to a model with a larger input limit.",
  type: "invalid_request_error", code: "context_length_exceeded" } });

/**
 * Run the real generateOnce and the real retry ladder against an injected
 * provider: the fake exists only where a network call would, and it mirrors
 * what the SDK does for a rejected stream - report the cause on the stream,
 * then fail the aggregated promises with its generic no-output error.
 */
async function withInjectedProvider(providerError, run) {
  const originalLoad = Module._load;
  const attempts = [];
  const controller = new AbortController();
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === llmCallPath && request === "ai") {
      return {
        stepCountIs: () => () => false,
        streamText: options => {
          attempts.push({ promptLength: String(options.prompt ?? "").length });
          // The busy ladder would sleep for its full backoff here; stopping it
          // after the first retry still proves the retry path was entered.
          if (attempts.length > 1) controller.abort(new Error("fixture: stop the busy ladder"));
          // Same order as the SDK: the stream reports its error part, and only
          // then do the aggregated promises fail with the generic no-output
          // error that users were shown.
          options.onError?.({ error: providerError });
          return { text: Promise.reject(new Error("No output generated. Check the stream for errors.")),
            steps: Promise.resolve([]), usage: Promise.resolve(null), finishReason: Promise.resolve("error") };
        },
      };
    }
    if (parent?.filename === llmCallPath && request === "../../../shared/lib/llm-client") {
      return { getVercelModel: () => ({}) };
    }
    if (parent?.filename === llmCallPath && request === "../references") return { MAX_BOOK_SEARCHES: 5 };
    if (parent?.filename === llmCallPath && request === "./atomic-tool-stream") return { atomicToolStream: model => model };
    return originalLoad.call(this, request, parent, ...args);
  };
  try {
    delete require.cache[llmCallPath];
    const llmCall = require(llmCallPath);
    return await run({ llmCall, attempts, controller });
  } finally {
    Module._load = originalLoad;
    delete require.cache[llmCallPath];
  }
}

function providerRejection(message, extra = {}) {
  const error = new Error(message);
  error.name = "APICallError";
  error.statusCode = 400;
  return Object.assign(error, extra);
}

const OVERSIZED_PROMPT = `${"CONFIDENTIAL-COURSE-DESCRIPTION"}${"x".repeat(200_000)}`;
const PLAIN_CALL = { systemPrompt: "system", syllabusPrompt: OVERSIZED_PROMPT,
  zodSchema: z.object({ plan: z.array(z.unknown()) }), structure: undefined, schemaOptions: { mode: "segment", includeKeys: ["plan"] }, tools: {} };

test("an oversized request is attempted once and keeps the provider's reason", async () => {
  const nested = providerRejection("Bad Request", { responseBody: CONTEXT_LIMIT_BODY });
  let failure = null;
  const seen = await withInjectedProvider(nested, async ({ llmCall, attempts }) => {
    try {
      await llmCall.generateChunkWithRetry({ ...PLAIN_CALL, structure: planTemplate(), llmModel: {} });
    } catch (error) { failure = error; }
    return attempts;
  });
  assert.equal(seen.length, 1, `the identical oversized payload must not be re-sent, got ${seen.length} attempt(s)`);
  assert.equal(failure.reasonCode, "AI_CONTEXT_LIMIT", "the ladder stops on a permanent request error");
  assert.match(failure.message, /context limit/i, "the user-facing message names the real cause, not 'No output generated'");
  assert.equal(String(failure.message).includes("CONFIDENTIAL"), false, "the message carries no prompt content");
  assert.equal(JSON.stringify({ message: failure.message }).includes(CONTEXT_LIMIT_BODY.slice(0, 40)), false, "nor the raw provider body");
  assert.ok(failure.cause, "the provider's own rejection is preserved underneath");
  assert.equal(isTransientProviderError(failure), false, "and it is not classified as something worth backing off for");
});

test("a busy provider keeps its existing retry ladder and its real reason", async () => {
  const busy = providerRejection("Too Many Requests", { statusCode: 429 });
  let failure = null;
  const observed = await withInjectedProvider(busy, async ({ llmCall, attempts, controller }) => {
    try {
      await llmCall.generateChunkWithRetry({ ...PLAIN_CALL, structure: planTemplate(), llmModel: {}, signal: controller.signal });
    } catch (error) { failure = error; }
    return { attempts, controller };
  });
  assert.equal(observed.controller.signal.aborted, true, "the fixture stopped the ladder deliberately");
  assert.equal(observed.attempts.length, 2, "the busy path re-attempted, as it did before this change");
  assert.equal(failure.reasonCode, undefined, "a transient rejection is not relabelled as permanent");
  assert.equal(isTransientProviderError(busy), true, "and the provider's own rejection stays classifiable as busy");
});
