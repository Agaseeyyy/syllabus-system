"use strict";

// §66 — bounded week-gap targeted discovery (catalog-assisted path only).
// Offline fixtures: no provider, no network, no database. Only the catalog
// discovery boundary and the assessor are stubbed; every filter, evidence
// builder, selector and gap classifier is the real planner code.

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

// Quota/usage is exercised in ai-daily-quota.test.js; keep it inert here.
{
  const resolved = require.resolve("../src/modules/ai/quota");
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports: {
    admitGeneration: async () => ({ allowed: true, reserved: false, usageId: "usage-test" }),
    admissionError: () => null,
    attachUsageJob: async () => {},
    startUsage: async () => ({ id: "usage-test" }),
    finishUsage: async () => {},
    releaseQuota: async () => {},
  } };
}
const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const tls = require("node:tls");

// §69/§70 fixtures assert exact two-slot wave behavior. Pin the judge
// concurrency for this file; the new default (3) and overrides are covered in
// ai-phase1-latency.test.js.
process.env.AI_JUDGE_CONCURRENCY = "2";

const violations = [];
net.Socket.prototype.connect = function () { violations.push("net.Socket.connect"); throw new Error("network blocked in offline fixtures"); };
tls.connect = function () { violations.push("tls.connect"); throw new Error("network blocked in offline fixtures"); };
global.fetch = function () { violations.push("fetch"); return Promise.reject(new Error("network blocked in offline fixtures")); };
test.after(() => { assert.deepEqual(violations, [], `offline fixtures reached a real boundary: ${violations.join(", ")}`); });

