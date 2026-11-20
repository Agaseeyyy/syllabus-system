"use strict";

// §66 — bounded week-gap targeted discovery (catalog-assisted path only).
// Offline fixtures: no provider, no network, no database. Only the catalog
// discovery boundary and the assessor are stubbed; every filter, evidence
// builder, selector and gap classifier is the real planner code.

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const tls = require("node:tls");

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

const ENV_KEYS = ["REFERENCE_WEEK_GAP_DISCOVERY", "WEEK_GAP_MAX_WEEKS", "WEEK_GAP_TOP_K", "WEEK_GAP_TIMEOUT_MS", "WEEK_GAP_TOTAL_BUDGET_MS"];

/**
 * Run the real catalog-assisted planner with discovery stubbed at the boundary.
 * options.env sets flags per call, exactly as production reads them.
 */
async function runPlanner({ env = {}, discovered = new Map(), discoveryDelay = 0, discoveryThrows = false, mode = "default", storeBooks = [GENERIC] } = {}) {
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
          if (discoveryDelay) await new Promise(resolve => setTimeout(resolve, discoveryDelay));
          if (discoveryThrows) throw new Error("discovery provider unavailable");
          const candidates = discovered.get(query) ?? [];
          return { candidates, chunksByBookId: new Map(), status: { ...PATH_STATUSES } };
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
  } finally {
    Module._load = originalLoad;
  }
  const callModel = async options => {
    const cases = JSON.parse(options.syllabusPrompt).cases ?? [];
    return { decisions: modelDecision(cases, mode) };
  };
  const rows = ROWS();
  // buildTopicRequirements mints `_rowId` in place; the planner asserts the same
  // rows it was given, so requirements and rows must share identity.
  const requirements = buildTopicRequirements(rows, COLUMNS);
  const declared = new Set();
  const proposedBindings = new Map();
  for (const requirement of requirements) {
    for (const topic of requirement.topics) {
      declared.add(topic.annotationKey);
      proposedBindings.set(topic.annotationKey, storeBooks);
    }
  }
  const assessmentRun = createCitationAssessmentRun({});
  try {
    const outcome = await planner(rows, COLUMNS, {
      requirements, referenceText: "", sourceMembership: "weekly", allowBibliographyAdditions: true,
      citationPolicy: POLICY, courseSubject: COURSE, catalogEvidence: storeWith(storeBooks),
      assessmentRun, decisionCache: assessmentRun.decisionCache, callModel,
      catalogAssisted: true, proposedBindings, declaredBindings: declared, annotationTransport: "ok",
      citationScope: "week",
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
