"use strict";

// LIVE CITATION PROGRESS — observability only. These tests pin the progress
// contract (ordered prefix, honest week labels, bounded emits, kill switch)
// without touching a provider, a database, or any planner decision.

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const net = require("node:net");
const tls = require("node:tls");

// No database at module load or during the offline fixtures.
const originalLoad = Module._load;
Module._load = function (request, parent, ...args) {
  if (request.endsWith("shared/lib/db")) return { prisma: { book: { findMany: async () => [], count: async () => 0 } } };
  return originalLoad.call(this, request, parent, ...args);
};

const violations = [];
net.Socket.prototype.connect = function () { violations.push("net.Socket.connect"); throw new Error("network blocked in offline fixtures"); };
tls.connect = function () { violations.push("tls.connect"); throw new Error("network blocked in offline fixtures"); };
global.fetch = function () { violations.push("fetch"); return Promise.reject(new Error("network blocked in offline fixtures")); };
test.after(() => { assert.deepEqual(violations, [], `offline fixtures reached a real boundary: ${violations.join(", ")}`); });

const { createCitationProgressReporter, citationProgressEnabled, MIN_EMIT_INTERVAL_MS, CITATION_STAGES } =
  require("../src/modules/ai/references/citation-progress");
const { planSectionReferenceCitations } = require("../src/modules/ai/generation/reference-postprocess");
const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");

const ON = { AI_CITATION_PROGRESS: "true" };
const OFF = { AI_CITATION_PROGRESS: "false" };

function withClock(run) {
  const realNow = Date.now;
  let now = 1000;
  Date.now = () => now;
  try { return run({ advance: ms => { now += ms; } }); }
  finally { Date.now = realNow; }
}

function assertContract(progress) {
  assert.ok(Array.isArray(progress.steps), "steps is an array");
  assert.ok(Array.isArray(progress.done), "done is an array");
  assert.equal(progress.total, progress.steps.length, "total is the step count");
  assert.deepEqual(progress.done, progress.steps.slice(0, progress.done.length), "done is an ordered prefix of steps");
  assert.ok(progress.current === null || progress.steps.includes(progress.current), "current is a step or null");
  assert.equal(progress.current, progress.steps[progress.done.length] ?? null, "one active step at the prefix boundary");
}

// ---------------------------------------------------------------------------
// A. Flag semantics — read per call, default on, only explicit false disables.
// ---------------------------------------------------------------------------
test("AI_CITATION_PROGRESS defaults on and only an explicit false disables it", () => {
  assert.equal(citationProgressEnabled({}), true);
  assert.equal(citationProgressEnabled({ AI_CITATION_PROGRESS: "" }), true);
  assert.equal(citationProgressEnabled({ AI_CITATION_PROGRESS: "TRUE" }), true);
  assert.equal(citationProgressEnabled(OFF), false);
  assert.equal(createCitationProgressReporter(() => {}, OFF), null, "false creates no reporter at all");
  assert.equal(createCitationProgressReporter(null, ON), null, "no onProgress creates no reporter");
  const env = { AI_CITATION_PROGRESS: "false" };
  assert.equal(createCitationProgressReporter(() => {}, env), null);
  env.AI_CITATION_PROGRESS = "true";
  assert.ok(createCitationProgressReporter(() => {}, env), "the next call sees the flipped flag (no caching)");
});

// ---------------------------------------------------------------------------
// B. Status contract and honest per-week labels.
// ---------------------------------------------------------------------------
test("every emitted state keeps done an ordered prefix and one active step", () => withClock(({ advance }) => {
  const seen = [];
  const reporter = createCitationProgressReporter(progress => { seen.push(progress); }, ON);
  reporter.start();
  reporter.setWeeks(["Week 1", "Week 3 – 4", "Week 8"], ["Week 9"]);
  reporter.planningDone();
  for (const label of ["Week 1", "Week 3 – 4", "Week 8"]) { reporter.weekDone(label); advance(MIN_EMIT_INTERVAL_MS + 1); }
  reporter.finish(["Week 1", "Week 3 – 4", "Week 8"]);
  assert.ok(seen.length >= 3, "several distinct states were emitted");
  seen.forEach(assertContract);
  assert.deepEqual(seen[0], {
    steps: ["section", "Planning citations", "Searching catalog", "Finalizing references"],
    done: ["section"], current: "Planning citations", total: 4,
  }, "the section step is done when citations open");
  const withWeeks = seen.find(state => state.steps.includes("Week 3 – 4"));
  assert.ok(withWeeks, "real week labels are surfaced as steps");
  assert.deepEqual(withWeeks.steps.slice(3), ["Week 1", "Week 3 – 4", "Week 8", "Finalizing references"]);
  const finalState = seen[seen.length - 1];
  assert.equal(finalState.current, "Finalizing references", "the phase finishes on finalization");
  assert.deepEqual(finalState.done, finalState.steps.slice(0, -1));
}));

