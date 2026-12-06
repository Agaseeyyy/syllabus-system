"use strict";

// §114 — unified learning-plan citation rescue chain.
// Offline fixtures: no provider, no network, no database. The catalog discovery
// boundary, the judge transport and the DB snapshot lookup are stubbed; every
// filter, evidence builder, selector, cap and gap classifier is the real code.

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
const { buildTopicRequirements } = require("../src/modules/ai/references/plan-topics");
const { citationPolicy, defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { createCitationAssessmentRun } = require("../src/modules/ai/references/citation-assessment-run");
const { planSectionReferenceCitations } = require("../src/modules/ai/generation/reference-postprocess");
const { resolveRequestStrategy } = require("../src/modules/ai/generation/request-strategy");

const COLUMNS = { weekField: "week", topicField: "topic", referencesField: "refs", careWeekField: "careWeek" };
const COURSE = { title: "Web System and Technologies 3", code: "ITEC 321", description: "Web application development." };
const PATH_STATUSES = { title: "completed", vector: "completed", description: "completed", contents: "completed", subjects: "completed", chunks: "completed" };
const POLICY = citationPolicy(defaultCitationRequest(), []);
const ENV_KEYS = ["REFERENCE_WEEK_GAP_DISCOVERY", "WEEK_GAP_MAX_WEEKS", "WEEK_GAP_TOP_K", "WEEK_GAP_TIMEOUT_MS", "WEEK_GAP_TOTAL_BUDGET_MS", "CITATION_UNIFIED_CHAIN"];

const FILL_INSTRUCTION = "Fill every empty cell in Course Outcomes and Learning Plan without changing existing content.";
const STRUCTURE = () => ({
  variables: [{ name: "references", semantic: { role: "references", confirmed: true }, referencePurpose: "additional" }],
  loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
    { name: "week", semantic: { role: "week_range", confirmed: true } },
    { name: "topic", semantic: { role: "learning_content", confirmed: true } },
    { name: "refs", semantic: { role: "references", confirmed: true } },
    { name: "care", semantic: { role: "care_week_flag", confirmed: true } },
  ] }],
});
const PLAN_ROWS = (count = 4) => Array.from({ length: count }, (_, index) => ({
  _rowId: `r${index}`,
  week: `Week ${index + 1}`,
  topic: index === count - 1 ? "Populated week" : `Empty week ${index + 1}`,
  refs: index === count - 1 ? "Duckett, Jon. 2022. PHP & MySQL. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=29320." : "",
  care: false,
}));

// ---------------------------------------------------------------------------
// A. Route flag -> postprocessor option. The §108 card's prose is not the gate;
// the fillMissing facet is. Capture the exact planner options for both routes.
// ---------------------------------------------------------------------------
async function capturePlanOptions({ instruction, fillMissingSegment = false, emptyInstructionSegment = false, rows = PLAN_ROWS(), ...extra }) {
  const structure = STRUCTURE();
  const result = { references: "", learning_plan: rows.map(row => ({ ...row })) };
  const currentContents = { references: "", learning_plan: rows };
  const cached = require.cache[plannerPath];
  const bookLookup = require("../src/modules/book-lookup");
  const originalResolver = bookLookup.resolveCatalogCandidates;
  bookLookup.resolveCatalogCandidates = async () => [];
  let captured = null;
  require.cache[plannerPath] = { id: plannerPath, filename: plannerPath, loaded: true, exports: {
    planWeeklyCitations: async (r, columns, opts) => { captured = opts; return null; },
  } };
  try {
    await planSectionReferenceCitations(result, structure, { currentContents, allowedKeys: ["learning_plan"],
      instruction, citationRequest: defaultCitationRequest(), fillMissingSegment, emptyInstructionSegment, ...extra });
    return captured;
  } finally {
    if (cached) require.cache[plannerPath] = cached;
    else delete require.cache[plannerPath];
    bookLookup.resolveCatalogCandidates = originalResolver;
  }
}