const plannerPath = require.resolve("../src/modules/ai/references/topic-citation-planner");
const { buildTopicRequirements } = require("../src/modules/ai/references/plan-topics");
const { createCatalogEvidenceStore } = require("../src/modules/ai/references/catalog-evidence-store");
const { citationPolicy, defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { createCitationAssessmentRun } = require("../src/modules/ai/references/citation-assessment-run");
const { CATALOG_SOURCE_TAGS } = require("../src/modules/ai/references/constants");
const { liftReferenceMetadata, stripRowReferenceMetadata } = require("../src/modules/ai/generation/reference-postprocess");

const COLUMNS = { weekField: "week", topicField: "topic", referencesField: "refs", careWeekField: "careWeek" };
const COURSE = { title: "Introduction to Computing", code: "IT-101", description: "Foundations of computing." };
const PATH_STATUSES = { title: "completed", vector: "completed", description: "completed", contents: "completed", subjects: "completed", chunks: "completed" };
const POLICY = citationPolicy(defaultCitationRequest(), []);
const WEEK8 = "<p>Professional Standards, Ethics, and Societal Impact</p><ul><li>Professional codes of conduct and computing standards</li><li>Intellectual property, privacy, and responsible data use</li></ul>";
// Week scope collapses heading + bullets into this one search phrase.
const WEEK8_PHRASE = "Professional Standards, Ethics, and Societal Impact; Professional codes of conduct and computing standards; Intellectual property, privacy, and responsible data use";
const UNIQUE_PHRASE = "Underwater basket weaving of medieval manuscripts";

const ROWS = () => [
  { week: "Week 1", topic: "<p>Course Orientation</p><ul><li>VMGO and institutional policies</li></ul>", refs: "" },
  { week: "Week 8", topic: WEEK8, refs: "" },
  { week: "Week 10", topic: "<p>CARE WEEK</p><ul><li>Consultation</li></ul>", careWeek: true, refs: "" },
  { week: "Week 20", topic: "<p>Underwater basket weaving of medieval manuscripts</p>", refs: "" },
];

function book(id, title, toc, extra = {}) {
  return { id, title, subtitle: null, description: extra.description ?? "", publishYear: extra.publishYear ?? 2022,
    publisher: "Academic Press", isbn10: null, isbn13: null, sourceTags: extra.sourceTags ?? ["CSPC_LIBRARY"],
    sourceUrls: [`https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=${id}`],
    rawData: { tableOfContents: toc }, authors: [{ name: "Credited Author" }] };
}
const GENERIC = book("b_generic", "Introduction to computing", ["Computer components and basic computing concepts"]);
const ETHICS = [
  book("b_ethics1", "Ethics in information technology", ["An overview of ethics -- Computer and Internet crime -- Intellectual property -- Ethics of IT"]),
  book("b_ethics2", "Information and computer ethics", ["Introduction to information ethics and normative theories of computer ethics"]),
];
const OFFTOPIC = book("b_offtopic", "Medieval manuscript binding", ["Underwater basket weaving of medieval manuscripts"]);

function storeWith(books) {
  const store = createCatalogEvidenceStore();
  store.retain({ query: "draft", contextQuery: `${COURSE.title}. draft`, courseSubject: COURSE, citationPolicy: POLICY,
    sourceTags: CATALOG_SOURCE_TAGS, yearFloor: null,
    result: { candidates: books, chunksByBookId: new Map(), status: { ...PATH_STATUSES } } });
  return store;
}

function modelDecision(cases, mode) {
  return cases.map(item => {
    const title = String(item.bookContext ?? "");
    const evidence = String(item.evidence ?? "");
    let supported = false;
    if (mode === "rejectAll") supported = false;
    else if (mode === "approveAll") supported = true;
    else if (/ethic|intellectual property/i.test(title)) supported = /ethic|intellectual property|professional|societal/i.test(item.topic);
    return { id: item.id, verdict: supported ? "supported" : "unsupported",
      quote: evidence.slice(0, Math.min(60, evidence.length)),
      sameInstructionalMeaning: supported, substantiveCoverage: supported,
      coverageRelation: supported ? "partial_component" : "none",
      reason: supported ? "Names the required subject and treatment." : "The excerpt does not teach the required subject." };
  });
}

const ENV_KEYS = ["REFERENCE_WEEK_GAP_DISCOVERY", "WEEK_GAP_MAX_WEEKS", "WEEK_GAP_TOP_K", "WEEK_GAP_TIMEOUT_MS", "WEEK_GAP_TOTAL_BUDGET_MS", "EVIDENCE_ORACLE_ENABLED", "REFERENCE_RELAXED_SECOND_PASS"];

/**
 * Run the real catalog-assisted planner with discovery stubbed at the boundary.
 * options.env sets flags per call, exactly as production reads them.
 */
async function runPlanner({ env = {}, discovered = new Map(), discoveryDelay = 0, discoveryDelayFor = null, discoveryIntervals = null, discoveryThrows = false, mode = "default", storeBooks = [GENERIC], rows: customRows = null, onEvent = null, decide = null, assessmentRun: injectedRun = null, proposedBooks = null, dbBooks = [],
  // §77 B: model the no-selection week add - not catalog-assisted, with the
  // model's own (refusable) candidate book attached, no instructor selection.
  catalogAssisted = true, noSelectionWeekAdd = false, selectedBooks = null, exclusiveBooks = false, priorityBookIds = [] } = {}) {
  const saved = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, env);
  const searches = [];
  const originalLoad = Module._load;
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === plannerPath && request === "../../book-lookup") {
      return {
        classifyProvenance: require("../src/modules/book-lookup/utils/evidence-provenance").classifyProvenance,
        discoverCandidates: async (query, options) => {
          searches.push({ query, ...options });
          const started = performance.now();
          const interval = discoveryIntervals ? { query, started, ended: started } : null;
          if (interval) discoveryIntervals.push(interval);
          const delay = discoveryDelayFor ? discoveryDelayFor(query) : discoveryDelay;
          if (delay) await new Promise(resolve => setTimeout(resolve, delay));
          if (interval) interval.ended = performance.now();
          if (discoveryThrows) throw new Error("discovery provider unavailable");
          const candidates = discovered.get(query) ?? [];
          return { candidates, chunksByBookId: new Map(), status: { ...PATH_STATUSES } };
        },
        findBooksByVectorSimilarity: async () => [],
      };
    }
    if (parent?.filename === plannerPath && request === "../../../shared/lib/db") {
      // The snapshot store and the catalog DB are deliberately independent: a
      // model-attached proposal may resolve by id to a FULL record the request
      // never retained (the live C1 shape).
      const byId = new Map(dbBooks.map(book => [book.id, book]));
      return { prisma: { book: { findMany: async ({ where }) => (where?.id?.in ?? []).map(id => byId.get(id) ?? { id, authors: [] }) } } };
    }
    return originalLoad.call(this, request, parent, ...args);
  };
  let planner;
  try {
    delete require.cache[plannerPath];
    ({ planWeeklyCitations: planner } = require(plannerPath));
  } finally {
    Module._load = originalLoad;
  }
  const callModel = async options => {
    const cases = JSON.parse(options.syllabusPrompt).cases ?? [];
    return { decisions: decide ? await decide(cases) : modelDecision(cases, mode) };
  };
  const rows = customRows ?? ROWS();
  // buildTopicRequirements mints `_rowId` in place; the planner asserts the same
  // rows it was given, so requirements and rows must share identity.
  const requirements = buildTopicRequirements(rows, COLUMNS);
  const declared = new Set();
  const proposedBindings = new Map();
  for (const requirement of requirements) {
    for (const topic of requirement.topics) {
      declared.add(topic.annotationKey);
      proposedBindings.set(topic.annotationKey, proposedBooks ?? storeBooks);
    }
  }
  const assessmentRun = injectedRun ?? createCitationAssessmentRun({});
  try {
    const outcome = await planner(rows, COLUMNS, {
      requirements, referenceText: "", sourceMembership: "weekly", allowBibliographyAdditions: true,
      citationPolicy: POLICY, courseSubject: COURSE, catalogEvidence: storeWith(storeBooks),
      assessmentRun, decisionCache: assessmentRun.decisionCache, callModel,
      catalogAssisted, proposedBindings, declaredBindings: declared, annotationTransport: "ok",
      citationScope: "week",
      ...(noSelectionWeekAdd ? { noSelectionWeekAdd: true } : {}),
      ...(selectedBooks ? { selectedBooks } : {}),
      ...(exclusiveBooks ? { exclusiveBooks: true } : {}),
      ...(priorityBookIds.length ? { priorityBookIds } : {}),
      ...(onEvent ? { onEvent } : {}),
    });
    return { outcome, searches, rows };
  } finally {
    delete require.cache[plannerPath];
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

function week8(outcome) {
  return outcome.mappings.find(mapping => mapping.rowIndex === 1);
}
function gapReason(mapping, key = "no_supported_evidence") {
  return mapping?.gaps?.find(gap => gap.reason === key) ?? null;
}
function stable(outcome) {
  return JSON.stringify({
    // rowId is a freshly minted UUID per run; everything else is deterministic.
    mappings: outcome.mappings.map(mapping => ({ ...mapping, rowId: undefined })),
    referenceText: outcome.referenceText,
    additions: outcome.additions,
    removals: outcome.removals,
    selectedBooks: outcome.selectedBooks?.map(book => book.id),
    summary: { ...outcome.summary, searchStats: undefined, weekGapDiscovery: undefined, assessmentBudget: undefined },
  });
}

const GOLDEN_PATH = path.join(__dirname, "fixtures", "week-gap-legacy-golden.json");

// Before the feature existed this fixture wrote the legacy JSON. It is kept as
// the byte-for-byte contract for the kill switch.
test("flag off / caps zero: zero discovery calls and byte-identical legacy output", async () => {
  if (process.env.WRITE_GOLDEN === "1") {
    const { outcome, searches } = await runPlanner({ env: { REFERENCE_WEEK_GAP_DISCOVERY: "false" } });
    assert.equal(searches.length, 0);
    fs.mkdirSync(path.dirname(GOLDEN_PATH), { recursive: true });
    fs.writeFileSync(GOLDEN_PATH, `${stable(outcome)}\n`);
    return;
  }
  assert.ok(fs.existsSync(GOLDEN_PATH), "golden fixture missing; run with WRITE_GOLDEN=1 on the legacy commit");
  const golden = fs.readFileSync(GOLDEN_PATH, "utf8").trim();
  for (const env of [
    { REFERENCE_WEEK_GAP_DISCOVERY: "false" },
    { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_MAX_WEEKS: "0" },
    { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_TOP_K: "0" },
    { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_TIMEOUT_MS: "0" },
    { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_TOTAL_BUDGET_MS: "0" },
  ]) {
    const { outcome, searches } = await runPlanner({ env });
    assert.equal(searches.length, 0, `no discovery expected for ${JSON.stringify(env)}`);
    assert.equal(stable(outcome), golden, `byte-identical output expected for ${JSON.stringify(env)}`);
    assert.equal(outcome.summary.weekGapDiscovery, undefined, "no diagnostics key when disabled");
  }
});

test("flag on: one week-scoped discovery fills the ethics week through the existing assessor", async () => {
  const { outcome, searches } = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "true" },
    discovered: new Map([[WEEK8_PHRASE, ETHICS]]),
  });
  const mapping = week8(outcome);
  assert.ok(searches.length >= 1, "week-gap discovery issued");
  assert.ok(searches.some(search => search.query.includes("Professional Standards")), "used the week's exact topic");
  assert.ok(["complete", "partial"].includes(mapping.status), "week 8 is no longer empty");
  assert.ok(mapping.assignments.length >= 1);
  assert.ok(mapping.renderedCitations.length >= 1);
  assert.ok(mapping.sources.some(source => source.title.includes("ethic")), "discovered ethics book was selected");
  assert.equal(gapReason(mapping), null);
  assert.ok(outcome.summary.weekGapDiscovery.weeksAttempted >= 1);
  assert.ok(outcome.summary.weekGapDiscovery.candidatesAdded >= 1);
  assert.ok(Number.isFinite(outcome.summary.weekGapDiscovery.elapsedMs));
  // CARE/orientation rows are not in `active` at all (no mapping); the unique
  // topic keeps its honest empty. Neither was falsely filled.
  assert.equal(outcome.mappings.some(item => item.rowIndex === 0), false);
  assert.equal(outcome.mappings.some(item => item.rowIndex === 2), false);
  assert.equal(outcome.mappings.find(item => item.rowIndex === 3).assignments.length, 0);
});

