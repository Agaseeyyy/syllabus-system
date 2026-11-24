"use strict";

// §115 — temporary, env-gated assumed-context citation mode.
// Offline fixtures: no provider, no network, no database. The catalog discovery
// boundary, the judge transport, the DB snapshot lookup and the term-claim
// helper are instrumented; every filter, evidence round, cap, selector and
// gap classifier is the real planner code.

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
const assumePath = require.resolve("../src/modules/ai/references/assume-context-citation");
const realAssume = require(assumePath);
const { buildTopicRequirements } = require("../src/modules/ai/references/plan-topics");
const { citationPolicy, defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { createCitationAssessmentRun } = require("../src/modules/ai/references/citation-assessment-run");

const COLUMNS = { weekField: "week", topicField: "topic", referencesField: "refs", careWeekField: "careWeek" };
const COURSE = { title: "Web System and Technologies 3", code: "ITEC 321", description: "Web application development." };
const PATH_STATUSES = { title: "completed", vector: "completed", description: "completed", contents: "completed", subjects: "completed", chunks: "completed" };
const POLICY = citationPolicy(defaultCitationRequest(), []);
const ENV_KEYS = ["REFERENCE_WEEK_GAP_DISCOVERY", "WEEK_GAP_MAX_WEEKS", "WEEK_GAP_TOP_K", "WEEK_GAP_TIMEOUT_MS", "WEEK_GAP_TOTAL_BUDGET_MS", "CITATION_UNIFIED_CHAIN", "CITATION_ASSUME_CONTEXT"];
const FULLSTACK = "Full-Stack Web Development: A Comprehensive Guide";
const SAVED = "Duckett, Jon. 2022. PHP & MySQL. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=29320.";

const NODE_ROWS = () => [
  { week: "Week 2-3", topic: "<p>Node.js Fundamentals</p><ul><li>event loop, non-blocking I/O, npm, CommonJS</li></ul>", refs: "" },
  { week: "Week 4", topic: "<p>Express.js Fundamentals</p><ul><li>server, HTTP requests/responses, routing</li></ul>", refs: "" },
  { week: "Week 7-8", topic: "<p>EJS templating</p>", refs: "" },
];

function book(id, title, description, similarity = 0.4) {
  return { id, title, subtitle: null, description, publishYear: 2025, publisher: "Academic Publisher",
    isbn10: null, isbn13: null, similarity, sourceTags: ["OPEN_ALEX"],
    sourceUrls: [`https://doi.org/10.5281/zenodo.${id}`],
    rawData: { tableOfContents: [] }, authors: [{ name: "Author" }] };
}
const FULLSTACK_BOOK = () => book("bfullstack", FULLSTACK,
  "The content spans essential technologies such as HTML, CSS, JavaScript, React, Node.js, Express, MongoDB, SQL, and extends to advanced topics including Microservices.");

async function runChain({ assume = true, rows = NODE_ROWS(), candidates = [FULLSTACK_BOOK()], writableRowIndices = null, onEvent = null, mode = "rejectAll" } = {}) {
  const saved = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
  for (const key of ENV_KEYS) delete process.env[key];
  process.env.CITATION_ASSUME_CONTEXT = assume ? "true" : "false";

  const helperCalls = [];
  const originalCache = require.cache[assumePath];
  require.cache[assumePath] = { id: assumePath, filename: assumePath, loaded: true, exports: {
    ...realAssume,
    qualifyAssumeCandidates: (...args) => { helperCalls.push(args); return realAssume.qualifyAssumeCandidates(...args); },
  } };
  const originalLoad = Module._load;
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === plannerPath && request === "../../book-lookup") {
      return {
        classifyProvenance: require("../src/modules/book-lookup/utils/evidence-provenance").classifyProvenance,
        discoverCandidates: async () => ({ candidates: structuredClone(candidates), chunksByBookId: new Map(), status: { ...PATH_STATUSES } }),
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

  const working = rows.map(row => ({ ...row }));
  const requirements = buildTopicRequirements(working, COLUMNS);
  const assessmentRun = createCitationAssessmentRun({});
  const callModel = async options => {
    const cases = JSON.parse(options.syllabusPrompt).cases ?? [];
    return { decisions: cases.map(item => ({
      id: item.id,
      verdict: mode === "approveAll" ? "supported" : "unsupported",
      quote: mode === "approveAll" ? String(item.evidence).slice(0, 60) : undefined,
      sameInstructionalMeaning: mode === "approveAll", substantiveCoverage: mode === "approveAll",
      coverageRelation: mode === "approveAll" ? "partial_component" : "none",
      reason: mode === "approveAll" ? "Names the constituent concept." : "The excerpt does not teach the required concept.",
    })) };
  };
  try {
    const outcome = await planner(working, COLUMNS, {
      requirements, referenceText: "", renderedReferenceText: "", sourceMembership: "weekly",
      allowBibliographyAdditions: true, citationPolicy: POLICY, courseSubject: COURSE,
      assessmentRun, decisionCache: assessmentRun.decisionCache, callModel,
      citationScope: "week", noSelectionWeekAdd: true, unifiedRescue: true,
      weekRowCount: working.length,
      ...(writableRowIndices ? { writableRowIndices } : {}),
      ...(onEvent ? { onEvent } : {}),
    });
    return { outcome, rows: working, helperCalls, assessmentRun };
  } finally {
    delete require.cache[plannerPath];
    if (originalCache) require.cache[assumePath] = originalCache;
    else delete require.cache[assumePath];
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

// ---------------------------------------------------------------------------
// A. Acceptance, mandatory marking and transparency event.
// ---------------------------------------------------------------------------
test("§115: a distinctive-term claim is accepted AFTER the judge refuses, with assumed markings and a visible event", async () => {
  const events = [];
  const { outcome, helperCalls } = await runChain({ onEvent: (type, message) => events.push({ type, message }) });
  const week23 = outcome.mappings.find(mapping => mapping.rowIndex === 0);
  const week4 = outcome.mappings.find(mapping => mapping.rowIndex === 1);
  const ejs = outcome.mappings.find(mapping => mapping.rowIndex === 2);

  assert.equal(week23.renderedCitations.length, 1, "Node.js week gained a citation");
  assert.match(week23.renderedCitations[0], /Full-Stack Web Development/, "the term-claim book is cited");
  assert.equal(week4.renderedCitations.length, 1, "Express week gained a citation");
  assert.equal(ejs.renderedCitations.length, 0, "EJS week stays honest-empty: no catalog record mentions EJS");

  const entries = outcome.summary.assumeContext.entries;
  assert.equal(entries.length, 2, "only the two term-matching weeks were assumed");
  const nodeEntry = entries.find(entry => entry.rowIndex === 0);
  assert.equal(nodeEntry.assumed, true);
  assert.equal(nodeEntry.assumedReason, "context_assume_term_match");
  assert.equal(nodeEntry.reason, 'assumed_context: matched "node.js" in record; not evidence-verified');
  assert.equal(nodeEntry.matchedField, "description");
  assert.equal(nodeEntry.sourceId, "bfullstack");

  const transparency = events.filter(event => event.type === "grounding_gap" && event.message.startsWith("Assumed-context match for "));
  assert.equal(transparency.length, 2, "one INFO event per assumed citation");
  assert.ok(transparency.some(event => event.message ===
    `Assumed-context match for Week 2-3: "${FULLSTACK}" matched on "node.js" (evidence floor relaxed).`),
    "the exact honesty wording is visible in the events vocabulary");
  assert.ok(helperCalls.length > 0, "the bypass helper was actually invoked on the flag-on path");
});

test("§115: an assumed entry spends no judge call — a flag-off replay uses the same assessment budget", async () => {
  const on = await runChain({ assume: true });
  const off = await runChain({ assume: false });
  assert.equal(on.outcome.summary.assumeContext.candidatesAccepted, 2);
  assert.equal(on.assessmentRun.stats.calls, off.assessmentRun.stats.calls,
    "accepting by term claim adds zero §112 judge calls");
  assert.equal(off.outcome.mappings.every(mapping => mapping.renderedCitations.length === 0), true,
    "flag-off keeps the honest refusals");
});

// ---------------------------------------------------------------------------
// B. Noise guard: generic scaffolding never qualifies.
// ---------------------------------------------------------------------------
test("§115: generic-token-only weeks and records do not qualify (noise guard)", async () => {
  const genericRows = [{ week: "Week 1", topic: "<p>What is Web Design Basics?</p><ul><li>pages, views, syntax and layouts overview</li></ul>", refs: "" }];
  const genericBook = () => book("bgeneric", "Pages and Views", "An overview of what forms, syntax, layouts, pages, views and design are for the web.");
  const events = [];
  const { outcome } = await runChain({ rows: genericRows, candidates: [genericBook()], onEvent: (type, message) => events.push({ type, message }) });

  assert.deepEqual(realAssume.distinctiveTerms("What is Web Design Basics?; pages, views, syntax and layouts overview"), [],
    "the generic week has zero distinctive terms — question words and code scaffolding are stopwords");
  assert.deepEqual(realAssume.distinctiveTerms("What is EJS? EJS syntax; layouts and partials"), ["ejs"],
    "the authored EJS week yields only the technology token, not syntax/layout scaffolding");
  assert.equal(outcome.summary.assumeContext, undefined, "no assume audit block is attached");
  assert.equal(outcome.mappings[0].renderedCitations.length, 0, "the cell stays empty");
  assert.ok(!events.some(event => typeof event.message === "string" && event.message.startsWith("Assumed-context match for ")), "no false-positive event");
});

// ---------------------------------------------------------------------------
// C. Cap and additivity survive the relaxed floor.
// ---------------------------------------------------------------------------
test("§115: the existing ≤3/week cap is enforced at acceptance", async () => {
  const rows = [NODE_ROWS()[0]];
  const candidates = Array.from({ length: 6 }, (_, index) =>
    book(`bfull${index}`, `Full-Stack Guide ${index}`, `Covers Node.js and Express in chapter ${index}.`, 0.2 + index / 100));
  const { outcome } = await runChain({ rows, candidates });
  assert.equal(outcome.mappings[0].renderedCitations.length, 3, "exactly the per-week cap, no more");
  assert.equal(outcome.summary.assumeContext.candidatesAccepted, 3);
  assert.equal(outcome.mappings[0].gaps.length, 0);
});

test("§115: fill-missing additivity is preserved — populated cells stay byte-identical", async () => {
  const rows = [...NODE_ROWS(), { week: "Week 10", topic: "Populated week", refs: SAVED }];
  const { outcome, rows: after } = await runChain({ rows, writableRowIndices: new Set([0, 1, 2]) });
  assert.equal(after[3].refs, SAVED, "the already-cited week is untouched");
  assert.equal(outcome.mappings.length, 3, "only the three empty weeks were planned");
  assert.ok(outcome.mappings.every(mapping => mapping.renderedCitations.length <= 3), "every cell respects the cap");
});

// ---------------------------------------------------------------------------
// D. Flag OFF never reaches the bypass.
// ---------------------------------------------------------------------------
test("§115: flag OFF never invokes the bypass function", async () => {
  const { outcome, helperCalls } = await runChain({ assume: false });
  assert.equal(helperCalls.length, 0, "the term-claim helper is not called at all");
  assert.equal(outcome.summary.assumeContext, undefined, "no audit block, no markings");
  assert.ok(outcome.mappings.every(mapping => mapping.renderedCitations.length === 0), "all weeks stay honestly empty");
});

test("§115: §112 criteria strings remain byte-identical", () => {
  const source = require("node:fs").readFileSync(require.resolve("../src/modules/ai/references/evaluate-topic-evidence"), "utf8");
  assert.match(source, /A compound week scope is judged as one unit, but a single source need not cover every listed concept/);
  assert.match(source, /Broader field adjacency is not concept overlap, and a one- or two-word discipline overlap is not a shared constituent concept\./);
});