test("§114: the fill-empty prose route derives the empty-row scope and enters the unified chain", async () => {
  const opts = await capturePlanOptions({ instruction: FILL_INSTRUCTION, fillMissingSegment: true });
  assert.ok(opts, "the planner was reached");
  assert.equal(opts.citationScope, "week", "the shared week-scope judge");
  assert.equal(opts.noSelectionWeekAdd, true, "week-gap replay is enabled");
  assert.equal(opts.unifiedRescue, true, "the shared chain scales to every in-scope week");
  assert.deepEqual([...opts.writableRowIndices].sort((a, b) => a - b), [0, 1, 2],
    "only saved-empty, non-CARE rows are writable — existing citations are additive");
});

test("§114: a non-fill instructed section regeneration keeps its replacement path", async () => {
  const opts = await capturePlanOptions({ instruction: "Regenerate the learning plan section with references." });
  assert.ok(opts, "the planner was reached");
  assert.equal(opts.noSelectionWeekAdd, false);
  assert.equal(opts.unifiedRescue, false, "the proven R2 demo path is untouched");
  assert.equal(opts.writableRowIndices, undefined);
});

test("§114: the classifier carries the fill facet that ai.service reads", async () => {
  const strategy = {
    coverage: "targets", wholeDocumentEvidence: null,
    targets: [{ phrase: "Course Outcomes and Learning Plan", keys: ["course_outcomes", "learning_plan"] }],
    namedEntities: [],
    excludedKeys: [], unresolvedTargets: [], action: "edit", requestedTermWeeks: null,
    referenceActions: [], referenceSourcePolicy: "catalog_verified", existingContentPolicy: "preserve_existing",
    fillMissingRequested: true, fillMissingScope: "targets", preserveExplicit: true, confidence: 0.95, reason: "",
  };
  const verification = { approved: true, coverage: "targets", wholeDocumentEvidence: null, targetKeys: ["course_outcomes", "learning_plan"],
    excludedKeys: [], action: "edit", confidence: 0.95, reason: "" };
  const structure = { sectionOrder: ["course_outcomes", "learning_plan", "references"], variables: [], loops: [
    { name: "course_outcomes", aiConfig: { enabled: true }, semantic: { confirmed: true, role: "course_outcomes" },
      fields: [{ name: "outcome", binding: "course_outcome", semantic: { role: "course_outcome" } }] },
    { name: "learning_plan", aiConfig: { enabled: true }, semantic: { confirmed: true, role: "learning_plan" },
      fields: [{ name: "week", binding: "week_range", semantic: { role: "week_range" } },
        { name: "topic", binding: "learning_content", semantic: { role: "learning_content" } },
        { name: "refs", binding: "references", semantic: { role: "references" } },
        { name: "care", binding: "care_week_flag", semantic: { role: "care_week_flag" } }] },
    { name: "references", aiConfig: { enabled: true }, semantic: { confirmed: true, role: "references" },
      resourceContent: "references", referencePurpose: "additional", fields: [{ name: "citation", binding: "references", semantic: { role: "references" } }] },
  ] };
  const currentContents = { course_outcomes: [{ outcome: "CO1. Build a web application." }],
    learning_plan: [{ week: "Week 1", topic: "Course orientation", refs: "", care: false }], references: [] };
  const callModel = async args => String(args.systemPrompt).includes("Independently verify") ? verification : strategy;
  const result = await resolveRequestStrategy({ instruction: FILL_INSTRUCTION, mode: "segment",
    includeKeys: ["course_outcomes", "learning_plan"], currentContents, structure,
    course: { title: COURSE.title, courseCode: COURSE.code }, callModel, llmModel: {} });
  assert.equal(result.fillMissingRequested, true, "the §108 every-empty-cell prose is a fill facet");
  assert.ok(result.fillMissingKeys.includes("learning_plan"), "LP references are in the additive write set");
});

// ---------------------------------------------------------------------------
// B. Real planner, stubbed boundaries: coverage, budget ordering, events.
// ---------------------------------------------------------------------------
function book(id, query) {
  return { id, title: `Catalog source ${id}`, subtitle: null,
    description: `${query}. Detailed treatment of the named constituent concepts and methods.`,
    publishYear: 2023, publisher: "Academic Press", isbn10: null, isbn13: null,
    sourceTags: ["CSPC_LIBRARY"], sourceUrls: [`https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=${id}`],
    rawData: { tableOfContents: [`Chapter 1 — ${query}`] }, authors: [{ name: "Credited Author" }] };
}

