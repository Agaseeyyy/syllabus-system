"use strict";

// OFFLINE AGENT-AUTHORED INTEGRATION REPLAY - not a live provider test.
//
// An agent wrote the model, tool and reviewer responses below from the retained
// sample findings and synthetic catalog records, and injects them at the external
// boundaries only: the model call, the catalog/database, and the prompt and
// schema transport. Everything internal really runs: draft annotation
// resolution, row identity, buildScheduledBlocks, canonical topic requirements,
// the component assessor, decision cache and assessment scheduler, the assisted
// review and repair rounds, source selection and quotas, citation rendering,
// mapping validation, the additional-reference view, the detailed plan view and
// the validation-only finalizer.
//
// The boundary hooks are installed BEFORE any project module loads. A module
// cached with the real database at import time bypasses every later hook, and
// the network guard below caught exactly that on a first attempt.
//
// Semantic verdicts here are the agent's. They are evidence of orchestration and
// contract behaviour only - never of model accuracy, and never of paid-run speed.

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");
const net = require("node:net");
const tls = require("node:tls");
const { z } = require("zod");

// --- hard offline guard -----------------------------------------------------
const violations = [];
net.Socket.prototype.connect = function () { violations.push("net.Socket.connect"); throw new Error("network blocked in replay"); };
tls.connect = function () { violations.push("tls.connect"); throw new Error("network blocked in replay"); };
global.fetch = function () { violations.push("fetch"); return Promise.reject(new Error("network blocked in replay")); };

// --- mutable per-scenario boundary state ------------------------------------
const boundary = { counts: null, searches: null, queries: null, rows: null, annotations: null, phase: "draft",
  additionalKeys: ["bibliography"], additionalSelection: [] };
const persistence = { reads: 0 };
const LIBRARY = {};
const relations = {};

const COURSE = { title: "Methods of Research in Computing", courseCode: "ITA-315",
  description: "Research processes, design and ethics for computing investigations." };
const PATH_STATUSES = { title: "completed", vector: "completed", description: "completed", contents: "completed",
  subjects: "completed", chunks: "completed" };

function decide(phrase, evidence) {
  const relation = relations[phrase] ?? "none";
  const text = String(evidence ?? "").toLowerCase();
  // Week scope collapses a scheduled block into one assessed unit. The
  // compound phrase counts as named when every authored conjunct appears in
  // the excerpt, not only when the exact joined phrase does.
  const units = String(phrase).split(/;\s*|\s+and\s+/i).map(unit => unit.trim().toLowerCase()).filter(Boolean);
  const namesIt = text.includes(String(phrase).toLowerCase()) || (units.length > 1 && units.every(unit => text.includes(unit)));
  if (relation === "full_component" && namesIt) {
    return { verdict: "supported", quote: phrase, sameInstructionalMeaning: true, substantiveCoverage: true,
      coverageRelation: "full_component", reason: "The record teaches the required subject and task." };
  }
  if (relation === "partial_component" && namesIt) {
    return { verdict: "unsupported", sameInstructionalMeaning: true, substantiveCoverage: true,
      coverageRelation: "partial_component", reason: "Names the subject but stops short of the required task." };
  }
  return { verdict: "unsupported", sameInstructionalMeaning: relation !== "none", substantiveCoverage: relation !== "none",
    coverageRelation: relation, reason: "The record does not teach the required task." };
}

function bibliographyId(entry) {
  return entry.sourceUrls.find(url => /biblionumber=\d+/.test(url))?.match(/biblionumber=(\d+)/)?.[1];
}

