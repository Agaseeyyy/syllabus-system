"use strict";

// §143 — bounded WEEK-level judge batches on the unified fill route.
// Offline fixtures: no provider, no network, no database. Catalog discovery,
// DB author lookup and the assessor are stubbed; every filter, evidence builder,
// cap, scheduler and gap classifier is the real code.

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

const COLUMNS = { weekField: "week", topicField: "topic", referencesField: "refs" };
const COURSE = { title: "Web System and Technologies 3", code: "ITEC 321", description: "Web application development." };
const PATH_STATUSES = { title: "completed", vector: "completed", description: "completed", contents: "completed", subjects: "completed", chunks: "completed" };
const POLICY = citationPolicy(defaultCitationRequest(), []);
const ENV_KEYS = ["REFERENCE_WEEK_GAP_DISCOVERY", "WEEK_GAP_MAX_WEEKS", "WEEK_GAP_TOP_K", "WEEK_GAP_TIMEOUT_MS", "WEEK_GAP_TOTAL_BUDGET_MS",
  "CITATION_UNIFIED_CHAIN", "AI_JUDGE_CONCURRENCY", "AI_JUDGE_RETRY_BACKOFF_MS"];

function book(id, query) {
  return { id, title: `Catalog source ${id}`, subtitle: null,
    description: `${query}. Detailed treatment of the named constituent concepts and methods.`,
    publishYear: 2023, publisher: "Academic Press", isbn10: null, isbn13: null, sourceTags: ["CSPC_LIBRARY"],
    sourceUrls: [`https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=${id}`],
    rawData: { tableOfContents: [`Chapter 1 — ${query}`] }, authors: [{ name: "Credited Author" }] };
}