test("assessor rejection leaves the same honest empty reason", async () => {
  const { outcome } = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "true" },
    discovered: new Map([[WEEK8_PHRASE, ETHICS]]),
    mode: "rejectAll",
  });
  const mapping = week8(outcome);
  assert.equal(mapping.assignments.length, 0);
  assert.equal(mapping.status, "unsupported");
  assert.ok(gapReason(mapping), "same no_supported_evidence reason retained");
  assert.ok(outcome.summary.weekGapDiscovery.weeksAttempted >= 1);
});

test("unique/unmentioned topic: no false fill, honest empty", async () => {
  const { outcome, searches } = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "true" },
    discovered: new Map([[UNIQUE_PHRASE, [OFFTOPIC]]]),
    mode: "rejectAll",
  });
  const mapping = outcome.mappings.find(item => item.rowIndex === 3);
  assert.equal(mapping.assignments.length, 0);
  // With no judgeable candidate this row was already an honest empty; the
  // fallback must not manufacture a fill or change its reason.
  assert.ok(["unsupported", "unavailable"].includes(mapping.status));
  assert.equal(searches.some(search => search.query.includes(UNIQUE_PHRASE)), false,
    "only no_supported_evidence weeks are eligible; a non-citable/no-candidate gap is not searched");
});

test("maxWeeks cap limits the number of discovery calls", async () => {
  const { searches } = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_MAX_WEEKS: "1" },
    discovered: new Map([[WEEK8_PHRASE, ETHICS], [UNIQUE_PHRASE, [OFFTOPIC]]]),
  });
  assert.equal(searches.length, 1);
});

test("discovery failure never throws and keeps the honest empty", async () => {
  const { outcome } = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "true" },
    discoveryThrows: true,
  });
  assert.equal(week8(outcome).assignments.length, 0);
  assert.equal(week8(outcome).status, "unsupported");
  assert.ok(outcome.summary.weekGapDiscovery.timeouts >= 0);
});

test("per-call timeout is honored and counted", async () => {
  const { outcome, searches } = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_TIMEOUT_MS: "30", WEEK_GAP_TOTAL_BUDGET_MS: "5000", WEEK_GAP_MAX_WEEKS: "3" },
    discoveryDelay: 400,
    discovered: new Map([[WEEK8_PHRASE, ETHICS]]),
  });
  assert.ok(searches.length >= 1);
  assert.ok(outcome.summary.weekGapDiscovery.timeouts >= 1, "timeout recorded");
  assert.ok(outcome.summary.weekGapDiscovery.elapsedMs < 2000, "did not wait for the slow provider");
});

test("diagnostics are lifted into group metadata but stripped from saved content", () => {
  const weekGapDiscovery = { enabled: true, weeksAttempted: 1, candidatesAdded: 2, elapsedMs: 7, timeouts: 0, skippedReason: null };
  const searchStats = { proposedCandidates: 1 };
  const rows = [{ topic: "x", refs: "", referenceMapping: { status: "unsupported", gaps: [], sources: [], assignments: [] },
    citationDiagnostics: { weekGapDiscovery, searchStats } }];
  const lifted = liftReferenceMetadata(rows);
  assert.deepEqual(lifted.weekGapDiscovery, weekGapDiscovery);
  assert.deepEqual(lifted.searchStats, searchStats);
  assert.equal(lifted.referenceMapping.length, 1);
  const stripped = stripRowReferenceMetadata(rows)[0];
  assert.equal("citationDiagnostics" in stripped, false);
  assert.equal("referenceMapping" in stripped, false);
  assert.equal(stripped.topic, "x");
});

test("total budget stops further weeks", async () => {
  const { outcome, searches } = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_TIMEOUT_MS: "400", WEEK_GAP_TOTAL_BUDGET_MS: "60", WEEK_GAP_MAX_WEEKS: "3" },
    discoveryDelay: 300,
    discovered: new Map([[WEEK8_PHRASE, ETHICS], [UNIQUE_PHRASE, [OFFTOPIC]]]),
  });
  assert.equal(searches.length, 1, "budget exhausted after the first call");
  assert.ok(outcome.summary.weekGapDiscovery.elapsedMs <= 400);
});

test("§143: week-gap discovery overlaps in bounded waves; outcomes and order are unchanged", async () => {
  const intervals = [];
  const fiveRows = Array.from({ length: 5 }, (_, index) => ({
    week: `Week ${index + 1}`,
    topic: `<p>Ethics and Professional Standards ${index + 1}</p><ul><li>Intellectual property and privacy in computing ${index + 1}</li></ul>`,
    refs: "",
  }));
  const anyQuery = new Map();
  anyQuery.get = () => ETHICS3;
  const { outcome, searches } = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_MAX_WEEKS: "5", WEEK_GAP_TIMEOUT_MS: "1000", WEEK_GAP_TOTAL_BUDGET_MS: "20000", REFERENCE_RELAXED_SECOND_PASS: "false" },
    discovered: anyQuery,
    rows: fiveRows,
    // Week 1 finishes LAST in wave one, so completion order differs from input
    // order; diagnostics must still follow the plan's week order.
    discoveryDelayFor: query => /Standards 1;/.test(String(query)) ? 220 : 40,
    discoveryIntervals: intervals,
    mode: "rejectAll",
  });
  assert.equal(searches.length, 5, "all five eligible weeks were discovered");

  const points = intervals.flatMap(entry => [
    { at: entry.started, delta: 1 },
    { at: entry.ended, delta: -1 },
  ]).sort((a, b) => a.at - b.at || a.delta - b.delta);
  let active = 0;
  let peak = 0;
  for (const point of points) {
    active += point.delta;
    peak = Math.max(peak, active);
  }
  assert.ok(peak > 1, `discovery calls overlapped (peak ${peak})`);
  assert.ok(peak <= 4, `discovery stayed within the four-call bound (peak ${peak})`);
  assert.ok(intervals.length === 5, "one discovery interval per week");

  const diag = outcome.summary.weekGapDiscovery;
  assert.equal(diag.weeksAttempted, 5);
  assert.equal(diag.timeouts, 0);
  assert.equal(diag.discoveryConcurrency, 4);
  assert.ok(diag.discoveryElapsedMs > 0);
  assert.ok(Number.isFinite(diag.elapsedMs), "elapsedMs still covers discovery + judge");
  assert.equal(diag.weeks.length, 3, "the three-week diagnostics cap is unchanged");
  assert.deepEqual(diag.weeks.map(week => week.weekRef), ["Week 1", "Week 2", "Week 3"],
    "diagnostics follow input week order even though week 1 finished last");
  assert.ok(diag.candidatesAdded >= 5, "every week still staged its own candidates");
  // The evidence gate is unchanged: rejectAll leaves every week honestly empty.
  for (let rowIndex = 0; rowIndex < fiveRows.length; rowIndex++) {
    assert.equal(outcome.mappings.find(item => item.rowIndex === rowIndex).assignments.length, 0,
      `week ${rowIndex + 1} is still honestly empty`);
  }
});