const globalStubs = {
  llmClient: { setTtfbTimeoutOverride: () => {} },
  prompts: { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "",
    pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
  outputQuality: { activeLoopsFor: () => [], findRowDefects: () => [], findRubricStructureErrors: () => [], buildQualityFeedback: () => "" },
  db: { prisma: {
    // The internal path legitimately asks for author rows on retained records.
    // That read is answered here, so the offline claim rests on the network
    // guard and the read counter, not on pretending no read was attempted.
    book: { findMany: async ({ where } = {}) => { persistence.reads++; return (where?.id?.in ?? []).map(id => LIBRARY[id]).filter(Boolean); },
      findUnique: async ({ where } = {}) => { persistence.reads++; return LIBRARY[where?.id] ?? null; } },
    course: { findUnique: async () => { persistence.reads++; throw new Error("replay must not read course records"); } },
  } },
  bookLookup: {
    classifyProvenance: (...args) => realClassifyProvenance(...args),
    embedOne: async () => null,
    // The draft stage's own searches really execute here; anything after the
    // draft is a fallthrough into the removed broad sweep and must fail.
    discoverCandidates: async (query, options = {}) => {
      const counts = boundary.counts;
      if (boundary.phase === "draft") {
        counts.searchesExecuted++;
        const candidates = boundary.searches[query] ?? [];
        return { candidates: candidates.map(entry => ({ ...entry, similarity: 0.9 })),
          chunksByBookId: new Map(), status: { ...PATH_STATUSES } };
      }
      counts.discovery++;
      // The happy path issues no discovery at all. The bounded rescue chain is
      // the exception, and its two phases have separate caps: week-gap uses the
      // shortlist pool, while the relaxed second pass widens it to 20.
      if ((options.limitPerPool ?? 0) >= 20) counts.relaxedDiscovery++;
      else counts.weekGapDiscovery++;
      throw new Error(`unexpected planner-side discovery during assisted replay: ${query}`);
    },
    findBooksByVectorSimilarity: async () => {
      if (boundary.phase === "draft") { boundary.counts.searchesExecuted++; return []; }
      boundary.counts.discovery++;
      throw new Error("unexpected planner-side vector search during assisted replay");
    },
    resolveCatalogCandidates: async ({ bookIds = [], citationIds = [], citationTexts = [] }) => {
      const all = Object.values(LIBRARY);
      const byId = new Map(all.map(entry => [entry.id, entry]));
      const byCitation = new Map(all.map(entry => [`b:${bibliographyId(entry)}`, entry]));
      return [...new Set([
        ...bookIds.map(id => byId.get(id)),
        ...citationIds.map(id => byCitation.get(id)),
        ...citationTexts.map(text => all.find(entry => String(text).includes(entry.title))),
      ].filter(Boolean))];
    },
  },
  llm: {
    generateChunkWithRetry: async options => {
      const counts = boundary.counts;
      counts.modelRequests++;
      const key = options.schemaOptions.includeKeys[0];
      // The detail stage is recognisable by the request-local block key the
      // pipeline adds to its row schema, and must answer with that shape.
      if (options.zodSchema?.shape?.[key]?.element?.shape?._blockKey) {
        return { [key]: boundary.rows.map((entry, index) => ({ _blockKey: `block_${index + 1}`, activities: `Guided work for ${entry.week}` })) };
      }
      if (key === "plan") {
        counts.prompts?.push(options.syllabusPrompt);
        // The agent-authored model turn really calls the offered tool, so the
        // real search-budget counter and the real retention path run.
        for (const query of boundary.queries) {
          counts.toolInvocations++;
          await options.tools.lookupBook.execute({ query });
        }
        // From here on the request is in citation territory: no search allowed.
        boundary.phase = "citation";
        return { plan: structuredClone(boundary.rows), scheduledContentAnnotations: structuredClone(boundary.annotations) };
      }
      if (key === "outline") return { outline: boundary.rows.map(entry => ({ week: entry.week, topic: entry.topic })) };
      if (key === "objectives") return { objectives: [{ outcome: boundary.courseOutcomeText ?? "" }] };
      return { [key]: "" };
    },
    generateOnce: async options => {
      const counts = boundary.counts;
      let cases;
      try { cases = JSON.parse(options.syllabusPrompt).cases ?? []; } catch { cases = []; }
      if (!cases.length) {
        if (options.zodSchema?.shape?.eligibleIds) {
          // Course-relevance screening for the search results.
          counts.relevanceCalls++;
          const offered = JSON.parse(options.syllabusPrompt).books ?? [];
          return { eligibleIds: offered.map((_, index) => index) };
        }
        // An additional-reference view is a selection call, not a review call.
        if (options.zodSchema?.shape?.selections) {
          counts.viewSelections++;
          return { selections: boundary.additionalKeys.map(key => ({ key, bookIds: boundary.additionalSelection })) };
        }
        return {};
      }
      counts.reviewerCalls++;
      counts.log.push("reviewer");
      return { decisions: cases.map(item => ({ id: item.id, ...decide(item.topic, item.evidence) })) };
    },
  },
};

const boundaryPaths = new Map([
  [require.resolve("../src/modules/ai/llm/llm-call"), "llm"],
  [require.resolve("../src/shared/lib/db"), "db"],
  [require.resolve("../src/modules/book-lookup"), "bookLookup"],
  [require.resolve("../src/modules/ai/llm/prompts"), "prompts"],
  [require.resolve("../src/modules/ai/generation/output-quality"), "outputQuality"],
  [require.resolve("../src/shared/lib/llm-client"), "llmClient"],
]);

const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
const referencesPath = require.resolve("../src/modules/ai/references");
const templatesPath = require.resolve("../src/modules/templates");
const originalLoad = Module._load;
let referencesStub = null;
let templatesStub = null;
Module._load = function (request, parent, ...args) {
  let resolved = null;
  if ((request.startsWith(".") || request.startsWith("/")) && parent?.filename) {
    try { resolved = require.resolve(request, { paths: [path.dirname(parent.filename)] }); } catch { resolved = null; }
  }
  // Model, database and catalog boundaries are global: no module may reach a
  // real one, whatever the caller.
  const name = resolved && boundaryPaths.get(resolved);
  if (name && globalStubs[name]) return globalStubs[name];
  // The lookup tool and the schema transport are replaced for the generator
  // only, so the rest of the module graph stays real.
  if (parent?.filename === generationPath && resolved === referencesPath) return referencesStub;
  if (parent?.filename === generationPath && resolved === templatesPath) return templatesStub;
  return originalLoad.call(this, request, parent, ...args);
};

// --- now, and only now, load the real project graph -------------------------
const realReferences = require("../src/modules/ai/references");
const realTemplates = require("../src/modules/templates");
const realClassifyProvenance = require("../src/modules/book-lookup/utils/evidence-provenance").classifyProvenance;
const { validateRowMapping } = require("../src/modules/ai/references/topic-citation-bindings");
const { stripRowReferenceMetadata } = require("../src/modules/ai/generation/reference-postprocess");
const { catalogRefId } = require("../src/modules/ai/references/catalog-format");
const { createCatalogEvidenceStore } = require("../src/modules/ai/references/catalog-evidence-store");
const { createCitationAssessmentRun } = require("../src/modules/ai/references/citation-assessment-run");
const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const POLICY_REQUEST = defaultCitationRequest();

// The real lookup tool is used unchanged, so its search allowance,
// retention and formatting are part of what the replay proves.
referencesStub = { ...realReferences };
templatesStub = { ...realTemplates,
  buildZodSchema: structure => z.object({
    ...Object.fromEntries((structure.loops ?? []).map(loop => [loop.name,
      z.array(z.object(Object.fromEntries(loop.fields.map(entry => [entry.name, z.any()]))))])),
    ...Object.fromEntries((structure.variables ?? []).map(variable => [variable.name, z.any()])),
  }),
  buildJsonShapeGuide: () => "" };

function record(id, title, description, biblio) {
  const entry = { id, title, subtitle: null, description, publishYear: 2023, publisher: "Academic Press",
    isbn10: null, isbn13: null, sourceTags: ["CSPC_LIBRARY"],
    sourceUrls: [`https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=${biblio}`],
    rawData: { tableOfContents: [] }, authors: [{ name: "Credited Author" }] };
  LIBRARY[id] = entry;
  return entry;
}

// Distinct catalogue identities: records sharing one biblionumber collide as
// aliases, which is real behaviour worth keeping out of the way of the point.
// Each description really contains the requirement it is meant to establish, so
// a "full_component" verdict is a claim about the fixture, not a verdict twisted
// to make an assertion pass.
const ETHICS = record("ethics", "Research Ethics and Responsible AI",
  "Teaches research ethics, academic integrity, gender responsiveness and Responsible AI in computing research.", 101);
const METHODS = record("methods", "Research Design", "Covers quantitative and qualitative designs for a computing study.", 102);
const MEASUREMENT = record("measurement", "Statistical Measurement", "Covers measurement scales and descriptive summaries only.", 103);
const NETWORKING = record("networking", "Computer Networking", "Teaches Network configuration, IP addressing and DNS.", 104);
const LITERATURE = record("literature", "The Literature Review", "Teaches searching, screening, synthesis and citation management.", 105);
const EDITION_A = record("edition-a", "Operating Systems, 1st edition", "Covers boot loaders.", 77);
const EDITION_B = record("edition-b", "Operating Systems, 2nd edition", "Covers print spooling.", 77);

// The agent's reviewer, per component phrase.
Object.assign(relations, {
  "Research ethics": "full_component",
  "academic integrity": "full_component",
  "gender responsiveness": "partial_component",
  // Week scope assesses the whole scheduled block as one unit, so the
  // compound orientation line also needs its fixture relation.
  "Research ethics and gender responsiveness": "partial_component",
  "Responsible AI": "full_component",
  "Quantitative and qualitative designs": "full_component",
  "Descriptive and inferential statistics": "related_only",
  "Network configuration": "full_component",
});

const column = (name, role) => ({ name, valueSource: "user", semantic: { role, confirmed: true } });

function replayStructure({ additional = false, withOutcomes = false } = {}) {
  return {
    variables: [{ name: "bibliography", valueSource: "user", resourceContent: "references",
      referencePurpose: additional ? "additional" : "bibliography", semantic: { role: "references", confirmed: true } }],
    sectionOrder: withOutcomes ? ["bibliography", "objectives", "plan", "outline"] : ["bibliography", "plan", "outline"],
    loops: [
      ...(withOutcomes ? [{ name: "objectives", valueSource: "user", minRows: 1, semantic: { role: "course_outcomes", confirmed: true },
        fields: [column("outcome", "learning_outcome")] }] : []),
      { name: "plan", valueSource: "user", minRows: 1, semantic: { role: "learning_plan", confirmed: true },
        fields: [column("week", "week_range"), column("topic", "learning_content"), column("outcome", "generic"),
          column("activities", "learning_activity"), column("assessment", "generic"), column("refs", "references"),
          column("hours", "generic")] },
      { name: "outline", valueSource: "user", minRows: 1, semantic: { role: "course_outline", confirmed: true },
        fields: [column("week", "week_range"), column("topic", "learning_content")] },
    ],
  };
}

/**
 * One coordinated full generation with the model, catalog and database supplied
 * by this file. `counts.log` interleaves reviewer calls and pipeline events so
 * the ordering claim - nothing judged during finalization - is proven.
 */
async function replay({ rows, annotations, searches, queries, additional = false, additionalSelection = [], maxCalls = 32,
  courseOutcomeText = null, planningWeeks = null }) {
  const counts = { toolInvocations: 0, searchesExecuted: 0, discovery: 0, weekGapDiscovery: 0, relaxedDiscovery: 0,
    relevanceCalls: 0, modelRequests: 0, draftTurns: 0, reviewerCalls: 0, viewSelections: 0, log: [], prompts: [] };
  Object.assign(boundary, { counts, searches, queries, rows, annotations, additionalSelection, phase: "draft", courseOutcomeText });
  const before = persistence.reads;
  const citationPlans = new Map();
  try {
    delete require.cache[generationPath];
    const { generateFullChunked } = require(generationPath);
    const result = await generateFullChunked({
      llmModel: {}, structure: replayStructure({ additional, withOutcomes: courseOutcomeText !== null }), schemaOptions: {}, contextSections: {}, lockedFields: {},
      basePromptArgs: { courseTitle: COURSE.title, courseCode: COURSE.courseCode, courseDescription: COURSE.description,
        currentContents: {}, instruction: "", citationRequest: POLICY_REQUEST,
        ...(planningWeeks ? { planningContext: { weeks: planningWeeks, yearLevel: 1 } } : {}) },
      tools: { lookupBook: {} },
      lookupSubject: { title: COURSE.title, code: COURSE.courseCode, description: COURSE.description },
      lookupBudget: { count: 0 }, contextReadKeysByKey: {}, catalogEvidence: createCatalogEvidenceStore(), citationPlans,
      assessmentRun: createCitationAssessmentRun({ maxCalls }),
      onEvent: type => counts.log.push(`event:${type}`),
    });
    return { result, counts, citationPlans,
      planMappings: result.plan.map(entry => entry.referenceMapping).filter(Boolean),
      stats: citationPlans.get("plan")?.summary?.searchStats ?? {},
      databaseReads: persistence.reads - before };
  } finally {
    boundary.counts = null;
  }
}

const block = (week, items, outcome = "Explain the required treatment.") =>
  ({ week, topic: `<ul>${items.map(item => `<li>${item}</li>`).join("")}</ul>`, outcome, activities: "", assessment: "",
    refs: "", hours: "5 hours" });

// A term-shaped schedule: mixed orientation first, a correctly proposed method
// block, one block nothing supports, one wrong proposal the repair must replace
// from retained records, and an administrative CARE row.
const TERM = [
  block("Weeks 1-2", ["Research ethics and gender responsiveness"]),
  block("Weeks 3-4", ["Quantitative and qualitative designs"]),
  block("Weeks 5-6", ["Descriptive and inferential statistics"]),
  block("Weeks 7-8", ["Network configuration"]),
  { week: "Week 9", topic: "<p>CARE WEEK</p>", outcome: "", activities: "", assessment: "", refs: "", hours: "5 hours" },
];

const TERM_ANNOTATIONS = [
  { planKey: "plan", blockKey: "Weeks 1-2", items: [
    { text: "Research ethics and gender responsiveness", purpose: "academic_instruction", sourceIds: [catalogRefId(ETHICS)] }] },
  { planKey: "plan", blockKey: "Weeks 3-4", items: [
    { text: "Quantitative and qualitative designs", purpose: "academic_instruction", sourceIds: [catalogRefId(METHODS)] }] },
  { planKey: "plan", blockKey: "Weeks 5-6", items: [
    { text: "Descriptive and inferential statistics", purpose: "academic_instruction", sourceIds: [catalogRefId(MEASUREMENT)] }] },
  { planKey: "plan", blockKey: "Weeks 7-8", items: [
    // The draft bound the literature review to a networking week: a wrong
    // proposal, not a gap.
    { text: "Network configuration", purpose: "academic_instruction", sourceIds: [catalogRefId(LITERATURE)] }] },
  { planKey: "plan", blockKey: "Week 9", items: [
    { text: "CARE WEEK", purpose: "institutional_administrative", sourceIds: ["CSPC Student Handbook"] }] },
];

const TERM_SEARCHES = { ethics: [ETHICS], design: [METHODS], statistics: [MEASUREMENT], networking: [NETWORKING], literature: [LITERATURE] };

test("replay: a coordinated full generation runs the assisted path end to end", async t => {
  const { result, counts, planMappings, stats, databaseReads } = await replay({
    rows: TERM, annotations: TERM_ANNOTATIONS, searches: TERM_SEARCHES, queries: Object.keys(TERM_SEARCHES) });

  assert.equal(result.plan.length, 5);
  const visibleColumns = ["activities", "assessment", "hours", "outcome", "refs", "topic", "week"];
  assert.deepEqual(Object.keys(result.plan[0]).filter(name => !name.startsWith("_") && !["referenceMapping", "citationDiagnostics"].includes(name)).sort(),
    visibleColumns, "the visible seven-column plan is unchanged");
  assert.equal(Object.hasOwn(result.plan[0], "citationDiagnostics"), true,
    "the detailed working row still carries the server-owned citation diagnostics");
  const savedPlan = stripRowReferenceMetadata(result.plan);
  for (const entry of savedPlan) {
    assert.deepEqual(Object.keys(entry).filter(name => !name.startsWith("_")).sort(),
      visibleColumns,
      "only the seven user-visible columns are proposed for saving");
    assert.equal(Object.hasOwn(entry, "citationDiagnostics"), false,
      "server-owned citation diagnostics are never part of saved schema/content");
  }
  assert.equal(Object.hasOwn(result, "scheduledContentAnnotations"), false, "the internal half of the draft never reaches the document");
  assert.equal(result.plan[0].activities, "Guided work for Weeks 1-2", "the detail view really rendered from the canonical blocks");

  // Mixed orientation kept its academic items; the CARE row is institutional.
  const orientation = planMappings.find(mapping => mapping.topics[0].text === "Research ethics and gender responsiveness");
  // Week scope collapses the scheduled block into one assessed unit, so the
  // authored line is not split into independently required components.
  assert.deepEqual(orientation.topics[0].components.map(component => component.phrase),
    ["Research ethics and gender responsiveness"]);
  assert.equal(planMappings.length, 4, "the administrative CARE row earns no citation mapping and no invented book");
  assert.equal(result.plan[4].refs, "", "the CARE row ships no citation");

  // Frozen program survived review and repair.
  assert.deepEqual(result.plan.map(entry => entry.week), TERM.map(entry => entry.week));
  assert.deepEqual(result.plan.map(entry => entry.topic), TERM.map(entry => entry.topic));
  assert.deepEqual(result.plan.map(entry => entry.outcome), TERM.map(entry => entry.outcome));
  for (const mapping of planMappings) assert.ok(validateRowMapping(mapping).ok, "every produced mapping satisfies the citation contract");

  // Suitability and coverage stay distinct for the week unit: the retained
  // record is a suitable partial reading, so it is recommended but not cited
  // and the uncovered requirement stays explicit.
  assert.equal(orientation.status, "unsupported");
  assert.deepEqual(orientation.assignments, [], "a partial week earns no coverage assignment");
  assert.deepEqual(orientation.gaps.map(gap => gap.phrase), ["Research ethics and gender responsiveness"]);
  assert.equal(orientation.suitableReadings.length, 1);
  assert.equal(orientation.suitableReadings[0].verdict, "suitable_reading");
  assert.equal(orientation.suitableReadings[0].phrase, "Research ethics and gender responsiveness");
  assert.ok(orientation.suitableReadings[0].reason.includes("stops short"), "the reviewer's bounded explanation survives");
  assert.equal(orientation.sources.length, 0, "a suitable reading is not added to the cited sources");

  // The wrong proposal was replaced from records this request already retained.
  const networking = planMappings.find(mapping => mapping.topics[0].text === "Network configuration");
  assert.equal(networking.repairRound, 1, "the failed binding went through the one targeted repair round");
  assert.deepEqual(networking.sources.map(source => source.bookId), ["networking"],
    "the retained record that teaches it was credited, not the proposed one");
  assert.equal(networking.status, "complete");

  // Nothing supports the statistics block, so it is reported rather than padded.
  const statistics = planMappings.find(mapping => mapping.topics[0].text === "Descriptive and inferential statistics");
  assert.equal(statistics.sources.length, 0, "a related-only record is not cited");
  assert.deepEqual(statistics.suitableReadings.map(reading => reading.verdict), ["not_suitable"]);
  assert.deepEqual(statistics.gaps.map(gap => gap.phrase), ["Descriptive and inferential statistics"]);

  // The broad sweep is gone. The only post-draft searches are the bounded
  // rescue rounds for the two weeks that stayed empty, each with its own cap.
  assert.ok(counts.weekGapDiscovery <= 3, `week-gap discovery is bounded, got ${counts.weekGapDiscovery}`);
  assert.ok(counts.relaxedDiscovery <= 8, `relaxed second-pass discovery is bounded, got ${counts.relaxedDiscovery}`);
  assert.equal(counts.discovery, counts.weekGapDiscovery + counts.relaxedDiscovery,
    "every rescue discovery belongs to exactly one bounded phase");
  assert.equal(counts.toolInvocations, 5, "the draft stage invoked the lookup tool five times");
  assert.equal(counts.searchesExecuted, 5, "each invocation inside the allowance executed one catalog search");
  assert.ok(databaseReads >= 1, `the replay expected its stubbed database reads, got ${databaseReads}`);
  assert.deepEqual(violations, [], `the replay reached the network: ${violations.join(", ")}`);
  assert.ok(counts.log.lastIndexOf("event:citation_plan") > counts.log.lastIndexOf("reviewer"),
    "finalization made no model call after the citation plan was established");

  t.diagnostic(`REPLAY full generation: draft/detail model requests=${counts.modelRequests}, tool invocations=${counts.toolInvocations}, executed searches=${counts.searchesExecuted}, relevance model calls=${counts.relevanceCalls}, `
    + `discovery=${counts.discovery}, reviewer calls=${counts.reviewerCalls}, reviewed pairs=${stats.proposedCandidates + stats.repairCandidates} `
    + `(proposed ${stats.proposedCandidates}, repair ${stats.repairCandidates}), repairs=${planMappings.filter(m => m.repairRound === 1).length}, `
    + `db reads=${databaseReads}`);
});

test("replay: identical content in two weeks is two items with two proposals", async t => {
  const rows = [block("Weeks 1-2", ["Network configuration"]), block("Weeks 3-4", ["Network configuration"])];
  const { planMappings, counts } = await replay({
    rows,
    annotations: [
      { planKey: "plan", blockKey: "Weeks 1-2", items: [{ text: "Network configuration", purpose: "academic_instruction", sourceIds: [catalogRefId(LITERATURE)] }] },
      { planKey: "plan", blockKey: "Weeks 3-4", items: [{ text: "Network configuration", purpose: "academic_instruction", sourceIds: [catalogRefId(METHODS)] }] },
    ],
    searches: { pool: [NETWORKING, LITERATURE, METHODS] }, queries: ["pool"] });
  assert.equal(planMappings.length, 2);
  assert.notEqual(planMappings[0].rowId, planMappings[1].rowId, "identical text is two rows with two identities");
  assert.deepEqual(planMappings.map(mapping => mapping.gaps.length), [0, 0]);
  assert.deepEqual(planMappings.map(mapping => mapping.sources.map(source => source.bookId)), [["networking"], ["networking"]],
    "each row started from its own proposal and both were repaired from the shared pool");
  assert.equal(counts.discovery, 0);
  t.diagnostic(`REPLAY repeated content: reviewer calls=${counts.reviewerCalls}, discovery=${counts.discovery}`);
});

test("replay: no successful lookup leaves honest gaps and never relaunches discovery", async t => {
  const rows = [block("Weeks 1-2", ["Network configuration"])];
  const { result, planMappings, counts } = await replay({
    rows,
    annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
      { text: "Network configuration", purpose: "academic_instruction", sourceIds: [] }] }],
    searches: {}, queries: ["nothing-found"] });
  assert.equal(counts.toolInvocations, 1, "the draft invoked one search");
  assert.equal(counts.searchesExecuted, 1, "and that search really executed and came back empty");
  assert.equal(counts.discovery, 0, "an empty pool must not fall through into the old sweep");
  assert.equal(result.plan[0].topic, rows[0].topic, "the lesson survives the missing evidence");
  assert.equal(planMappings[0].status, "unavailable", "no evidence proves nothing about the catalog");
  assert.deepEqual(planMappings[0].gaps.map(gap => gap.reason), ["no_usable_candidates"]);
  assert.equal(counts.reviewerCalls, 0, "nothing was reviewed because nothing was retained");
  t.diagnostic(`REPLAY empty pool: tool invocations=${counts.toolInvocations}, executed searches=${counts.searchesExecuted}, `
    + "planner-side discovery=0, reviewer calls=0, 1 explicit gap");
});