async function runChain({ weekCount = 9, concurrency = "3", maxCalls = 32, first429 = false, onEvent = null, delayMs = 20 }) {
  const saved = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
  for (const key of ENV_KEYS) delete process.env[key];
  process.env.AI_JUDGE_CONCURRENCY = concurrency;
  process.env.AI_JUDGE_RETRY_BACKOFF_MS = "0";
  process.env.WEEK_GAP_TOP_K = "10";
  const searches = [];
  const originalLoad = Module._load;
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === plannerPath && request === "../../book-lookup") {
      return {
        classifyProvenance: require("../src/modules/book-lookup/utils/evidence-provenance").classifyProvenance,
        discoverCandidates: async (query, options) => {
          searches.push({ query, limitPerPool: options.limitPerPool });
          return { candidates: Array.from({ length: 10 }, (_, index) => book(`b${searches.length}_${index}`, query)),
            chunksByBookId: new Map(), status: { ...PATH_STATUSES } };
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

  const rows = Array.from({ length: weekCount }, (_, index) => ({
    week: `Week ${index + 1}`,
    topic: `<p>Shared Topic ${index + 1}</p><ul><li>Shared Topic ${index + 1} concepts and methods</li></ul>`,
    refs: "",
  }));
  const requirements = buildTopicRequirements(rows, COLUMNS);
  // Explicit zero backoff: the env value is read at module load, and an
  // unref'd retry timer must not keep a Node test runner alive.
  const assessmentRun = createCitationAssessmentRun({ maxCalls, retryBackoffMs: 0 });
  let inFlight = 0;
  let peakInFlight = 0;
  let judgeCalls = 0;
  let threw429 = false;
  const callModel = async options => {
    const cases = JSON.parse(options.syllabusPrompt).cases ?? [];
    judgeCalls++;
    if (first429 && !threw429) {
      threw429 = true;
      const error = new Error("rate limited by provider (429)");
      error.status = 429;
      throw error;
    }
    inFlight++;
    peakInFlight = Math.max(peakInFlight, inFlight);
    await new Promise(resolve => setTimeout(resolve, delayMs));
    inFlight--;
    return { decisions: cases.map(item => ({
      id: item.id,
      verdict: "unsupported",
      sameInstructionalMeaning: false, substantiveCoverage: false,
      coverageRelation: "none",
      reason: "The excerpt does not teach the required concept.",
    })) };
  };
  try {
    const outcome = await planner(rows, COLUMNS, {
      requirements, referenceText: "", renderedReferenceText: "", sourceMembership: "weekly",
      allowBibliographyAdditions: true, citationPolicy: POLICY, courseSubject: COURSE,
      assessmentRun, decisionCache: assessmentRun.decisionCache, callModel,
      citationScope: "week", noSelectionWeekAdd: true, unifiedRescue: true,
      weekRowCount: weekCount, ...(onEvent ? { onEvent } : {}),
    });
    return { outcome, rows, searches, assessmentRun, peakInFlight, judgeCalls };
  } finally {
    delete require.cache[plannerPath];
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

test("§143: three weeks enter the assessor concurrently (peak 3), results stay in input order", async () => {
  const events = [];
  const { outcome, assessmentRun, peakInFlight } = await runChain({ onEvent: (type, message) => events.push({ type, message }) });
  assert.equal(outcome.summary.weekGapDiscovery.weekConcurrency, 3);
  assert.ok(peakInFlight >= 2, `judge slots overlap (peak ${peakInFlight})`);
  assert.ok(peakInFlight <= 3, `bounded by AI_JUDGE_CONCURRENCY (peak ${peakInFlight})`);
  assert.equal(assessmentRun.stats.peakInFlight, 3, "the shared scheduler reaches all three slots");
  assert.ok(assessmentRun.stats.calls <= 32, "the atomic 32-call allowance is not overshot");
  assert.deepEqual(outcome.mappings.map(mapping => mapping.rowIndex), Array.from({ length: 9 }, (_, i) => i), "mapping order == input order");
  assert.equal(outcome.summary.weekGapDiscovery.weeksAttempted, 9, "no week was dropped");
  const timing = events.find(entry => entry.type === "citation_timing" && entry.message.startsWith("Week-level judge batches (§143):"));
  assert.ok(timing, "a cheap transparency event names the week-level wave");
  assert.match(timing.message, /waves of up to 3 in \d+ms/);
  assert.ok(outcome.summary.weekGapDiscovery.weekBatchElapsedMs >= 0);
});

test("§143: AI_JUDGE_CONCURRENCY=1 restores the sequential legacy behaviour", async () => {
  const { outcome, assessmentRun, peakInFlight } = await runChain({ concurrency: "1", weekCount: 6 });
  assert.equal(outcome.summary.weekGapDiscovery.weekConcurrency, 1);
  assert.equal(peakInFlight, 1, "one judge call in flight at a time");
  assert.equal(assessmentRun.stats.peakInFlight, 1);
  assert.equal(outcome.summary.weekGapDiscovery.weeksAttempted, 6);
});

test("§143: a 2-call allowance stays atomic and every week still reports an honest gap", async () => {
  const { outcome, assessmentRun, judgeCalls } = await runChain({ weekCount: 6, maxCalls: 2 });
  assert.ok(assessmentRun.stats.calls <= 2, `scheduler reserved ${assessmentRun.stats.calls}/2 calls`);
  assert.ok(judgeCalls <= 2, `transport saw ${judgeCalls} calls, no overshoot`);
  assert.equal(outcome.mappings.length, 6, "no week is dropped when the budget ends");
  assert.ok(outcome.mappings.every(mapping => Array.isArray(mapping.gaps)), "every week carries diagnostic gaps");
});

test("§143: a 429 batch is retried once, concurrency degrades and all weeks survive", async () => {
  const { outcome, assessmentRun, judgeCalls } = await runChain({ weekCount: 6, first429: true });
  assert.equal(assessmentRun.stats.degraded, true, "429 flips the scheduler to one slot");
  assert.ok(judgeCalls >= 7, "the first 429 batch was retried (6 batches + 1 retry)");
  assert.equal(outcome.summary.weekGapDiscovery.weeksAttempted, 6, "all weeks were still attempted");
  assert.equal(outcome.mappings.length, 6, "no week is dropped on 429");
});

test("§143: the judge budget degrade is owned by the shared scheduler", async () => {
  const run = createCitationAssessmentRun({ concurrency: 3, retryBackoffMs: 0 });
  let calls = 0;
  const model = async () => {
    calls++;
    if (calls === 1) { const error = new Error("provider 429"); error.status = 429; throw error; }
    return "ok";
  };
  const settled = await Promise.allSettled([run.runModel(model, {}), run.runModel(model, {}), run.runModel(model, {})]);
  assert.deepEqual(settled.map(result => result.status), ["fulfilled", "fulfilled", "fulfilled"]);
  assert.deepEqual(settled.map(result => result.value), ["ok", "ok", "ok"]);
  assert.equal(calls, 4, "one 429 + one retry + two unaffected calls");
  assert.equal(run.stats.degraded, true);
  assert.ok(run.stats.calls <= run.stats.maxCalls);
});