test("duplicate week labels collapse; skipped/exhausted weeks advance honestly", () => withClock(({ advance }) => {
  const seen = [];
  const reporter = createCitationProgressReporter(progress => seen.push(progress), ON);
  reporter.start();
  reporter.setWeeks(["Week 1", "Week 1", "Week 3 – 4"], ["Week 3 – 4"]);
  reporter.planningDone();
  advance(MIN_EMIT_INTERVAL_MS + 1);
  reporter.weekDone("Week 1");
  reporter.finish(["Week 1", "Week 3 – 4"]);
  const last = seen[seen.length - 1];
  assert.equal(last.steps.filter(label => label === "Week 1").length, 1, "no duplicate week steps");
  assert.deepEqual(last.done.slice(3), ["Week 1", "Week 3 – 4"], "resolved and skipped weeks are both done");
  seen.forEach(assertContract);
}));

// ---------------------------------------------------------------------------
// C. Update bounds and phase lifetime.
// ---------------------------------------------------------------------------
test("emits are bounded to about one per second and stop after finish", () => withClock(({ advance }) => {
  let calls = 0;
  const reporter = createCitationProgressReporter(() => { calls++; }, ON);
  reporter.start(); // forced phase-open emit
  assert.equal(calls, 1);
  const labels = Array.from({ length: 21 }, (_, i) => `Week ${i + 1}`);
  reporter.setWeeks(labels);
  for (const label of labels.slice(0, 20)) { reporter.weekDone(label); }
  assert.equal(calls, 1, "twenty same-tick updates collapse into one");
  reporter.weekDone("Week 22");
  assert.equal(calls, 1, "an unknown label changes nothing");
  advance(MIN_EMIT_INTERVAL_MS + 1);
  reporter.weekDone("Week 21");
  assert.equal(calls, 2, "one emit after a full interval");
  reporter.finish(labels);
  assert.equal(calls, 2, "no duplicate phase-close emit when the final state is already current");
  reporter.weekDone("late");
  reporter.planningDone();
  reporter.setWeeks(["Week X"]);
  assert.equal(calls, 2, "no reporter call can emit after the phase ends");
}));

test("a throwing onProgress callback can never fail planning", () => withClock(() => {
  const reporter = createCitationProgressReporter(() => { throw new Error("job store unavailable"); }, ON);
  assert.doesNotThrow(() => {
    reporter.start();
    reporter.setWeeks(["Week 1"]);
    reporter.planningDone();
    reporter.weekDone("Week 1");
    reporter.finish(["Week 1"]);
  });
}));

// ---------------------------------------------------------------------------
// D. Threading through the single-call postprocessor + kill switch.
// ---------------------------------------------------------------------------
const plannerPath = require.resolve("../src/modules/ai/references/topic-citation-planner");
const STRUCTURE = () => ({
  variables: [{ name: "references", semantic: { role: "references", confirmed: true }, referencePurpose: "additional" }],
  loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
    { name: "week", semantic: { role: "week_range", confirmed: true } },
    { name: "topic", semantic: { role: "learning_content", confirmed: true } },
    { name: "refs", semantic: { role: "references", confirmed: true } },
  ] }],
});
const ROWS = () => [
  { _rowId: "r0", week: "Week 1", topic: "Course orientation to web systems", refs: "" },
  { _rowId: "r1", week: "Week 3 – 4", topic: "Server-side scripting with PHP and MySQL", refs: "" },
];
const CURRENT = () => ({ references: "", learning_plan: ROWS() });

async function capturePlannerOptions(env, onProgress = null) {
  const previousEnv = process.env.AI_CITATION_PROGRESS;
  if (env.AI_CITATION_PROGRESS === undefined) delete process.env.AI_CITATION_PROGRESS;
  else process.env.AI_CITATION_PROGRESS = env.AI_CITATION_PROGRESS;
  const cached = require.cache[plannerPath];
  const bookLookup = require("../src/modules/book-lookup");
  const originalResolver = bookLookup.resolveCatalogCandidates;
  bookLookup.resolveCatalogCandidates = async () => [];
  let captured = null;
  require.cache[plannerPath] = { id: plannerPath, filename: plannerPath, loaded: true, exports: {
    // Deterministic stand-in: record options and mutate the candidate exactly
    // the same way on both sides of the flag (no provider, no DB).
    planWeeklyCitations: async (rows, columns, opts) => {
      captured = opts;
      rows[0].refs = "Duckett, Jon. 2022. PHP & MySQL.";
      return { mappings: [], referenceText: "", summary: {} };
    },
  } };
  try {
    const result = { references: "", learning_plan: ROWS() };
    await planSectionReferenceCitations(result, STRUCTURE(), {
      currentContents: CURRENT(), allowedKeys: ["learning_plan"],
      instruction: "Fill every empty cell in the learning plan.", citationRequest: defaultCitationRequest(),
      onProgress,
    });
    return { captured, result };
  } finally {
    if (cached) require.cache[plannerPath] = cached;
    else delete require.cache[plannerPath];
    bookLookup.resolveCatalogCandidates = originalResolver;
    if (previousEnv === undefined) delete process.env.AI_CITATION_PROGRESS;
    else process.env.AI_CITATION_PROGRESS = previousEnv;
  }
}