test("replay: an alias shared by two editions and an invented handle both fail closed", async t => {
  const rows = [block("Weeks 1-2", ["Network configuration"])];
  const { planMappings, counts, stats } = await replay({
    rows,
    annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [{ text: "Network configuration", purpose: "academic_instruction",
      sourceIds: [`b:${bibliographyId(EDITION_A)}`, "B00000000000000000000000000000000000000000000000000000000000dead"] }] }],
    searches: { os: [EDITION_A, EDITION_B], networking: [NETWORKING] }, queries: ["os", "networking"] });
  const mapping = planMappings[0];
  assert.deepEqual(mapping.sources.map(source => source.bookId), ["networking"],
    "no edition was chosen by retrieval order; the retained record that teaches it was");
  assert.equal(mapping.repairRound, 1, "the refused proposal left the component to the one bounded repair round");
  assert.equal(counts.discovery, 0);
  assert.equal(stats.proposedCandidates, 0, "a refused handle earns no proposal review");
  assert.equal(counts.log.filter(entry => entry === "event:citation_proposals").length, 1,
    "the run reported the refused identifiers");
  t.diagnostic(`REPLAY refused handles: proposed=${stats.proposedCandidates}, repair=${stats.repairCandidates}, discovery=${counts.discovery}`);
});