// ---------------------------------------------------------------------------
// §68 — instrumentation-only per-week staged/judged detail. These tests never
// assert a different fill/verdict; they assert that the SAME behavior is now
// observable, that metadata is bounded, and that disabled runs emit nothing.
// ---------------------------------------------------------------------------

const ETHICS3 = [
  ETHICS[0], ETHICS[1],
  book("b_ethics3", "Computing ethics and professional responsibility",
    ["Ethics, professional standards, intellectual property, privacy and responsible data use in computing"]),
];
const MANY_ETHICS = Array.from({ length: 8 }, (_, index) => book(`b_ethics_many_${index}`,
  `Ethics and intellectual property in computing ${index}`,
  ["Ethics, professional standards, intellectual property, privacy and responsible data use in computing"]));

test("§68/§69: staged vs judged detail (3 staged / 3 judged) with ids, titles and reasons", async () => {
  const events = [];
  const { outcome } = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_TOP_K: "3" },
    discovered: new Map([[WEEK8_PHRASE, ETHICS3]]),
    mode: "rejectAll",
    onEvent: (type, message) => events.push({ type, message }),
  });
  const diag = outcome.summary.weekGapDiscovery;
  assert.equal(diag.weeks.length, 1);
  const week = diag.weeks[0];
  assert.equal(week.staged.length, 3, "all three candidates were staged");
  assert.equal(week.judged.length, 3, "all three staged candidates are replayed through the same assessor");
  assert.equal(week.notJudged.length, 0, "nothing was skipped by the shared allowance");
  assert.equal("notJudgedReason" in week, false, "no skip reason when all were judged");
  assert.ok(week.staged.length >= week.judged.length, "staged count >= judged count");
  // Titles and ids are readable in both sets (rank order is not asserted).
  assert.deepEqual(new Set(week.staged.map(entry => entry.bookId)), new Set(["b_ethics1", "b_ethics2", "b_ethics3"]));
  for (const entry of week.staged) {
    assert.ok(typeof entry.title === "string" && entry.title.length > 0);
    assert.ok(typeof entry.bookId === "string" && entry.bookId.length > 0);
    assert.ok("year" in entry && "source" in entry);
  }
  assert.deepEqual(new Set(week.judged.map(entry => entry.bookId)), new Set(["b_ethics1", "b_ethics2", "b_ethics3"]));
  for (const entry of week.judged) {
    assert.equal(entry.title, week.staged.find(staged => staged.bookId === entry.bookId).title);
    assert.equal(entry.verdict, "unsupported");
    assert.ok(typeof entry.reason === "string" && entry.reason.length > 0);
  }
  assert.ok(typeof week.weekRef === "string" && week.weekRef.length > 0);
  assert.ok(typeof week.topicSnippet === "string" && week.topicSnippet.length > 0);
  assert.ok(typeof week.query === "string" && week.query.length > 0);
  // The terminal event carries the same object on the enabled path.
  const terminal = events.filter(event => event.type === "week_gap_diagnostics");
  assert.equal(terminal.length, 1, "one structured terminal summary event");
  assert.deepEqual(terminal[0].message, diag);
  assert.deepEqual(terminal[0].message.weeks[0].staged, week.staged);
});

test("§68: metadata size caps (max 5 staged/not-judged entries, max 3 weeks)", async () => {
  const many = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_TOP_K: "10" },
    discovered: new Map([[WEEK8_PHRASE, MANY_ETHICS]]),
    mode: "rejectAll",
  });
  const week = many.outcome.summary.weekGapDiscovery.weeks[0];
  assert.equal(week.staged.length, 5, "staged capped at 5");
  assert.equal(week.judged.length, 5, "judged capped at 5 (all eight were actually assessed)");
  assert.equal(week.notJudged.length, 0, "no metadata truncation is a skip");
  assert.equal("notJudgedReason" in week, false);

  // Five eligible gap weeks with the behavior cap raised to five; diagnostics
  // still describe at most three.
  const fiveRows = Array.from({ length: 5 }, (_, index) => ({
    week: `Week ${index + 1}`,
    topic: `<p>Ethics and Professional Standards ${index + 1}</p><ul><li>Intellectual property and privacy in computing ${index + 1}</li></ul>`,
    refs: "",
  }));
  const anyQuery = new Map();
  anyQuery.get = () => MANY_ETHICS;
  const capped = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_MAX_WEEKS: "5", WEEK_GAP_TOP_K: "3", WEEK_GAP_TOTAL_BUDGET_MS: "20000" },
    discovered: anyQuery,
    rows: fiveRows,
    mode: "rejectAll",
  });
  assert.equal(capped.outcome.summary.weekGapDiscovery.weeksAttempted, 5, "behavior cap raised to five (unchanged)");
  assert.equal(capped.outcome.summary.weekGapDiscovery.weeks.length, 3, "diagnostics still capped at three weeks");
});

test("§68: flag off / caps zero emit no new payload and no terminal event", async () => {
  for (const env of [
    { REFERENCE_WEEK_GAP_DISCOVERY: "false" },
    { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_MAX_WEEKS: "0" },
    { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_TOP_K: "0" },
  ]) {
    const events = [];
    const { outcome } = await runPlanner({
      env,
      discovered: new Map([[WEEK8_PHRASE, ETHICS3]]),
      onEvent: (type, message) => events.push({ type, message }),
    });
    assert.equal(outcome.summary.weekGapDiscovery, undefined);
    assert.equal(events.some(event => event.type === "week_gap_diagnostics"), false);
  }
});

test("§68: the richer diagnostics object is fully stripped from the stable output", async () => {
  const { outcome } = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "true" },
    discovered: new Map([[WEEK8_PHRASE, ETHICS3]]),
    mode: "rejectAll",
  });
  const stableText = stable(outcome);
  assert.ok(outcome.summary.weekGapDiscovery.weeks.length >= 1, "diagnostics present");
  assert.equal(stableText.includes("weekGapDiscovery"), false, "no diagnostics key in stable output");
  assert.equal(stableText.includes("only_first_candidate_replayed"), false);
  assert.equal(stableText.includes("assessment_budget_exhausted"), false);
  // Byte-identity vs HEAD is verified separately with a clean-HEAD worktree in
  // the §68 evidence record; the only planner outputs are unchanged here.
});

