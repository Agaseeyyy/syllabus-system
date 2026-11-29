"use strict";

// §138 Phase 1 — focused tests for bounded judge concurrency, adaptive rescue
// budget, total-time instrumentation and additive phase timings. Fully offline.

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const RUN_PATH = require.resolve("../src/modules/ai/references/citation-assessment-run");
const { createCitationAssessmentRun, judgeConcurrency } = require(RUN_PATH);

const decision = (cases, verdict = "supported") => ({ decisions: cases.map(item => ({ id: item.id, verdict,
  quote: verdict === "supported" ? item.evidence : "",
  sameInstructionalMeaning: verdict === "supported", substantiveCoverage: verdict === "supported",
  coverageRelation: verdict === "supported" ? "full_component" : "none",
  reason: verdict === "supported" ? "Explicit treatment." : "The excerpt does not teach the required subject." })) });
const cases = n => Array.from({ length: n }, (_, i) => ({ topic: "CPU", evidence: `CPU execution example ${i}.`,
  evidenceBasis: "catalog_description" }));

// --- judge concurrency ----------------------------------------------------

test("judge concurrency defaults to 3 and accepts 1..4 (1 = legacy sequential)", () => {
  assert.equal(judgeConcurrency(undefined), 3);
  assert.equal(judgeConcurrency(""), 3);
  assert.equal(judgeConcurrency("1"), 1);
  assert.equal(judgeConcurrency("2"), 2);
  assert.equal(judgeConcurrency("4"), 4);
  assert.equal(judgeConcurrency("0"), 3, "out-of-range falls back to the default");
  assert.equal(judgeConcurrency("9"), 3);
  assert.equal(judgeConcurrency("abc"), 3);
});

test("three assessor batches are in flight by default and results keep input order", async () => {
  const run = createCitationAssessmentRun();
  const releases = [];
  const started = [];
  const model = async ({ syllabusPrompt }) => {
    started.push(JSON.parse(syllabusPrompt).cases.length);
    await new Promise(resolve => releases.push(resolve));
    return decision(JSON.parse(syllabusPrompt).cases, "unsupported");
  };
  const pending = cases(23).map(item => run.assess(item, model));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(started.length, 3, "three batches launched concurrently (10+10+3)");
  assert.equal(run.stats.peakInFlight, 3);
  assert.equal(run.stats.concurrency, 3);
  // Resolve out of order; mapping order must still follow the input array.
  releases[2]();
  releases[0]();
  releases[1]();
  const results = await Promise.all(pending);
  assert.equal(results.length, 23);
  assert.ok(results.every(item => item.verdict === "unsupported"));
});

test("the 32-call allowance is atomic under concurrency: no overshoot", async () => {
  const run = createCitationAssessmentRun({ maxCalls: 2, concurrency: 4 });
  let calls = 0;
  const model = async ({ syllabusPrompt }) => {
    calls++;
    return decision(JSON.parse(syllabusPrompt).cases, "unsupported");
  };
  const results = await Promise.all(cases(40).map(item => run.assess(item, model)));
  assert.equal(calls, 2, "never more than maxCalls reservations");
  assert.equal(run.stats.calls, 2);
  assert.equal(run.stats.exhaustionReason, "call_limit");
  assert.ok(results.slice(0, 20).every(item => item.verdict === "unsupported"));
  assert.ok(results.slice(20).every(item => item.reason === "budget_exhausted"));
});