test("replay: an exhausted allowance is reported as unassessed, never as a refusal", async t => {
  const rows = [block("Weeks 1-2", ["Network configuration"]), block("Weeks 3-4", ["Quantitative and qualitative designs"])];
  const { planMappings, counts, stats } = await replay({
    rows,
    annotations: [
      { planKey: "plan", blockKey: "Weeks 1-2", items: [{ text: "Network configuration", purpose: "academic_instruction", sourceIds: [catalogRefId(NETWORKING)] }] },
      { planKey: "plan", blockKey: "Weeks 3-4", items: [{ text: "Quantitative and qualitative designs", purpose: "academic_instruction", sourceIds: [catalogRefId(METHODS)] }] },
    ],
    searches: { pool: [NETWORKING, METHODS] }, queries: ["pool"], maxCalls: 0 });
  assert.equal(counts.reviewerCalls, 0, "the allowance was already spent before this run");
  assert.equal(counts.discovery, 0, "exhaustion never opens a discovery request");
  for (const mapping of planMappings) {
    assert.equal(mapping.status, "unavailable", "an unassessed requirement is never called a refusal");
    assert.ok(mapping.gaps.every(gap => /budget_exhausted|search_truncated|provider_unavailable/.test(gap.reason)),
      `unexpected gap attribution: ${mapping.gaps.map(gap => gap.reason).join(", ")}`);
  }
  assert.deepEqual(planMappings.map(mapping => mapping.sources.length), [0, 0], "nothing is cited on an unmade judgment");
  t.diagnostic(`REPLAY exhausted allowance: reviewed pairs=${stats.proposedCandidates + stats.repairCandidates}, discovery=${counts.discovery}`);
});