test("§68: failed-run terminal poll JSON still carries the structured week payload (stub)", async () => {
  const payload = { enabled: true, weeksAttempted: 1, candidatesAdded: 3, elapsedMs: 5, timeouts: 0, skippedReason: null,
    weeks: [{ weekRef: "Week 8", topicSnippet: "Professional Standards...", staged: [
      { bookId: "b1", title: "Ethics in IT", year: 2021, source: "CSPC_LIBRARY" },
      { bookId: "b2", title: "Information ethics", year: 2020, source: "CSPC_LIBRARY" },
      { bookId: "b3", title: "Computing ethics", year: 2022, source: "CSPC_LIBRARY" }],
    judged: [
      { bookId: "b1", title: "Ethics in IT", verdict: "unsupported", reason: "The excerpt does not teach the required subject." },
      { bookId: "b2", title: "Information ethics", verdict: "supported", reason: "semantic_judgment" },
      { bookId: "b3", title: "Computing ethics", verdict: "unsupported", reason: "The excerpt does not teach the required subject." }],
    notJudged: [] }] };
  const resolvedService = require.resolve("../src/modules/ai/ai.service");
  const savedService = require.cache[resolvedService];
  require.cache[resolvedService] = { id: resolvedService, filename: resolvedService, loaded: true,
    exports: { generateSyllabusSuggestion: async ({ onEvent }) => {
      onEvent?.("week_gap_diagnostics", payload);
      throw new Error("downstream validation failed");
    } } };
  for (const path of ["../src/modules/ai/ai.controller", "../src/modules/ai/jobStore"]) delete require.cache[require.resolve(path)];
  try {
    const controller = require("../src/modules/ai/ai.controller");
    const store = require("../src/modules/ai/jobStore");
    const startRes = { status() { return this; }, json(b) { this.body = b; } };
    await controller.generateSyllabusSuggestion({ body: { courseId: "course", mode: "full", instruction: "x" }, user: { id: "tester" } }, startRes, (e) => { throw e; });
    const job = store.getJob(startRes.body.jobId);
    for (let i = 0; i < 20 && job.status !== "failed"; i++) await new Promise(resolve => setImmediate(resolve));
    assert.equal(job.status, "failed");
    const pollRes = { status() { return this; }, json(b) { this.body = b; } };
    await controller.getSyllabusSuggestionJob({ params: { jobId: job.id } }, pollRes, (e) => { throw e; });
    assert.deepEqual(pollRes.body.weekGapDiagnostics, payload, "FAILED run still exposes staged vs judged");
    assert.equal(pollRes.body.weekGapDiagnostics.weeks[0].staged.length, 3);
    assert.equal(pollRes.body.weekGapDiagnostics.weeks[0].judged.length, 3);
    assert.equal(pollRes.body.weekGapDiagnostics.weeks[0].notJudged.length, 0);

    // A failed run that never emitted the event has no new field.
    const plainJob = store.createJob({ mode: "full" });
    store.updateJob(plainJob.id, { status: "failed", error: "no diagnostics" });
    assert.equal(store.publicView(store.getJob(plainJob.id)).weekGapDiagnostics, undefined);
  } finally {
    if (savedService === undefined) delete require.cache[resolvedService];
    else require.cache[resolvedService] = savedService;
  }
});

// ---------------------------------------------------------------------------
// §69 — top-K replay completion. The staged set is judged through the SAME
// assessor; the only new "not judged" cases are a spent allowance/cap.
// ---------------------------------------------------------------------------

// Top-ranked is refused, second is supported: the week must fill from #2 and
// all three candidates must still be judged (no early short-circuit).
test("§69: refused top-1 does not hide a supported top-2; all K are judged", async () => {
  const { outcome, searches } = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_TOP_K: "3" },
    discovered: new Map([[WEEK8_PHRASE, ETHICS3]]),
    decide: cases => cases.map(item => {
      const isEthics = /ethic/i.test(String(item.bookContext));
      const refused = /Computing ethics and professional responsibility/i.test(String(item.bookContext));
      const supported = isEthics && !refused;
      return { id: item.id, verdict: supported ? "supported" : "unsupported",
        quote: String(item.evidence ?? "").slice(0, 60),
        sameInstructionalMeaning: supported, substantiveCoverage: supported,
        coverageRelation: supported ? "partial_component" : "none",
        reason: supported ? "Names the required subject and treatment." : "The excerpt does not teach the required subject." };
    }),
  });
  const mapping = week8(outcome);
  assert.ok(searches.length >= 1, "week-gap discovery issued");
  assert.ok(["complete", "partial"].includes(mapping.status), "week 8 is no longer empty");
  assert.ok(mapping.sources.some(source => source.title === "Information and computer ethics"), "citation comes from the supported #2");
  assert.equal(mapping.sources.some(source => source.title === "Computing ethics and professional responsibility"), false, "refused #1 is not cited");
  assert.ok(mapping.renderedCitations.length >= 1, "references cell is non-empty");
  assert.ok(mapping.renderedCitations.some(citation => citation.includes("Information and computer ethics")));
  assert.equal(gapReason(mapping), null, "honest gap is resolved");
  const week = outcome.summary.weekGapDiscovery.weeks[0];
  assert.equal(week.staged.length, 3);
  assert.equal(week.judged.length, 3, "all three were assessed, including the refused top-1");
  assert.deepEqual(new Set(week.judged.map(entry => entry.verdict)), new Set(["unsupported", "supported"]));
  assert.equal(week.notJudged.length, 0);
  assert.equal("notJudgedReason" in week, false);
  assert.equal(week.judged.find(entry => entry.title === "Information and computer ethics").verdict, "supported");
});

// A candidate already judged in an earlier round is deduped out by the shared
// assessedEvidence fingerprint; that must not stop the remaining top-K.
test("§69: dedup/cache skips an already-judged candidate but still assesses the rest", async () => {
  const { outcome } = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_TOP_K: "3" },
    storeBooks: [ETHICS[0]],
    discovered: new Map([[WEEK8_PHRASE, ETHICS3]]),
    mode: "rejectAll",
  });
  const week = outcome.summary.weekGapDiscovery.weeks[0];
  assert.equal(week.staged.length, 2, "the already-assessed record is not staged again");
  assert.equal(week.judged.length, 2, "the remaining two candidates are still assessed");
  assert.equal(week.notJudged.length, 0);
  assert.deepEqual(new Set(week.judged.map(entry => entry.bookId)), new Set(["b_ethics2", "b_ethics3"]));
  assert.equal(week.judged.some(entry => entry.bookId === "b_ethics1"), false);
});

// The shared 32-call / 4-minute allowance is the only thing that may truncate
// a replay. Mid-week exhaustion leaves the rest in notJudged, never throws.
test("§69: budget exhaustion mid-week yields partial judged + accurate notJudgedReason", async () => {
  const { outcome } = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_TOP_K: "3" },
    discovered: new Map([[WEEK8_PHRASE, ETHICS3]]),
    mode: "rejectAll",
    assessmentRun: createCitationAssessmentRun({ maxCalls: 2 }),
  });
  const diag = outcome.summary.weekGapDiscovery;
  const week = diag.weeks[0];
  assert.ok(week.judged.length >= 1 && week.judged.length < 3, "partial judged (one proposal call used the allowance)");
  assert.equal(week.notJudged.length, 3 - week.judged.length, "the rest were skipped by the allowance");
  assert.equal(week.notJudgedReason, "assessment_budget_exhausted");
  assert.equal(diag.skippedReason, "assessment_budget_exhausted");
  assert.deepEqual(new Set([...week.judged, ...week.notJudged].map(entry => entry.bookId)),
    new Set(["b_ethics1", "b_ethics2", "b_ethics3"]), "every staged book is accounted for exactly once");
});