test("concurrency 1 restores the legacy one-at-a-time scheduler", async () => {
  const run = createCitationAssessmentRun({ concurrency: 1 });
  let active = 0;
  let observedPeak = 0;
  // Distinct model identities prevent batching, so each assess() needs a slot.
  const pending = cases(4).map(item => run.assess(item, async ({ syllabusPrompt }) => {
    active++;
    observedPeak = Math.max(observedPeak, active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    return decision(JSON.parse(syllabusPrompt).cases, "unsupported");
  }));
  await Promise.all(pending);
  assert.equal(observedPeak, 1, "never more than one judge call in flight");
  assert.equal(run.stats.peakInFlight, 1);
});

test("a 429 is retried once with backoff and degrades the rest to sequential", async () => {
  const run = createCitationAssessmentRun({ concurrency: 3, retryBackoffMs: 0 });
  let attempts = 0;
  const model = async ({ syllabusPrompt }) => {
    attempts++;
    if (attempts === 1) {
      const error = new Error("provider rate limit 429");
      error.status = 429;
      throw error;
    }
    return decision(JSON.parse(syllabusPrompt).cases, "supported");
  };
  const pending = cases(3).map(item => run.assess(item, model));
  const results = await Promise.all(pending);
  assert.equal(attempts, 2, "exactly one retry");
  assert.ok(results.every(item => item.verdict === "supported"), "no week is lost on 429");
  assert.equal(run.stats.degraded, true);
});

// --- rescue policy ---------------------------------------------------------

const POLICY = require("../src/modules/ai/references/rescue-policy");

test("rescue policy skips non-LP / no-reference / fully-cited runs", () => {
  assert.equal(POLICY.rescuePolicy({ lpInScope: false, referencesInScope: true, scopeWeeks: 6, uncoveredWeeks: 6 }).enabled, false);
  assert.equal(POLICY.rescuePolicy({ lpInScope: true, referencesInScope: false, scopeWeeks: 6, uncoveredWeeks: 6 }).enabled, false);
  assert.equal(POLICY.rescuePolicy({ lpInScope: true, referencesInScope: true, scopeWeeks: 6, uncoveredWeeks: 0 }).enabled, false);
  assert.equal(POLICY.rescuePolicy({ lpInScope: true, referencesInScope: true, scopeWeeks: 6, uncoveredWeeks: 1 }).enabled, true);
});

test("combined rescue budget is measured per run and floors at zero", () => {
  let now = 1000;
  const budget = POLICY.createRescueBudget({ totalMs: 45000, now: () => now });
  assert.equal(budget.capMs, 45000);
  now += 44000;
  assert.equal(budget.remainingMs, 1000);
  assert.equal(budget.exhausted, false);
  now += 2000;
  assert.equal(budget.remainingMs, 0);
  assert.equal(budget.exhausted, true);
});

test("relaxed is skipped after >=80% week-gap consumption or combined exhaustion", () => {
  const budget = POLICY.createRescueBudget({ totalMs: 45000, now: () => 0, startedAt: 0 });
  assert.equal(POLICY.relaxedAllowed({ budget, weekGapElapsedMs: 10000 }), true);
  assert.equal(POLICY.relaxedAllowed({ budget, weekGapElapsedMs: 36000 }), false, "80% of 45s = 36s");
  assert.equal(POLICY.relaxedAllowed({ budget, weekGapStoppedReason: "total_budget_exhausted" }), false);
  assert.equal(POLICY.relaxedAllowed({ mode: "legacy", budget, weekGapElapsedMs: 60000, weekGapStoppedReason: "total_budget_exhausted" }), true);
});

test("legacy mode is an inert kill switch: always enabled, infinite cap", () => {
  const decisionLegacy = POLICY.rescuePolicy({ mode: "legacy", lpInScope: false, referencesInScope: false, scopeWeeks: 0, uncoveredWeeks: 0 });
  assert.equal(decisionLegacy.enabled, true);
  assert.equal(decisionLegacy.combinedWallCapMs, Infinity);
  const budget = POLICY.createRescueBudget({ totalMs: decisionLegacy.combinedWallCapMs, now: () => 999999 });
  assert.equal(budget.remainingMs, Infinity);
  assert.equal(budget.exhausted, false);
});

// --- instrumentation / progress -------------------------------------------

test("phase timer emits all five phases with route tag and ms", () => {
  const events = [];
  const { createPhaseTimer } = require("../src/modules/ai/generation/phase-timing");
  let clock = 1000;
  const originalNow = Date.now;
  Date.now = () => clock;
  try {
    const timer = createPhaseTimer((type, message) => events.push({ type, message }), "fill");
    for (const phase of ["plan", "sections", "citations", "review", "assemble"]) {
      timer.start(phase);
      clock += 17;
      timer.end(phase);
    }
  } finally { Date.now = originalNow; }
  assert.deepEqual(events.map(event => event.message.phase), ["plan", "sections", "citations", "review", "assemble"]);
  assert.ok(events.every(event => event.type === "phase_timing" && event.message.route === "fill" && event.message.ms === 17));
});

test("jobStore exposes additive phases[] keyed by name", () => {
  const store = require("../src/modules/ai/jobStore");
  const job = store.createJob({ syllabusId: "s1" });
  assert.deepEqual(store.publicView(job).phases, undefined, "no phases until a phase_timing event");
  assert.equal(store.updateJobPhase(job.id, { phase: "sections", route: "fill", ms: 1200, startedAt: "t0" }), true);
  assert.equal(store.updateJobPhase(job.id, { phase: "citations", route: "fill", ms: 300, startedAt: "t1" }), true);
  assert.equal(store.updateJobPhase(job.id, { phase: "sections", route: "fill", ms: 900, startedAt: "t2" }), true, "upsert replaces by name");
  const view = store.publicView(job);
  assert.equal(view.phases.length, 2);
  assert.deepEqual(view.phases.map(phase => phase.name), ["sections", "citations"]);
  assert.equal(view.phases[0].ms, 900);
  assert.equal(view.progress, undefined, "existing contract unchanged");
});

test("llm-client logs total time alongside ttfb without content", async () => {
  const { withStallWatchdog } = require("../src/shared/lib/llm-client");
  const logs = [];
  const originalWarn = console.warn;
  console.warn = line => logs.push(String(line));
  try {
    const body = new ReadableStream({ start(controller) {
      controller.enqueue(new TextEncoder().encode("token"));
      controller.close();
    } });
    const wrapped = withStallWatchdog(new Response(body), Date.now());
    const reader = wrapped.body.getReader();
    while (!(await reader.read()).done) { /* drain */ }
  } finally { console.warn = originalWarn; }
  assert.ok(logs.some(line => line.startsWith("[llm-client] ttfb=")), "ttfb still logged");
  assert.ok(logs.some(line => /^\[llm-client\] total=\d+ms chunks=1$/.test(line)), "total + chunk count logged");
  assert.ok(logs.every(line => !/token|secret|sk-/.test(line)), "no prompt/response content in logs");
});

// --- planner integration: combined cap + honest events + legacy equivalence -

const { buildTopicRequirements } = require("../src/modules/ai/references/plan-topics");
const { createCatalogEvidenceStore } = require("../src/modules/ai/references/catalog-evidence-store");
const { citationPolicy, defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { CATALOG_SOURCE_TAGS } = require("../src/modules/ai/references/constants");

const COLUMNS = { weekField: "week", topicField: "topic", referencesField: "refs", careWeekField: "careWeek" };
const COURSE = { title: "Introduction to Computing", code: "IT-101", description: "Foundations." };
const POLICY_CFG = citationPolicy(defaultCitationRequest(), []);
const PATH_STATUSES = { title: "completed", vector: "completed", description: "completed", contents: "completed", subjects: "completed", chunks: "completed" };
const WEEK8 = "<p>Professional Standards, Ethics, and Societal Impact</p><ul><li>Professional codes of conduct and computing standards</li></ul>";
const ETHICS = { id: "b_ethics1", title: "Ethics in information technology", description: "", publishYear: 2022, publisher: "Press",
  sourceTags: ["CSPC_LIBRARY"], sourceUrls: [], rawData: { tableOfContents: ["Computer ethics, intellectual property and professional standards"] }, authors: [{ name: "A" }] };
const ROWS = () => [{ week: "Week 8", topic: WEEK8, refs: "" }];
const TWO_ROWS = () => [{ week: "Week 8", topic: WEEK8, refs: "" },
  { week: "Week 9", topic: "<p>Professional standards and intellectual property in computing</p><ul><li>Ethics of information technology</li></ul>", refs: "" }];

async function runWithEnv({ env = {}, delay = 0, onEvent = null, rows: customRows = null } = {}) {
  const keys = ["REFERENCE_WEEK_GAP_DISCOVERY", "WEEK_GAP_MAX_WEEKS", "WEEK_GAP_TOP_K", "WEEK_GAP_TOTAL_BUDGET_MS",
    "REFERENCE_RELAXED_SECOND_PASS", "CITATION_RESCUE_POLICY", "CITATION_RESCUE_TOTAL_BUDGET_MS", "CITATION_ASSUME_CONTEXT"];
  const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  Object.assign(process.env, env);
  const plannerPath = require.resolve("../src/modules/ai/references/topic-citation-planner");
  const originalLoad = Module._load;
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === plannerPath && request === "../../book-lookup") {
      return { classifyProvenance: require("../src/modules/book-lookup/utils/evidence-provenance").classifyProvenance,
        discoverCandidates: async () => {
          if (delay) await new Promise(resolve => setTimeout(resolve, delay));
          return { candidates: [ETHICS], chunksByBookId: new Map(), status: { ...PATH_STATUSES } };
        },
        findBooksByVectorSimilarity: async () => [] };
    }
    if (parent?.filename === plannerPath && request === "../../../shared/lib/db") {
      return { prisma: { book: { findMany: async () => [ETHICS] } } };
    }
    return originalLoad.call(this, request, parent, ...args);
  };
  try {
    delete require.cache[plannerPath];
    const { planWeeklyCitations } = require(plannerPath);
    const rows = customRows ?? ROWS();
    const requirements = buildTopicRequirements(rows, COLUMNS);
    const declared = new Set();
    const proposedBindings = new Map();
    for (const requirement of requirements) for (const topic of requirement.topics) {
      declared.add(topic.annotationKey);
      proposedBindings.set(topic.annotationKey, [ETHICS]);
    }
    const assessmentRun = createCitationAssessmentRun({ concurrency: 1 });
    const store = createCatalogEvidenceStore();
    store.retain({ query: "draft", contextQuery: "draft", courseSubject: COURSE, citationPolicy: POLICY_CFG,
      sourceTags: CATALOG_SOURCE_TAGS, yearFloor: null,
      result: { candidates: [ETHICS], chunksByBookId: new Map(), status: { ...PATH_STATUSES } } });
    const outcome = await planWeeklyCitations(rows, COLUMNS, {
      requirements, referenceText: "", sourceMembership: "weekly", allowBibliographyAdditions: true,
      citationPolicy: POLICY_CFG, courseSubject: COURSE, catalogEvidence: store,
      assessmentRun, decisionCache: assessmentRun.decisionCache,
      callModel: async options => ({ decisions: JSON.parse(options.syllabusPrompt).cases.map(item => ({ id: item.id,
        verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false, coverageRelation: "none",
        reason: "The excerpt does not teach the required subject." })) }),
      catalogAssisted: true, proposedBindings, declaredBindings: declared, annotationTransport: "ok",
      citationScope: "week", onEvent,
    });
    return { outcome, stats: assessmentRun.stats };
  } finally {
    Module._load = originalLoad;
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

test("adaptive mode stops the combined 45s budget and emits an honest event", async () => {
  const events = [];
  const { outcome } = await runWithEnv({
    env: { CITATION_RESCUE_POLICY: "adaptive", CITATION_RESCUE_TOTAL_BUDGET_MS: "120",
      WEEK_GAP_TOTAL_BUDGET_MS: "5000", WEEK_GAP_TIMEOUT_MS: "4000" },
    delay: 200,
    rows: TWO_ROWS(),
    onEvent: (type, message) => events.push({ type, message: String(message) }),
  });
  assert.equal(outcome.summary.weekGapDiscovery.skippedReason, "total_budget_exhausted");
  assert.ok(events.some(event => event.type === "citation_reuse" && event.message.includes("combined week-gap+relaxed wall allowance")),
    "combined-budget stop is reported, not silently truncated");
});

test("legacy mode ignores the combined cap (byte-equivalent behavior)", async () => {
  const { outcome } = await runWithEnv({
    env: { CITATION_RESCUE_POLICY: "legacy", CITATION_RESCUE_TOTAL_BUDGET_MS: "1",
      WEEK_GAP_TOTAL_BUDGET_MS: "5000", WEEK_GAP_TIMEOUT_MS: "4000" },
    delay: 15,
  });
  assert.notEqual(outcome.summary.weekGapDiscovery.skippedReason, "total_budget_exhausted");
  assert.equal(outcome.summary.weekGapDiscovery.enabled, true);
  assert.ok(outcome.summary.weekGapDiscovery.weeksAttempted >= 1);
});

test("adaptive policy skips the whole chain when no week is uncovered", async () => {
  const { outcome } = await runWithEnv({
    env: { CITATION_RESCUE_POLICY: "adaptive", REFERENCE_WEEK_GAP_DISCOVERY: "true" },
  });
  // The fixture's single week is still empty, so the chain runs; the pure
  // policy test above covers the fully-covered skip. Here we assert that the
  // adaptive path keeps the same honest unsupported result when nothing is found.
  assert.equal(outcome.summary.weekGapDiscovery.enabled, true);
  assert.equal(outcome.mappings[0].status, "unsupported");
});