test("replay: additional-reference membership keeps Section VI a deliberate view, not the weekly union", async t => {
  const rows = [block("Weeks 1-2", ["Network configuration"]), block("Weeks 3-4", ["Research ethics"])];
  const annotations = [
    { planKey: "plan", blockKey: "Weeks 1-2", items: [{ text: "Network configuration", purpose: "academic_instruction", sourceIds: [catalogRefId(NETWORKING)] }] },
    { planKey: "plan", blockKey: "Weeks 3-4", items: [{ text: "Research ethics", purpose: "academic_instruction", sourceIds: [catalogRefId(ETHICS)] }] },
  ];
  const chosen = await replay({
    rows, annotations, searches: { networking: [NETWORKING], ethics: [ETHICS] }, queries: ["networking", "ethics"],
    additional: true, additionalSelection: [NETWORKING.id] });
  const mapping = chosen.planMappings[0];
  assert.equal(mapping.sourceMembership, "weekly", "an all-additional reference layout keeps weekly readings independent");
  assert.equal(mapping.status, "complete");
  assert.equal(mapping.sources[0].inBibliography, false);
  assert.ok(validateRowMapping(mapping).ok);
  assert.equal(chosen.counts.discovery, 0);
  // Section VI carries only what the view deliberately selected, and both
  // weekly readings stay in the plan regardless.
  assert.deepEqual((chosen.result.bibliography.match(/biblionumber=\d+/g) ?? []), ["biblionumber=104"],
    "Section VI holds the selected work only, not the union of weekly citations");
  assert.deepEqual(chosen.planMappings.map(entry => entry.sources.length), [1, 1]);

  // And a view that selects nothing stays empty instead of absorbing weeks.
  const declined = await replay({
    rows, annotations, searches: { networking: [NETWORKING], ethics: [ETHICS] }, queries: ["networking", "ethics"],
    additional: true, additionalSelection: [] });
  assert.equal(declined.result.bibliography, "", "no weekly reading was auto-promoted into Section VI");
  assert.deepEqual(declined.planMappings.map(entry => entry.status), ["complete", "complete"]);

  t.diagnostic(`REPLAY additional references: view selection calls=${chosen.counts.viewSelections}/${declined.counts.viewSelections}, `
    + `reviewer calls=${chosen.counts.reviewerCalls}, discovery=${chosen.counts.discovery}`);
});