async function runChain({ weekCount = 12, mode = "rejectAll", unifiedRescue = true, writableRowIndices = null, onEvent = null, env = {}, killSwitch = false, customRows = null, pathStatuses = PATH_STATUSES }) {
  const saved = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, env);
  if (killSwitch) process.env.CITATION_UNIFIED_CHAIN = "false";
  const searches = [];
  const originalLoad = Module._load;
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === plannerPath && request === "../../book-lookup") {
      return {
        classifyProvenance: require("../src/modules/book-lookup/utils/evidence-provenance").classifyProvenance,
        discoverCandidates: async (query, options) => {
          searches.push({ query, limitPerPool: options.limitPerPool });
          return { candidates: Array.from({ length: 5 }, (_, index) => book(`b${searches.length}_${index}`, query)),
            chunksByBookId: new Map(), status: { ...pathStatuses } };
        },
        findBooksByVectorSimilarity: async () => [],
      };
    }
    if (parent?.filename === plannerPath && request === "../../../shared/lib/db") {
      return { prisma: { book: { findMany: async ({ where }) => (where?.id?.in ?? []).map(id => ({ id, authors: [] })) } } };
    }
    return originalLoad.call(this, request, parent, ...args);
  };
  let planner;
  try {
    delete require.cache[plannerPath];
    ({ planWeeklyCitations: planner } = require(plannerPath));
  } finally { Module._load = originalLoad; }

  const rows = customRows ?? Array.from({ length: weekCount }, (_, index) => ({
    week: `Week ${index + 1}`,
    topic: `<p>Shared Topic ${index + 1}</p><ul><li>Shared Topic ${index + 1} concepts and methods</li></ul>`,
    refs: "",
  }));
  const requirements = buildTopicRequirements(rows, COLUMNS);
  const assessmentRun = createCitationAssessmentRun({});
  const callModel = async options => {
    const cases = JSON.parse(options.syllabusPrompt).cases ?? [];
    return { decisions: cases.map(item => ({
      id: item.id,
      verdict: mode === "approveAll" ? "supported" : "unsupported",
      quote: mode === "approveAll" ? String(item.evidence).slice(0, 60) : undefined,
      sameInstructionalMeaning: mode === "approveAll", substantiveCoverage: mode === "approveAll",
      coverageRelation: mode === "approveAll" ? "partial_component" : "none",
      reason: mode === "approveAll" ? "Names the shared constituent concept." : "The excerpt does not teach the required concept.",
    })) };
  };
  try {
    const outcome = await planner(rows, COLUMNS, {
      requirements, referenceText: "", renderedReferenceText: "", sourceMembership: "weekly",
      allowBibliographyAdditions: true, citationPolicy: POLICY, courseSubject: COURSE,
      assessmentRun, decisionCache: assessmentRun.decisionCache, callModel,
      citationScope: "week", noSelectionWeekAdd: true, unifiedRescue,
      ...(writableRowIndices ? { writableRowIndices } : {}),
      weekRowCount: weekCount, ...(onEvent ? { onEvent } : {}),
    });
    return { outcome, rows, searches, assessmentRun };
  } finally {
    delete require.cache[plannerPath];
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

test("§114: every in-scope week is discovered and judged before the 32-call allowance can starve it", async () => {
  const { outcome, searches, assessmentRun } = await runChain({ weekCount: 12, mode: "rejectAll" });
  assert.equal(outcome.summary.weekGapDiscovery.weeksAttempted, 12, "all twelve weeks got a discovery attempt");
  assert.equal(outcome.summary.weekGapDiscovery.skippedReason, null, "no coverage was skipped by budget or wall time");
  assert.ok(searches.length >= 12, "Discovery reached every week before any judge exhaustion");
  assert.ok(assessmentRun.stats.calls <= 32, `judge calls ${assessmentRun.stats.calls} stay inside the hard cap`);
  // A refused week reports the reviewer's honest verdict, not a sweep-path label.
  assert.ok(outcome.mappings.every(mapping => mapping.gaps.every(gap =>
    gap.reason === "no_supported_evidence" || gap.reason === "shortlist_truncated")),
    "judged-but-unsupported weeks are honestly refused, not search_truncated");
});

test("§114: a judged week with broad-sweep path truncation reports its honest verdict", async () => {
  const truncated = { ...PATH_STATUSES, title: "truncated" };
  const { outcome } = await runChain({ weekCount: 12, mode: "rejectAll", pathStatuses: truncated });
  assert.ok(outcome.mappings.every(mapping => mapping.gaps.every(gap =>
    gap.reason === "no_supported_evidence" || gap.reason === "shortlist_truncated")),
    "a path flag never overrides the reviewer's actual no-support verdict");
});

test("§114: the relaxed pass fires with the shared event vocabulary on newly-reachable routes", async () => {
  const events = [];
  const { outcome } = await runChain({ weekCount: 12, mode: "rejectAll",
    onEvent: (type, message) => events.push({ type, message }) });
  const relaxed = outcome.summary.relaxedSecondPass;
  assert.ok(relaxed && relaxed.enabled, "the §113 pass ran on the fill-style route");
  assert.equal(relaxed.weeksAttempted, 8, "bounded to eight deeper weeks");
  const relaxedEvents = events.filter(entry => entry.type === "grounding_gap" && entry.message.startsWith("Relaxed second-pass discovery for "));
  assert.equal(relaxedEvents.length, 8, "one visible event per relaxed week — no silent widening");
  assert.ok(relaxedEvents.every(entry => /additional candidate\(s\)\.$/.test(entry.message)), "existing event wording is reused byte-for-byte");
});

test("§114: the kill switch restores the §66 default three-week coverage", async () => {
  const { outcome } = await runChain({ weekCount: 12, mode: "rejectAll", killSwitch: true });
  assert.equal(outcome.summary.weekGapDiscovery.weeksAttempted, 3, "§66's three-week default is restored");
});

// ---------------------------------------------------------------------------
// C. Additivity and cap on a partially-cited fill run.
// ---------------------------------------------------------------------------
test("§114: fill-missing preserves populated cells and caps additions at three per week", async () => {
  const rows = PLAN_ROWS(4);
  const savedPopulated = rows[3].refs;
  const { outcome, rows: after, assessmentRun } = await runChain({ weekCount: 4, mode: "approveAll",
    writableRowIndices: new Set([0, 1, 2]), customRows: rows });
  assert.equal(after[3].refs, savedPopulated, "the already-cited week is byte-identical");
  assert.equal(outcome.mappings.length, 3, "only the empty weeks were planned");
  for (const mapping of outcome.mappings) {
    assert.ok(mapping.renderedCitations.length <= 3, `week ${mapping.rowIndex} respects the ≤3/week cell cap`);
    assert.equal(mapping.renderedCitations.length, 3, "the cap is actually reached from the widened pool");
  }
  assert.ok(assessmentRun.stats.calls <= 32);
});

test("§114: the §112 criteria string stays byte-identical", () => {
  const source = require("node:fs").readFileSync(require.resolve("../src/modules/ai/references/evaluate-topic-evidence"), "utf8");
  assert.match(source, /A compound week scope is judged as one unit, but a single source need not cover every listed concept/);
  assert.match(source, /Broader field adjacency is not concept overlap, and a one- or two-word discipline overlap is not a shared constituent concept\./);
});

test("§150: the full/auto postprocessor forwards instructor-selected books to the planner", async () => {
  const selected = [{ id: "selected_1" }, { id: "selected_2" }];
  const opts = await capturePlanOptions({
    instruction: "Regenerate the learning plan with references.",
    exclusiveBooks: true,
    priorityBookIds: selected.map(book => book.id),
    selectedBooks: selected,
  });
  assert.equal(opts.exclusiveBooks, true, "exclusivity reaches the planner");
  assert.deepEqual(opts.exclusiveSelectedBooks, selected, "the instructor's records are passed as a distinct option");
  assert.equal(opts.selectedBooks, undefined, "the week-add proposal-pool contract is not overloaded");
  assert.equal(opts.noSelectionWeekAdd, false, "no week-add scope on the full path");
});
