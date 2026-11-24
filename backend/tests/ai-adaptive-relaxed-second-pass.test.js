"use strict";

// §113 — adaptive relaxed second-pass candidate discovery.
// Offline fixtures: no provider, no network, no database. The catalog boundary
// is stubbed so the FIRST week-gap discovery call and the RELAXED second call
// return different sets; every filter, evidence builder, §76 selector, judge,
// cap and mapping path is real planner code.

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
const { CATALOG_SOURCE_TAGS, MAX_SOURCES_PER_WEEK } = require("../src/modules/ai/references/constants");
const {
  CANDIDATE_JUDGE_POOL_SIZE, RELAXED_SECOND_PASS_MIN_SIMILARITY,
  RELAXED_SECOND_PASS_POOL_DEPTH, RELAXED_SECOND_PASS_MAX_WEEKS,
  RELAXED_COMPOUND_MAX_UNITS,
} = require("../src/modules/ai/references/topic-citation-planner");

const COLUMNS = { weekField: "week", topicField: "topic", referencesField: "refs", careWeekField: "careWeek" };
const COURSE = { title: "Introduction to Computing", code: "IT-101", description: "Foundations of computing." };
const PATH_STATUSES = { title: "completed", vector: "completed", description: "completed", contents: "completed", subjects: "completed", chunks: "completed" };
const POLICY = citationPolicy(defaultCitationRequest(), []);
const WEEK8 = "<p>Professional Standards, Ethics, and Societal Impact</p><ul><li>Professional codes of conduct and computing standards</li><li>Intellectual property, privacy, and responsible data use</li></ul>";
const UNIQUE_PHRASE = "Underwater basket weaving of medieval manuscripts";
const ROWS = () => [
  { week: "Week 1", topic: "<p>Course Orientation</p><ul><li>VMGO and institutional policies</li></ul>", refs: "" },
  { week: "Week 8", topic: WEEK8, refs: "" },
  { week: "Week 10", topic: "<p>CARE WEEK</p><ul><li>Consultation</li></ul>", careWeek: true, refs: "" },
  { week: "Week 20", topic: `<p>${UNIQUE_PHRASE}</p>`, refs: "" },
];

function book(id, title, toc, extra = {}) {
  return { id, title, subtitle: null, description: extra.description ?? "", publishYear: extra.publishYear ?? 2022,
    publisher: "Academic Press", isbn10: null, isbn13: null, sourceTags: extra.sourceTags ?? ["CSPC_LIBRARY"],
    sourceUrls: [`https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=${id}`],
    rawData: { tableOfContents: toc }, authors: [{ name: "Credited Author" }] };
}
// A judgeable proposal makes the week eligible (sawCandidate + no support).
const STORE = book("b_store_ethics", "Ethics in information technology",
  ["An overview of ethics -- Computer and Internet crime -- Intellectual property -- Ethics of IT"]);
// Metadata-only: no title hit, no ToC and no description -> no evidence text.
const META = book("b_meta", "Introduction to computing", [], { description: "" });
const RELAXED_GOOD = [
  book("b_r1", "Ethics and professional standards in computing",
    ["Ethics, professional standards, intellectual property, privacy and responsible data use in computing"]),
  book("b_r2", "Information and computer ethics",
    ["Introduction to information ethics and normative theories of computer ethics"]),
];
const FIRST_PASS_GOOD = [book("b_first_good", "Ethics and intellectual property in computing",
  ["Ethics, professional standards, intellectual property and privacy in computing"])];
const FIVE_RELAXED = Array.from({ length: 5 }, (_, i) => book(`b_five_${i}`, `Ethics and intellectual property in computing ${i}`,
  ["Ethics, professional standards, intellectual property, privacy and responsible data use in computing"]));