// A week skipped wholly because the allowance was already spent must describe
// all of its staged books as notJudged (with the skip reason), not silently.
test("§69: a fully skipped later week lists all staged books as notJudged", async () => {
  const fiveRows = Array.from({ length: 5 }, (_, index) => ({
    week: `Week ${index + 1}`,
    topic: `<p>Ethics and Professional Standards ${index + 1}</p><ul><li>Intellectual property and privacy in computing ${index + 1}</li></ul>`,
    refs: "",
  }));
  const anyQuery = new Map();
  anyQuery.get = () => ETHICS3;
  const { outcome } = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_MAX_WEEKS: "5", WEEK_GAP_TOP_K: "3", WEEK_GAP_TOTAL_BUDGET_MS: "20000" },
    discovered: anyQuery,
    rows: fiveRows,
    mode: "rejectAll",
    assessmentRun: createCitationAssessmentRun({ maxCalls: 3 }),
  });
  const diag = outcome.summary.weekGapDiscovery;
  assert.ok(diag.weeksAttempted >= 2, "at least two weeks were discovered");
  assert.equal(diag.skippedReason, "assessment_budget_exhausted");
  const skipped = diag.weeks.find(entry => entry.skippedReason === "assessment_budget_exhausted");
  assert.ok(skipped, "a later week was skipped before replay");
  assert.equal(skipped.judged.length, 0);
  assert.equal(skipped.notJudged.length, skipped.staged.length);
  assert.equal(skipped.notJudgedReason, "assessment_budget_exhausted");
});

// The old replacement contract is deliberately untouched: one judgment per
// claim, even when the pool holds more than one eligible record.
test("§69: replacement round still issues exactly one judgment per claim", async () => {
  const { outcome } = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "false" },
    storeBooks: [ETHICS[0], ETHICS[1]],
    proposedBooks: [ETHICS[0]],
    mode: "rejectAll",
  });
  const stats = outcome.summary.searchStats;
  assert.equal(stats.replacementItems, 1, "one fixed replacement selected");
  assert.equal(stats.repairCandidates, 1, "one judgment for that claim");
  assert.equal(stats.repairComponents, 0);
  assert.equal(outcome.summary.weekGapDiscovery, undefined, "flag off keeps the legacy path");
});

// ---------------------------------------------------------------------------
// §70 — bounded intra-week parallelism. The week-gap replay drains its staged
// top-K in waves of at most MAX_CONCURRENT_CITATION_CALLS (2) instead of one
// awaited decide() per loop turn. One `assess()` call == one internal decide()
// for one staged candidate, so observing assess() overlap proves the caller
// (not just the scheduler) now puts more than one judgment in flight.
// ---------------------------------------------------------------------------

const { MAX_CONCURRENT_CITATION_CALLS } = require("../src/modules/ai/references/citation-assessment-run");

function instrumentedRun() {
  const run = createCitationAssessmentRun({});
  const intervals = [];
  const realAssess = run.assess.bind(run);
  run.assess = (evidenceCase, ...rest) => {
    const started = performance.now();
    const entry = { started, ended: started, book: String(evidenceCase?.bookContext ?? ""), topic: String(evidenceCase?.topic ?? "") };
    intervals.push(entry);
    const result = realAssess(evidenceCase, ...rest);
    const finish = () => { entry.ended = performance.now(); };
    Promise.resolve(result).then(finish, finish);
    return result;
  };
  return { run, intervals };
}
const weekGapAssessIntervals = intervals => intervals.filter(entry => entry.book.toLowerCase().includes("ethic"));
function hasOverlap(entries) {
  for (let i = 0; i < entries.length; i++)
    for (let j = i + 1; j < entries.length; j++)
      if (entries[i].started < entries[j].ended && entries[j].started < entries[i].ended) return true;
  return false;
}

test("§70: three week-gap candidates overlap in bounded waves (faster than serial, never >2 in flight)", async () => {
  const delay = 150;
  const { run, intervals } = instrumentedRun();
  const { outcome } = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_TOP_K: "3" },
    discovered: new Map([[WEEK8_PHRASE, ETHICS3]]),
    mode: "rejectAll",
    assessmentRun: run,
    decide: async cases => {
      if (cases.some(item => String(item.bookContext ?? "").toLowerCase().includes("ethic"))) {
        await new Promise(resolve => setTimeout(resolve, delay));
      }
      return modelDecision(cases, "rejectAll");
    },
  });
  const entries = weekGapAssessIntervals(intervals).sort((a, b) => a.started - b.started);
  assert.equal(entries.length, 3, "all three staged candidates were assessed");
  assert.equal(MAX_CONCURRENT_CITATION_CALLS, 2, "the scheduler's bound is the wave size");
  assert.ok(hasOverlap(entries), "at least one overlapping pair of in-flight week-gap judgments");
  assert.ok(Math.abs(entries[1].started - entries[0].started) < 25, "first two candidates launched in the same wave");
  assert.ok(entries[2].started > entries[0].started + 25, "third candidate launched in a later wave");
  for (const point of entries) {
    const active = entries.filter(entry => entry.started <= point.started && point.started < entry.ended).length;
    assert.ok(active <= MAX_CONCURRENT_CITATION_CALLS, `never more than ${MAX_CONCURRENT_CITATION_CALLS} in flight (got ${active})`);
  }
  const span = Math.max(...entries.map(entry => entry.ended)) - Math.min(...entries.map(entry => entry.started));
  assert.ok(span < 3 * delay, `wall span ${Math.round(span)}ms below serial 3x${delay}ms`);
  const week = outcome.summary.weekGapDiscovery.weeks[0];
  assert.equal(week.judged.length, 3);
  assert.deepEqual(new Set(week.judged.map(entry => entry.bookId)), new Set(["b_ethics1", "b_ethics2", "b_ethics3"]));
  assert.equal(week.notJudged.length, 0);
});

const DB_BOOKS = [
  book("b_db1", "Database systems: design, implementation, and management", ["Relational databases -- normalization -- SQL query optimization -- transaction management"]),
  book("b_db2", "Fundamentals of database systems", ["Database design -- normalization -- SQL -- concurrency control"]),
  book("b_db3", "Database management systems", ["Relational model -- normalization -- query optimization -- transactions"]),
];
const DB_TOPIC = "<p>Database Systems and Design</p><ul><li>Relational database normalization and SQL query optimization</li><li>Transaction management and concurrency control</li></ul>";
const TWO_WEEK_ROWS = () => [
  { week: "Week 3", topic: WEEK8, refs: "" },
  { week: "Week 8", topic: DB_TOPIC, refs: "" },
];
// One proposal book whose ToC mentions both week scopes, so each week's proposal
// produces a judgeable bundle and both weeks are eligible for the bounded fallback.
const GENERIC_DB = book("b_generic_db", "Introduction to computing and database systems",
  ["Computer components and basic computing concepts -- database systems -- normalization -- SQL query optimization -- transaction management"]);