test("replay: bibliography membership keeps the credited works and reports quota pressure honestly", async t => {
  const { result, planMappings, counts } = await replay({
    rows: TERM, annotations: TERM_ANNOTATIONS, searches: TERM_SEARCHES, queries: Object.keys(TERM_SEARCHES) });
  const lines = (result.bibliography.match(/biblionumber=\d+/g) ?? []).length;
  const constrained = planMappings.flatMap(mapping => mapping.gaps.filter(gap => gap.reason === "bibliography_constraint"));
  assert.ok(lines >= 1, `the bibliography kept the credited works, got ${lines}`);
  assert.equal(constrained.length, 0, "a term this small must not be refused bibliography membership");
  // §66: the catalog-assisted path no longer sweeps per week, but still-empty
  // weeks with no_supported_evidence get a bounded targeted discovery (≤3).
  // §113's relaxed second pass then gets its own, separately bounded follow-up
  // (≤8). The membership/quota result above must stay unchanged.
  assert.ok(counts.weekGapDiscovery <= 3, `week-gap discovery is bounded, got ${counts.weekGapDiscovery}`);
  assert.ok(counts.relaxedDiscovery <= 8, `relaxed second-pass discovery is bounded, got ${counts.relaxedDiscovery}`);
  assert.equal(counts.discovery, counts.weekGapDiscovery + counts.relaxedDiscovery,
    "every rescue discovery belongs to exactly one bounded phase");
  t.diagnostic(`REPLAY bibliography mode: distinct cited works=${lines}, membership refusals=${constrained.length}, `
    + `week-gap discovery=${counts.weekGapDiscovery}, relaxed discovery=${counts.relaxedDiscovery}`);
});