test("onProgress is threaded into planWeeklyCitations only when enabled", async () => {
  const emitted = [];
  const reporter = createCitationProgressReporter(progress => emitted.push(progress), ON);
  const { captured } = await capturePlannerOptions(ON, reporter);
  assert.ok(captured, "the planner was reached");
  assert.equal(typeof captured.onProgress, "function", "the reporter reaches the planner options");
  assert.equal(typeof captured.onProgress.setWeeks, "function");
  assert.equal(typeof captured.onProgress.weekDone, "function");
  assert.equal(typeof captured.onProgress.finish, "function");
  assert.deepEqual(emitted, [], "the postprocessor itself emits nothing — the planner owns the phases");
});

test("AI_CITATION_PROGRESS=false emits zero citation progress calls and passes no reporter", async () => {
  const emitted = [];
  const reporter = createCitationProgressReporter(progress => emitted.push(progress), OFF);
  assert.equal(reporter, null);
  const { captured } = await capturePlannerOptions(OFF, null);
  assert.ok(captured, "the planner was still reached");
  assert.equal(captured.onProgress, null, "disabled runs carry no reporter into the planner");
  assert.deepEqual(emitted, [], "zero citation progress calls");
});

test("citation output is byte-identical with progress on and off (same fixture)", async () => {
  const withOn = await capturePlannerOptions(ON, createCitationProgressReporter(() => {}, ON));
  const withOff = await capturePlannerOptions(OFF, null);
  assert.deepEqual(withOn.result, withOff.result, "the generated candidate is unchanged by observability");
  assert.deepEqual(withOn.captured.requirements, withOff.captured.requirements, "planner requirements are unchanged");
  assert.equal(withOn.captured.citationScope, withOff.captured.citationScope);
  assert.equal(withOn.captured.noSelectionWeekAdd, withOff.captured.noSelectionWeekAdd);
});

// ---------------------------------------------------------------------------
// E. The real planner surfaces real requirement week labels.
// ---------------------------------------------------------------------------
test("the real planner emits steps with the requirement's actual week label", async () => {
  const originalLoad = Module._load;
  Module._load = function (request, parent, ...args) {
    if (request.endsWith("shared/lib/db")) return { prisma: { book: { findMany: async () => [] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  const { planWeeklyCitations } = require("../src/modules/ai/references/topic-citation-planner");
  Module._load = originalLoad;

  const seen = [];
  const reporter = createCitationProgressReporter(progress => seen.push(progress), ON);
  const row = { week: "Weeks 6-7", topic: "Needs assessment techniques and instruments", refs: "" };
  const book = { id: "b1", title: "Research Methods in Practice", description: "Needs assessment techniques and instruments are explained.",
    publishYear: 2023, sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=1"],
    rawData: { tableOfContents: [] }, authors: [{ name: "Dane, Francis C." }] };
  const callModel = async ({ syllabusPrompt }) => {
    const payload = JSON.parse(syllabusPrompt);
    return { decisions: (payload.cases ?? []).map(item => ({ id: item.id, verdict: "unsupported",
      quote: "", sameInstructionalMeaning: false, substantiveCoverage: false, coverageRelation: "none", reason: "Not supported." })) };
  };
  reporter.start();
  const outcome = await planWeeklyCitations([row], { weekField: "week", topicField: "topic", referencesField: "refs" }, {
    citationScope: "week", selectedBooks: [book], priorityBookIds: ["b1"], exclusiveBooks: true,
    referenceText: "", courseSubject: { title: "Methods of Research", code: "ITA 315", description: "" },
    callModel, onProgress: reporter,
  });
  assert.ok(outcome, "the real planner returned a result");
  assert.ok(seen.length >= 2, "planning opened and closed a phase");
  seen.forEach(assertContract);
  assert.ok(seen.some(state => state.steps.includes("Weeks 6-7")), "the step label is the row's real week text");
  assert.equal(seen[seen.length - 1].current, CITATION_STAGES.finalizing, "the last state is finalization");
});