function storeWith(books) {
  const store = createCatalogEvidenceStore();
  store.retain({ query: "draft", contextQuery: `${COURSE.title}. draft`, courseSubject: COURSE, citationPolicy: POLICY,
    sourceTags: CATALOG_SOURCE_TAGS, yearFloor: null,
    result: { candidates: books, chunksByBookId: new Map(), status: { ...PATH_STATUSES } } });
  return store;
}

const ENV_KEYS = ["REFERENCE_WEEK_GAP_DISCOVERY", "WEEK_GAP_MAX_WEEKS", "WEEK_GAP_TOP_K", "WEEK_GAP_TIMEOUT_MS",
  "WEEK_GAP_TOTAL_BUDGET_MS", "REFERENCE_RELAXED_SECOND_PASS", "RELAXED_SECOND_PASS_MAX_WEEKS", "RELAXED_SECOND_PASS_TOTAL_BUDGET_MS"];

/**
 * Run the real catalog-assisted planner with discovery stubbed at the boundary.
 * The stub counts calls per query: call #1 is the §66 first pass, the later
 * call with the widened pool/floor is the §113 relaxed second pass.
 */
async function runPlanner({ env = {}, firstPassBooks = [], relaxedBooks = [], mode = "rejectAll", rows: customRows = null,
  decide = null, storeBooks = [STORE], assessmentRun: injectedRun = null, onEvent = null, batches = null } = {}) {
  const saved = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, { REFERENCE_WEEK_GAP_DISCOVERY: "true", ...env });
  const searches = [];
  const callsByQuery = new Map();
  const originalLoad = Module._load;
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === plannerPath && request === "../../book-lookup") {
      return {
        classifyProvenance: require("../src/modules/book-lookup/utils/evidence-provenance").classifyProvenance,
        discoverCandidates: async (query, options) => {
          const isRelaxed = options.limitPerPool === RELAXED_SECOND_PASS_POOL_DEPTH &&
            String(options.vectorSearch).includes("minSimilarity");
          const seen = (callsByQuery.get(query) ?? 0) + 1;
          callsByQuery.set(query, seen);
          searches.push({ query, seen, isRelaxed, limitPerPool: options.limitPerPool });
          // §118 — a compound week issues several constituent queries in one
          // relaxed pass, so each query is seen once; classify by signature,
          // not by an occurrence counter.
          const candidates = isRelaxed ? relaxedBooks : firstPassBooks;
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
    batches?.push(cases.length);
    return { decisions: decide ? await decide(cases) : cases.map(item => {
      const supported = mode === "approveAll";
      return { id: item.id, verdict: supported ? "supported" : "unsupported",
        quote: String(item.evidence ?? "").slice(0, Math.min(60, String(item.evidence ?? "").length)),
        sameInstructionalMeaning: supported, substantiveCoverage: supported,
        coverageRelation: supported ? "partial_component" : "none",
        reason: supported ? "Names the required subject and treatment." : "The excerpt does not teach the required subject." };
    }) };
  };
  const rows = customRows ?? ROWS();
  const requirements = buildTopicRequirements(rows, COLUMNS);
  const declared = new Set();
  const proposedBindings = new Map();
  for (const requirement of requirements) for (const topic of requirement.topics) {
    declared.add(topic.annotationKey);
    proposedBindings.set(topic.annotationKey, storeBooks);
  }
  const assessmentRun = injectedRun ?? createCitationAssessmentRun({});
  try {
    const outcome = await planner(rows, COLUMNS, {
      requirements, referenceText: "", sourceMembership: "weekly", allowBibliographyAdditions: true,
      citationPolicy: POLICY, courseSubject: COURSE, catalogEvidence: storeWith(storeBooks),
      assessmentRun, decisionCache: assessmentRun.decisionCache, callModel,
      catalogAssisted: true, proposedBindings, declaredBindings: declared, annotationTransport: "ok",
      citationScope: "week", ...(onEvent ? { onEvent } : {}),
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

const mappingOf = (outcome, rowIndex = 1) => outcome.mappings.find(item => item.rowIndex === rowIndex);
const relaxedEvents = events => events.filter(event => event.type === "grounding_gap" && /Relaxed second-pass/.test(event.message));

// ---------------------------------------------------------------------------
// Core behavior
// ---------------------------------------------------------------------------

test("zero staged candidates -> one relaxed pass stages K judgeable books; support and refusal both respected", async () => {
  const events = [];
  const { outcome, searches } = await runPlanner({
    firstPassBooks: [META], relaxedBooks: RELAXED_GOOD,
    decide: cases => cases.map(item => {
      const supported = /Ethics and professional standards/i.test(String(item.bookContext));
      return { id: item.id, verdict: supported ? "supported" : "unsupported",
        quote: String(item.evidence ?? "").slice(0, 60), sameInstructionalMeaning: supported, substantiveCoverage: supported,
        coverageRelation: supported ? "partial_component" : "none",
        reason: supported ? "Names professional standards and intellectual property." : "The excerpt does not teach the required subject." };
    }),
    onEvent: (type, message) => events.push({ type, message }),
  });
  const relaxed = searches.filter(search => search.isRelaxed);
  assert.equal(relaxed.length, 3, "the compound week fans out to its three authored lines in one relaxed pass");
  assert.equal(new Set(relaxed.map(search => search.query)).size, 3, "each constituent line is discovered once");
  assert.equal(searches.find(search => !search.isRelaxed).limitPerPool, 5, "first pass keeps the 5-per-pool cap");
  assert.equal(relaxed[0].limitPerPool, RELAXED_SECOND_PASS_POOL_DEPTH, "relaxed pass deepens the pool");
  assert.equal(RELAXED_SECOND_PASS_MIN_SIMILARITY, 0.18, "documented relaxed vector floor");

  const diag = outcome.summary.relaxedSecondPass;
  assert.ok(diag?.enabled, "relaxed diagnostics attached");
  assert.equal(diag.weeksAttempted, 1);
  assert.equal(diag.candidatesAdded, 2);
  assert.equal(diag.weeks[0].staged, 2);
  assert.equal(diag.weeks[0].judged, 2, "all staged candidates reach the same judge");
  assert.deepEqual(new Set(diag.weeks[0].verdicts.map(entry => entry.verdict)), new Set(["supported", "unsupported"]));

  const eventsSeen = relaxedEvents(events);
  assert.equal(eventsSeen.length, 1, "one transparent event for the relaxed week");
  assert.equal(eventsSeen[0].message, "Relaxed second-pass discovery for Week 8: 2 additional candidate(s).");

  const mapping = mappingOf(outcome);
  assert.ok(mapping.sources.some(source => source.title === "Ethics and professional standards in computing"), "supported book cited");
  assert.equal(mapping.sources.some(source => source.title === "Information and computer ethics"), false, "refused book not cited");
  assert.equal(mapping.gaps.some(gap => gap.reason === "no_supported_evidence"), false, "honest gap resolved by the supported candidate");
});

test("candidates exist but are metadata-only -> zero staged, honest empty, event still emitted", async () => {
  const events = [];
  const { outcome, searches } = await runPlanner({
    firstPassBooks: [META], relaxedBooks: [META], onEvent: (type, message) => events.push({ type, message }),
  });
  assert.equal(searches.filter(search => search.isRelaxed).length, 3, "compound week: three constituent discovery calls");
  const diag = outcome.summary.relaxedSecondPass;
  assert.equal(diag.candidatesAdded, 0, "no metadata-only book is staged");
  assert.deepEqual(relaxedEvents(events).map(event => event.message), ["Relaxed second-pass discovery for Week 8: 0 additional candidate(s)."]);
  const mapping = mappingOf(outcome);
  assert.equal(mapping.assignments.length, 0);
  assert.equal(mapping.sources.length, 0);
  assert.equal(mapping.status, "unsupported");
  assert.ok(mapping.gaps.some(gap => gap.reason === "no_supported_evidence"), "§112 terminal reason unchanged");
});

test("a week that already found a first-pass candidate never triggers the relaxed pass", async () => {
  const events = [];
  const { outcome, searches } = await runPlanner({
    firstPassBooks: FIRST_PASS_GOOD, relaxedBooks: RELAXED_GOOD, mode: "approveAll",
    onEvent: (type, message) => events.push({ type, message }),
  });
  // The judgeable proposal was already supported in the proposed round, so the
  // week is covered before either discovery fallback: zero searches, zero relax.
  assert.equal(searches.length, 0, "no discovery fallback ran at all");
  assert.equal(searches.some(search => search.isRelaxed), false);
  assert.equal(outcome.summary.relaxedSecondPass, undefined, "no relaxed diagnostics when a week was covered");
  assert.equal(relaxedEvents(events).length, 0, "no transparency event without a relaxed pass");
  assert.ok(mappingOf(outcome).sources.length > 0, "first-pass candidate still installs the citation");
});

test("kill switch off: no relaxed pass, no event, byte-identical honest empty", async () => {
  const events = [];
  const { outcome, searches } = await runPlanner({
    env: { REFERENCE_RELAXED_SECOND_PASS: "false" }, firstPassBooks: [META], relaxedBooks: RELAXED_GOOD,
    onEvent: (type, message) => events.push({ type, message }),
  });
  assert.equal(searches.filter(search => search.isRelaxed).length, 0);
  assert.equal(outcome.summary.relaxedSecondPass, undefined);
  assert.equal(relaxedEvents(events).length, 0);
  assert.equal(mappingOf(outcome).sources.length, 0);
});

test("one cap is enough: env cap 0 disables the relaxed pass", async () => {
  const { outcome, searches } = await runPlanner({
    env: { RELAXED_SECOND_PASS_MAX_WEEKS: "0" }, firstPassBooks: [META], relaxedBooks: RELAXED_GOOD,
  });
  assert.equal(searches.filter(search => search.isRelaxed).length, 0);
  assert.equal(outcome.summary.relaxedSecondPass, undefined);
});

// ---------------------------------------------------------------------------
// Budget accounting
// ---------------------------------------------------------------------------

test("budget: five relaxed candidates land in ONE batched judge call; worst case stays within 32/4-min", async () => {
  const batches = [];
  const { outcome } = await runPlanner({
    firstPassBooks: [META], relaxedBooks: FIVE_RELAXED, batches,
    decide: cases => cases.map(item => ({ id: item.id, verdict: "unsupported",
      quote: String(item.evidence ?? "").slice(0, 60), sameInstructionalMeaning: false, substantiveCoverage: false,
      coverageRelation: "none", reason: "The excerpt does not teach the required subject." })),
  });
  assert.equal(outcome.summary.relaxedSecondPass.candidatesAdded, 5);
  assert.ok(batches.includes(5), `one 5-case judge batch expected, got ${JSON.stringify(batches)}`);
  // §66 still uses waves of 2 (ceil(5/2)=3 calls/week, at most 3 weeks by
  // default). The relaxed pass adds at most one call per week.
  const weekGapWorst = 3 * Math.ceil(CANDIDATE_JUDGE_POOL_SIZE / 2);
  const relaxedWorst = RELAXED_SECOND_PASS_MAX_WEEKS * 1;
  assert.ok(weekGapWorst + relaxedWorst <= 32,
    `${weekGapWorst} + ${relaxedWorst} must fit the 32-call allowance`);
  assert.ok(outcome.summary.assessmentBudget.calls <= outcome.summary.assessmentBudget.maxCalls);
  assert.equal(outcome.summary.assessmentBudget.maxDurationMs, 4 * 60 * 1000);
});

// ---------------------------------------------------------------------------
// §118 — compound-query staging shortfall (Week 4 class)
// ---------------------------------------------------------------------------

// Week-4-shaped fixture: one authored line containing semicolons, kept as ONE
// component (parentheses block decomposition) so the component phrase itself
// is compound. The specific book's ToC names real constituent concepts.
const WEEK4_ROWS = () => [
  { week: "Week 4", topic: "<p>Express.js (Fundamentals; What is Express.js; Creating an Express server; Handling HTTP requests and responses; Routing basics)</p>", refs: "" },
];
const SPECIFIC = book("b_specific", "Full-stack web development with Express.js",
  ["6.4 Building REST APIs with Express.js -- Introduction to computing with Routing and Navigation", "5.3 Routing and Navigation"],
  { sourceTags: ["OPEN_ALEX"], description: "Web systems and technologies with Express.js and HTTP requests." });
// Four judgeable proposals overflow CANDIDATE_SHORTLIST_SIZE (3) in the
// proposed round, which sets shortlistTruncated BEFORE the §66 gap selection —
// the exact class that used to exclude a week from the relaxed pass.
const OVERFLOW = Array.from({ length: 4 }, (_, i) => book(`b_overflow_${i}`, `Web technology survey ${i}`,
  [`Routing basics and web technology ${i} -- HTTP requests and responses`]));
const specificDecision = cases => cases.map(item => {
  const supported = /Full-stack web development with Express\.js/i.test(String(item.bookContext ?? ""));
  return { id: item.id, verdict: supported ? "supported" : "unsupported",
    quote: supported ? "Routing and Navigation" : String(item.evidence ?? "").slice(0, 60),
    sameInstructionalMeaning: supported, substantiveCoverage: supported,
    coverageRelation: supported ? "partial_component" : "none",
    reason: supported ? "Names Express.js REST APIs and routing." : "Only broad web-technology adjacency." };
});

const BROAD_FIVE = Array.from({ length: 5 }, (_, i) => book(`b_broad_${i}`, `Fundamentals of web technology ${i}`,
  ["Web technology and the internet -- HTML and CSS -- JavaScript basics"]));

test("§118 staging-shortfall week reaches the relaxed pass; its own gap reason stays shortlist_truncated", async () => {
  const events = [];
  const { outcome, searches } = await runPlanner({
    rows: WEEK4_ROWS(), storeBooks: OVERFLOW, firstPassBooks: OVERFLOW,
    relaxedBooks: [...BROAD_FIVE, SPECIFIC], decide: specificDecision,
    onEvent: (type, message) => events.push({ type, message }),
  });
  const relaxed = searches.filter(search => search.isRelaxed);
  assert.equal(relaxed.length, 5, `one discovery per authored line, got ${relaxed.length}`);
  assert.equal(new Set(relaxed.map(search => search.query)).size, 5, "each constituent line discovered once");
  assert.equal(outcome.summary.relaxedSecondPass.weeksAttempted, 1, "one week attempted despite no §66 gap week");
  assert.equal(relaxedEvents(events).length, 1, "same transparent event vocabulary, no silent widening");
  assert.equal(relaxedEvents(events)[0].message, "Relaxed second-pass discovery for Week 4: 5 additional candidate(s).", "K=5 still bounds the staged set");
  const stagedTitles = outcome.summary.relaxedSecondPass.weeks[0].verdicts.map(v => v.title);
  assert.ok(stagedTitles.includes(SPECIFIC.title), "specific non-campus book reaches the judge in K=5");
  assert.ok(stagedTitles.filter(title => BROAD_FIVE.some(b => b.title === title)).length <= 4,
    "five broad campus books would have filled K=5 before the fix");
  const mapping = mappingOf(outcome, 0);
  assert.ok(mapping.sources.some(source => source.title === SPECIFIC.title), "specific book cited");
  assert.ok(mapping.gaps.every(gap => gap.reason !== "no_supported_evidence"), "gap resolved by support, not relabelled");
});

test("§118 score-first ranking for compound weeks stages the specific ToC match in K=5", async () => {
  const { outcome } = await runPlanner({
    rows: WEEK4_ROWS(), storeBooks: OVERFLOW, firstPassBooks: OVERFLOW,
    relaxedBooks: [...BROAD_FIVE, SPECIFIC], decide: specificDecision,
  });
  const staged = outcome.summary.relaxedSecondPass.weeks[0];
  assert.equal(staged.staged, 5, "K=5 unchanged");
  assert.equal(staged.compoundQueries, 5, "bounded fan-out reported in diagnostics");
  assert.ok(staged.verdicts.some(v => v.title === SPECIFIC.title), "specific non-campus ToC match enters K=5 ahead of broad campus adjacency");
  assert.ok(mappingOf(outcome, 0).sources.some(source => source.title === SPECIFIC.title), "judge support installs the citation");
});

test("§118 non-compound weeks keep exactly one relaxed discovery and campus-first ranking", async () => {
  const rows = [
    { week: "Week 3", topic: "<p>Ethics and professional standards in computing</p>", refs: "" },
  ];
  const { outcome, searches } = await runPlanner({
    rows, firstPassBooks: [STORE], relaxedBooks: [STORE], mode: "rejectAll",
  });
  const relaxed = searches.filter(search => search.isRelaxed);
  assert.equal(relaxed.length, 1, "one discovery call for a non-compound phrase");
  assert.equal(outcome.summary.relaxedSecondPass.weeks.length, 0, "metadata-only candidates stage nothing on the untouched path");
  assert.ok(mappingOf(outcome, 0).sources.length === 0, "honest empty preserved");
});

test("§118 kill switch still disables the relaxed pass for the staging-shortfall class", async () => {
  const events = [];
  const { outcome, searches } = await runPlanner({
    env: { REFERENCE_RELAXED_SECOND_PASS: "false" }, rows: WEEK4_ROWS(),
    storeBooks: OVERFLOW, firstPassBooks: OVERFLOW, relaxedBooks: [SPECIFIC],
    decide: specificDecision, onEvent: (type, message) => events.push({ type, message }),
  });
  assert.equal(searches.filter(search => search.isRelaxed).length, 0);
  assert.equal(outcome.summary.relaxedSecondPass, undefined);
  assert.equal(relaxedEvents(events).length, 0);
  assert.equal(mappingOf(outcome, 0).sources.length, 0);
  assert.ok(mappingOf(outcome, 0).gaps.some(gap => gap.reason === "shortlist_truncated"), "terminal reason class untouched");
});

test("§118 compound fan-out is bounded to five constituent queries", async () => {
  const rows = [{ week: "Week 9", topic: "<p>Web APIs (one first area; two second area; three third area; four fourth area; five fifth area; six sixth area; seven seventh area)</p>", refs: "" }];
  const { searches } = await runPlanner({ rows, storeBooks: OVERFLOW, firstPassBooks: OVERFLOW, relaxedBooks: [STORE], mode: "rejectAll" });
  const relaxed = searches.filter(search => search.isRelaxed);
  assert.equal(RELAXED_COMPOUND_MAX_UNITS, 5, "bounded fan-out constant");
  assert.equal(relaxed.length, 5, "seven authored units are capped at five discovery calls");
});

test("§118 budget: compound fan-out adds no judge calls; worst case stays 19 + 8 = 27 <= 32", async () => {
  const batches = [];
  const { outcome } = await runPlanner({
    rows: WEEK4_ROWS(), storeBooks: OVERFLOW, firstPassBooks: OVERFLOW,
    relaxedBooks: BROAD_FIVE, batches, mode: "rejectAll",
  });
  assert.ok(batches.includes(5), `compound relaxed stage is ONE 5-case judge batch, got ${JSON.stringify(batches)}`);
  const unifiedWorst = 19 + RELAXED_SECOND_PASS_MAX_WEEKS;
  assert.equal(unifiedWorst, 27);
  assert.ok(unifiedWorst <= outcome.summary.assessmentBudget.maxCalls, "32-call hard cap unchanged");
  assert.equal(outcome.summary.assessmentBudget.maxDurationMs, 4 * 60 * 1000, "4-minute hard cap unchanged");
});

// ---------------------------------------------------------------------------
// §112 criteria regression — byte-identical, quoted in full
// ---------------------------------------------------------------------------

test("judge criteria are byte-identical after the relaxed-pass change", () => {
  const source = fs.readFileSync(path.join(__dirname, "../src/modules/ai/references/evaluate-topic-evidence.js"), "utf8");
  const lines = source.split("\n");
  // assessmentRules weekScope branch (line 174) — quote the whole string.
  const rulesLine = lines.find(line => line.includes("A candidate is supported when the excerpt explicitly evidences at least one substantive constituent concept"));
  assert.ok(rulesLine, "§112 concept-tier rules string present");
  const rules = rulesLine.slice(rulesLine.indexOf('? "') + 3, rulesLine.lastIndexOf('"')).replace(/\\"/g, '"');
  assert.equal(rules, "Return sameInstructionalMeaning and substantiveCoverage separately. The required topic is the scheduled week's scope — a compound of constituent concepts — not a single bullet. A candidate is supported when the excerpt explicitly evidences at least one substantive constituent concept of that scope; name the shared concept in reason. A different specific technology is acceptable when the underlying concept is the same and explicitly evidenced (for example server-side dynamic pages, or database CRUD with SQL), so a single source need not cover every listed concept. The shared concept must be a specific constituent concept — a named method, technique, task or system behavior explicitly taught — never the week's broad discipline or field. A catalog title naming only the general field evidences no constituent concept: \"Researching information systems and computing\" does not evidence needs-assessment instruments or critical appraisal of scholarly works, so it stays related_only even when selected by the instructor. Classify coverageRelation as full_component when the evidence establishes the entire listed scope, partial_component when it establishes a substantive part of it (a specific constituent concept, including through a different specific technology), related_only when the only connection is broad-field/discipline adjacency with no specific constituent concept evidenced, and none when it establishes no relevant treatment. A shared specific constituent concept is sufficient; a shared general field or discipline label alone is not — refuse broad-field-only candidates as related_only, even when a word or two overlaps. In reason, name the specific shared constituent concept and where the excerpt evidences it, or say why only the general field matches. Supported requires both boolean checks and full_component or partial_component; otherwise use unsupported.");
  // systemPrompt weekScope tail (§112 hard floor) — verbatim substrings.
  for (const quoted of [
    "A compound week scope is judged as one unit, but a single source need not cover every listed concept",
    "Broader field adjacency is not concept overlap, and a one- or two-word discipline overlap is not a shared constituent concept.",
    "even when selected by the instructor (for example, the title \\\"Researching information systems and computing\\\" does not evidence needs-assessment instruments or critical appraisal of scholarly works)",
  ]) {
    assert.ok(source.includes(quoted), `byte-identical criteria fragment missing: ${quoted.slice(0, 60)}`);
  }
  // Verdict classes, quote anchoring and caps are unchanged.
  assert.ok(source.includes('z.enum(["supported", "unsupported"])'));
  assert.ok(source.includes('z.enum(["full_component", "partial_component", "related_only", "none"])'));
  assert.ok(source.includes("const MIN_QUOTE_LENGTH = 12;"));
  assert.equal(CANDIDATE_JUDGE_POOL_SIZE, 5, "§102 K=5 unchanged");
  assert.equal(MAX_SOURCES_PER_WEEK, 3, "per-week cap unchanged");
  assert.equal(RELAXED_SECOND_PASS_MIN_SIMILARITY, 0.18);
  assert.equal(RELAXED_SECOND_PASS_POOL_DEPTH, 20);
  assert.equal(RELAXED_SECOND_PASS_MAX_WEEKS, 8);
});