// D7: the AI anchor gate wired through generate-chunked. The outcomes loop
// is named "objectives" (role course_outcomes), so a literal-key lookup
// would miss it; COURSE.description carries no AI either.
test("replay: AI anchor lines appear in the plan prompt only when a course outcome evidences AI", async () => {
  const run = async (courseOutcomeText) => {
    const { counts } = await replay({
      rows: TERM, annotations: TERM_ANNOTATIONS, searches: TERM_SEARCHES, queries: Object.keys(TERM_SEARCHES),
      courseOutcomeText, planningWeeks: 19 });
    const planPrompt = counts.prompts.find(prompt => prompt.includes("DIMENSION ANCHOR ROWS"));
    assert.ok(planPrompt, "the plan chunk prompt carries anchor suggestions");
    return planPrompt;
  };
  const ungated = await run("Explain software workflows within organizations.");
  assert.match(ungated, /gender-responsive DLO only if its topic supports it/, "GAD suggestions stay");
  assert.doesNotMatch(ungated, /AI-assisted DLO/, "no AI evidence anywhere -> no AI anchor lines");

  const grounded = await run("Apply AI-assisted research tools to a requirements task.");
  assert.match(grounded, /AI-assisted DLO only if its topic supports it/, "AI in a generated course outcome grounds AI suggestions");
});

// Each replay and the end of the file re-assert the boundary, so a violation
// caught and swallowed inside one scenario still fails the run.
test.afterEach(() => { assert.deepEqual(violations, [], `a replay reached a real boundary: ${violations.join(", ")}`); });
test.after(() => { assert.deepEqual(violations, [], `a replay reached a real boundary: ${violations.join(", ")}`); });