test("§70: concurrent waves keep per-week isolation (no cross-week candidate judged)", async () => {
  const discovered = new Map();
  discovered.get = query => String(query).includes("Professional Standards") ? ETHICS3
    : String(query).includes("Database Systems") ? DB_BOOKS : [];
  const { outcome } = await runPlanner({
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "true", WEEK_GAP_MAX_WEEKS: "3", WEEK_GAP_TOP_K: "3" },
    rows: TWO_WEEK_ROWS(), storeBooks: [GENERIC_DB], discovered, mode: "rejectAll",
  });
  const weeks = outcome.summary.weekGapDiscovery.weeks;
  assert.equal(weeks.length, 2, "both week-shaped gaps were discovered");
  for (const week of weeks) {
    const stagedIds = new Set(week.staged.map(entry => entry.bookId));
    assert.ok(week.judged.length >= 1, `${week.weekRef} judged at least one candidate`);
    for (const entry of week.judged) assert.ok(stagedIds.has(entry.bookId), `${entry.bookId} was not staged for ${week.weekRef}`);
  }
  const ethicsWeek = weeks.find(week => week.staged.some(entry => entry.bookId === "b_ethics1"));
  const dbWeek = weeks.find(week => week.staged.some(entry => entry.bookId === "b_db1"));
  assert.ok(ethicsWeek && dbWeek, "both weeks staged their own candidates");
  assert.ok(ethicsWeek.judged.every(entry => !entry.bookId.startsWith("b_db")), "no database candidate judged in the ethics week");
  assert.ok(dbWeek.judged.every(entry => !entry.bookId.startsWith("b_ethics")), "no ethics candidate judged in the database week");
});

test("§70: proposed round is unchanged by the week-gap parallelism (flag on/off identical without a gap)", async () => {
  const off = await runPlanner({ env: { REFERENCE_WEEK_GAP_DISCOVERY: "false" }, mode: "approveAll" });
  const on = await runPlanner({ env: { REFERENCE_WEEK_GAP_DISCOVERY: "true" }, mode: "approveAll" });
  assert.equal(stable(on.outcome), stable(off.outcome), "byte-identical when no week-gap round runs");
  assert.equal(on.outcome.summary.weekGapDiscovery.weeks.length, 0, "no week staged without a gap");
  assert.equal(on.outcome.summary.weekGapDiscovery.skippedReason, "no_eligible_weeks");
  const before = off.outcome.summary.searchStats;
  const after = on.outcome.summary.searchStats;
  assert.equal(after.proposedCandidates, before.proposedCandidates);
  assert.equal(after.proposedComponents, before.proposedComponents);
});

// ---------------------------------------------------------------------------
// §77 B — no-selection, week-scoped citation add. The model's attached book is
// a proposal (selectedBooks), not an instructor selection (priorityBookIds is
// empty, exclusiveBooks false). The widened gate must fire, replay the same
// deterministic top-K through the same assessor, and never force a citation.
// ---------------------------------------------------------------------------

const NO_SELECTION_ENV = { REFERENCE_WEEK_GAP_DISCOVERY: "true" };
const NO_SELECTION_BASE = { env: NO_SELECTION_ENV, catalogAssisted: false, noSelectionWeekAdd: true };
// The model-attached candidate in the live no-selection run carried an on-topic
// evidence span and was refused by the evidence gate (catalog_title /
// title_not_explicit) - so the week had sawCandidate=true and no support.
const REFUSABLE_PROPOSAL = book("b_proposal", "Research methods in computing", [WEEK8_PHRASE]);

test("§77 B: no-selection week add fires discovery and installs one supported citation", async () => {
  const { outcome, searches } = await runPlanner({
    ...NO_SELECTION_BASE,
    // The model attached a refusable generic book to the Week 6-7 cell.
    selectedBooks: [REFUSABLE_PROPOSAL],
    discovered: new Map([[WEEK8_PHRASE, ETHICS]]),
  });
  assert.ok(searches.length >= 1, "week-gap discovery ran for the no-selection add");
  assert.ok(searches.some(search => search.query.includes("Professional Standards")), "week-scoped query");
  assert.ok(outcome.summary.weekGapDiscovery.weeksAttempted >= 1);
  assert.ok(outcome.summary.weekGapDiscovery.candidatesAdded >= 1);
  const mapping = week8(outcome);
  assert.ok(["complete", "partial"].includes(mapping.status), "the week is no longer empty");
  assert.ok(mapping.assignments.length >= 1);
  assert.ok(mapping.sources.some(source => source.title.includes("ethic")), "the supported discovered book was installed");
  assert.equal(gapReason(mapping), null);
  // Scoped to the requested week: no other row was touched.
  assert.equal(outcome.mappings.some(item => item.rowIndex === 0), false);
  assert.equal(outcome.mappings.some(item => item.rowIndex === 2), false);
  assert.equal(outcome.mappings.find(item => item.rowIndex === 3).assignments.length, 0);
});

test("§77 B: unsupported week keeps its honest empty (no fabricated citation)", async () => {
  const { outcome, searches } = await runPlanner({
    ...NO_SELECTION_BASE,
    selectedBooks: [REFUSABLE_PROPOSAL],
    discovered: new Map([[WEEK8_PHRASE, [OFFTOPIC]]]),
    mode: "rejectAll",
  });
  assert.ok(searches.length >= 1, "discovery ran");
  const mapping = week8(outcome);
  assert.equal(mapping.assignments.length, 0);
  assert.ok(gapReason(mapping), "same no_supported_evidence reason retained");
});

test("§77 B: kill switch disables the no-selection path entirely", async () => {
  const { outcome, searches } = await runPlanner({
    ...NO_SELECTION_BASE,
    env: { REFERENCE_WEEK_GAP_DISCOVERY: "false" },
    selectedBooks: [GENERIC],
    discovered: new Map([[WEEK8_PHRASE, ETHICS]]),
  });
  assert.equal(searches.length, 0, "no discovery when the kill switch is off");
  assert.equal(outcome.summary.weekGapDiscovery, undefined, "no diagnostics on the disabled path");
  assert.equal(week8(outcome).assignments.length, 0);
});

test("§77 B: instructor-selected/exclusive books never open the no-selection gate", async () => {
  const { outcome, searches } = await runPlanner({
    ...NO_SELECTION_BASE,
    selectedBooks: [ETHICS[0]],
    exclusiveBooks: true,
    priorityBookIds: [ETHICS[0].id],
    discovered: new Map([[WEEK8_PHRASE, ETHICS]]),
  });
  assert.equal(searches.length, 0, "exclusive/selected path is untouched by the widened gate");
  assert.equal(outcome.summary.weekGapDiscovery, undefined);
});

test("§77 B: without the scoped flag the legacy path is byte-identical", async () => {
  const legacy = await runPlanner({ env: { REFERENCE_WEEK_GAP_DISCOVERY: "false" }, catalogAssisted: false, selectedBooks: [GENERIC] });
  const unchanged = await runPlanner({ env: NO_SELECTION_ENV, catalogAssisted: false, selectedBooks: [GENERIC] });
  assert.equal(stable(unchanged.outcome), stable(legacy.outcome), "no flag means no new behavior");
  assert.equal(unchanged.outcome.summary.weekGapDiscovery, undefined);
});

// ---------------------------------------------------------------------------
// §78/M3 — the model-attached candidate in a no-selection week add is a
// PROPOSAL, not an instructor selection. Its citation-shaped record may lack
// the catalog description that is present on the verified record retained in
// this request. The selected phase must still give the judge the full evidence
// set (title/contents/description windows) rather than the title alone.
// ---------------------------------------------------------------------------
test("§78/M3: a model-attached candidate reaches the judge with catalog_description evidence", async () => {
  const DESCRIPTION = "Case Studies in Needs Assessment offers insights about the practice of needs assessment, stakeholder analysis and intellectual property in real-world organizations, including professional ethics and privacy.";
  const FULL = book("b_case", "Case studies in needs assessment", [], { description: DESCRIPTION });
  // Citation-shaped proposal: same identity/source, no description and no TOC.
  const PROPOSAL = { id: FULL.id, title: FULL.title, subtitle: null, publishYear: FULL.publishYear,
    publisher: FULL.publisher, sourceTags: FULL.sourceTags, sourceUrls: FULL.sourceUrls, authors: [] };
  const judged = [];
  const { outcome } = await runPlanner({
    ...NO_SELECTION_BASE,
    selectedBooks: [PROPOSAL],
    storeBooks: [FULL],
    discovered: new Map([[WEEK8_PHRASE, [OFFTOPIC]]]),
    mode: "rejectAll",
    decide: cases => { judged.push(...cases); return modelDecision(cases, "rejectAll"); },
  });
  assert.ok(judged.length > 0, "the model-attached candidate was judged at all");
  const descriptionRecords = judged.filter(item => item.evidenceBasis === "catalog_description" &&
    String(item.evidence).includes("Case Studies in Needs Assessment offers insights"));
  assert.ok(descriptionRecords.length > 0,
    "the judge received a catalog_description window for the model-attached candidate, not just its title");
  assert.equal(outcome.mappings.find(item => item.rowIndex === 1).assignments.length, 0,
    "the evidence gate is unchanged: a refused book is still not installed");
});

// ---------------------------------------------------------------------------
// C1 clone replay (2026-11-22): the model attached Case Studies
// (cmu1poagp0c6lf18kcsys135p) to the Week 6-7 cell with no instructor
// selection, but the request never retained that record. The citation-shaped
// proposal carried title/link only, so the judge never received its catalog
// description and the clarification named an unjudged book as "selected".
// ---------------------------------------------------------------------------
const C1_BOOK_ID = "cmu1poagp0c6lf18kcsys135p";
const C1_TITLE = "Case studies in needs assessment";
const C1_DESCRIPTION = "This volume examines case studies in needs assessment, stakeholder analysis and requirements elicitation in real organizations, including critical appraisal of published scholarly works.";
const C1_ROWS = () => [{
  week: "Week 6-7",
  topic: "<p>Stakeholder Needs Assessment and Requirements Elicitation</p><ul><li>Case studies in needs assessment</li><li>Critical appraisal of published scholarly works</li></ul>",
  refs: "",
}];

test("C1/M3: a non-retained Case Studies proposal resolves by id and is judged on catalog_description", async () => {
  const fullRecord = book(C1_BOOK_ID, C1_TITLE, [], { description: C1_DESCRIPTION });
  // The live proposal shape: identity, title and a rendered citation line, no
  // description and no table of contents. It is NOT in the retained store.
  const proposal = { id: C1_BOOK_ID, title: C1_TITLE, subtitle: null, publishYear: 2020,
    publisher: "SAGE", sourceTags: ["CSPC_LIBRARY"], sourceUrls: fullRecord.sourceUrls, authors: [] };
  const judged = [];
  const { outcome } = await runPlanner({
    ...NO_SELECTION_BASE,
    rows: C1_ROWS(),
    storeBooks: [], // nothing retained for this id in the request snapshot
    dbBooks: [fullRecord], // the verified catalog record is resolvable by id
    selectedBooks: [proposal],
    discovered: new Map(), // no week-gap candidate; the proposal is the only candidate
    mode: "rejectAll",
    decide: cases => { judged.push(...cases); return modelDecision(cases, "rejectAll"); },
  });
  const forCaseStudies = judged.filter(item => String(item.bookContext ?? "").includes(C1_TITLE) ||
    String(item.evidence ?? "").includes(C1_DESCRIPTION));
  assert.ok(forCaseStudies.length > 0, "Case Studies was actually queued for assessment");
  const descriptionEvidence = forCaseStudies.find(item => item.evidenceBasis === "catalog_description" &&
    String(item.evidence).includes("case studies in needs assessment"));
  assert.ok(descriptionEvidence,
    `the judge received a catalog_description window resolved by book id; got ${JSON.stringify(forCaseStudies.map(item => ({ basis: item.evidenceBasis, evidence: String(item.evidence).slice(0, 80) })))}`);
  assert.equal(outcome.mappings.find(item => item.rowIndex === 0).assignments.length, 0,
    "the evidence gate is unchanged: a refused book is still not installed");
});

// ---------------------------------------------------------------------------
// §150 — unified exclusivity contract on the rescue chain. §149's ablation
// proved week-gap is the NECESSARY introducer of non-selected books in a
// full/auto exclusive run (main planner S2 was clean; S3 introduced them).
// The same scenario is run with the flag ON and OFF; only the flag changes.
// ---------------------------------------------------------------------------

const NON_SELECTED = book("b_non_selected", "Computer systems and networking technology", [WEEK8_PHRASE]);

async function rescueScenario({ exclusiveBooks }) {
  return runPlanner({
    catalogAssisted: true,
    exclusiveBooks,
    priorityBookIds: [ETHICS[0].id],
    proposedBooks: [ETHICS[0]],
    storeBooks: [ETHICS[0]],
    discovered: new Map([[WEEK8_PHRASE, [NON_SELECTED]]]),
    // The instructor's book is refused; a non-selected discovery book is
    // judged supported, so ONLY the exclusivity gate can keep it out.
    decide: cases => cases.map(item => {
      const supported = !/ethic/i.test(String(item.bookContext ?? ""));
      return { id: item.id, verdict: supported ? "supported" : "unsupported",
        quote: String(item.evidence ?? "").slice(0, 60),
        sameInstructionalMeaning: supported, substantiveCoverage: supported,
        coverageRelation: supported ? "partial_component" : "none",
        reason: supported ? "Names a required constituent concept." : "The excerpt does not teach the required subject." };
    }),
  });
}

test("§150: exclusive full/auto disables week-gap/relaxed rescue — 0 non-selected, honest empty", async () => {
  const { outcome, searches } = await rescueScenario({ exclusiveBooks: true });
  const cited = new Set(outcome.mappings.flatMap(mapping => mapping.sources.map(source => source.bookId)));
  assert.equal(searches.length, 0, "no week-gap discovery search in an exclusive run");
  assert.equal(outcome.summary.weekGapDiscovery, undefined, "the rescue chain did not run");
  assert.equal(cited.has(NON_SELECTED.id), false, "a non-selected book is never cited");
  assert.equal(cited.size, 0, "the week stays honestly empty when the selected book has no support");
});

test("§150: control (exclusive off) keeps the same rescue breadth", async () => {
  const { outcome, searches } = await rescueScenario({ exclusiveBooks: false });
  const cited = new Set(outcome.mappings.flatMap(mapping => mapping.sources.map(source => source.bookId)));
  assert.ok(searches.length >= 1, "week-gap discovery still runs without exclusivity");
  assert.equal(cited.has(NON_SELECTED.id), true, "the non-selected discovery book is installed as before");
});
