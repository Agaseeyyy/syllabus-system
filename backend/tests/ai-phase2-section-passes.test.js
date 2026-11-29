"use strict";

// §138 Phase 2 — focused, offline tests for the shared section executor, the
// full/auto wave wiring, and the A/B-guarded fill split. No live provider, no
// user draft, no DB write.

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const EXECUTOR = require.resolve("../src/modules/ai/generation/run-section-passes");
const {
  runSectionPasses,
  sectionConcurrency,
  normalizeSectionConcurrency,
  sectionSplitEnabled,
} = require(EXECUTOR);

const tick = () => new Promise(resolve => setImmediate(resolve));

// --- env / kill switches ---------------------------------------------------

test("section concurrency defaults to 2 and accepts only 1..3", () => {
  assert.equal(sectionConcurrency(undefined), 2);
  assert.equal(sectionConcurrency(""), 2);
  assert.equal(sectionConcurrency("1"), 1, "1 = byte-inert legacy sequential");
  assert.equal(sectionConcurrency("2"), 2);
  assert.equal(sectionConcurrency("3"), 3);
  assert.equal(sectionConcurrency("0"), 2, "out-of-range falls back to default");
  assert.equal(sectionConcurrency("4"), 2);
  assert.equal(sectionConcurrency("abc"), 2);
  assert.equal(normalizeSectionConcurrency("3"), 3);
});

test("section split is OFF by default and only explicit truthy values enable it", () => {
  assert.equal(sectionSplitEnabled(undefined), false);
  assert.equal(sectionSplitEnabled(""), false);
  assert.equal(sectionSplitEnabled("false"), false);
  assert.equal(sectionSplitEnabled("off"), false);
  assert.equal(sectionSplitEnabled("true"), true);
  assert.equal(sectionSplitEnabled("1"), true);
  assert.equal(sectionSplitEnabled("TRUE"), true);
});

// --- executor contract -----------------------------------------------------

test("results are returned in INPUT order despite out-of-order completion", async () => {
  const releases = [];
  const passes = ["a", "b", "c"].map(id => ({
    id,
    run: () => new Promise(resolve => releases.push(() => resolve(id.toUpperCase()))),
  }));
  const running = runSectionPasses(passes, { concurrency: 3 });
  await tick();
  assert.equal(releases.length, 3);
  releases[2](); releases[0](); releases[1]();
  const results = await running;
  assert.deepEqual(results.map(result => result.id), ["a", "b", "c"]);
  assert.deepEqual(results.map(result => result.value), ["A", "B", "C"]);
  assert.ok(results.every(result => result.status === "fulfilled" && result.ms >= 0));
});

test("the worker pool never exceeds the concurrency limit", async () => {
  let active = 0;
  let peak = 0;
  const passes = Array.from({ length: 6 }, (_, i) => ({
    id: `s${i}`,
    run: async () => {
      active++; peak = Math.max(peak, active);
      await tick(); await tick();
      active--;
      return i;
    },
  }));
  const results = await runSectionPasses(passes, { concurrency: 2 });
  assert.equal(peak, 2, "at most two sections in flight");
  assert.deepEqual(results.map(result => result.value), [0, 1, 2, 3, 4, 5]);
});

test("all-settled semantics: one rejection never cancels its siblings", async () => {
  const seen = [];
  const passes = ["a", "b", "c", "d"].map(id => ({
    id,
    run: async () => {
      seen.push(id);
      if (id === "b") throw new Error("provider rejected section b");
      await tick();
      return id;
    },
  }));
  const results = await runSectionPasses(passes, { concurrency: 2 });
  assert.deepEqual(seen.sort(), ["a", "b", "c", "d"], "no sibling was cancelled");
  assert.equal(results.length, 4);
  assert.deepEqual(results.map(result => result.status), ["fulfilled", "rejected", "fulfilled", "fulfilled"]);
  assert.match(String(results[1].reason?.message), /section b/);
});

test("a 429 is retried once, degrades to sequential, and drops no section", async () => {
  const events = [];
  let attempts = 0;
  const seen = [];
  const passes = Array.from({ length: 4 }, (_, i) => ({
    id: `s${i}`,
    run: async () => {
      seen.push(`s${i}`);
      attempts++;
      if (attempts === 1) { const e = new Error("provider rate limit 429"); e.status = 429; throw e; }
      await tick();
      return i;
    },
  }));
  const strike = { hit: false };
  const results = await runSectionPasses(passes, {
    concurrency: 3, retryBackoffMs: 0, parallelStrike: strike, degradeOnTtfb: true,
    onEvent: (type, message) => events.push({ type, message: String(message) }),
  });
  assert.equal(attempts, 5, "exactly one retry for the 429 hit, four original passes");
  assert.equal(results.length, 4);
  assert.ok(results.every(result => result.status === "fulfilled"), "no section dropped");
  assert.deepEqual(results.map(result => result.value), [0, 1, 2, 3]);
  assert.equal(strike.hit, true, "parallelStrike is flipped under load");
  assert.ok(events.some(event => event.type === "parallel_strike" && /sequential/.test(event.message)));
});

test("TTFB under load emits parallel_strike and per-section phase_timing entries", async () => {
  const events = [];
  let calls = 0;
  const passes = ["x", "y"].map(id => ({ id, run: async () => {
    calls++;
    if (calls === 1) throw new Error("LLM TTFB timeout: concurrent request queued");
    await tick();
    return id;
  } }));
  const strike = { hit: false };
  const results = await runSectionPasses(passes, {
    concurrency: 2, retryBackoffMs: 0, parallelStrike: strike,
    degradeOnTtfb: true, route: "fill", onEvent: (type, message) => events.push({ type, message }),
  });
  assert.deepEqual(results.map(result => result.status), ["fulfilled", "fulfilled"]);
  assert.equal(strike.hit, true);
  assert.ok(events.some(event => event.type === "parallel_strike"));
  const timings = events.filter(event => event.type === "phase_timing" && /^section\./.test(event.message.phase));
  assert.equal(timings.length, 2);
  assert.ok(timings.every(entry => entry.message.route === "fill" && entry.message.ms >= 0 && entry.message.endedAt));
});

test("concurrency=1 is strictly sequential with no strike or retry", async () => {
  const events = [];
  let active = 0;
  let peak = 0;
  const passes = Array.from({ length: 3 }, (_, i) => ({ id: `s${i}`, run: async () => {
    active++; peak = Math.max(peak, active);
    await tick();
    active--;
    return i;
  } }));
  const strike = { hit: false };
  const results = await runSectionPasses(passes, {
    concurrency: 1, parallelStrike: strike, degradeOnTtfb: true,
    onEvent: (type, message) => events.push({ type, message }),
  });
  assert.equal(peak, 1);
  assert.equal(strike.hit, false, "legacy path never strikes");
  assert.equal(events.some(event => event.type === "parallel_strike"), false);
  assert.deepEqual(results.map(result => result.value), [0, 1, 2]);
});

test("fail-fast reports unstarted passes as rejected instead of leaving holes", async () => {
  const passes = Array.from({ length: 4 }, (_, i) => ({ id: `s${i}`, run: async () => {
    if (i === 0) throw new Error("fatal section");
    await tick();
    return i;
  } }));
  const results = await runSectionPasses(passes, { concurrency: 1, settle: "fail-fast" });
  assert.equal(results.length, 4);
  assert.ok(results.every(result => result.status !== undefined), "no undefined hole");
  assert.equal(results.filter(result => result.status === "rejected").length, 4);
});

test("deps are respected: a pass waits for its declared predecessors", async () => {
  const order = [];
  const results = await runSectionPasses([
    { id: "co", run: async () => { order.push("co"); return "co"; } },
    { id: "lp", deps: ["co"], run: async () => { order.push("lp"); return "lp"; } },
  ], { concurrency: 2 });
  assert.deepEqual(order, ["co", "lp"]);
  assert.deepEqual(results.map(result => result.value), ["co", "lp"]);
});

// --- split-fill orchestration ---------------------------------------------

const servicePath = require.resolve("../src/modules/ai/ai.service");
const llmCallPath = require.resolve("../src/modules/ai/llm/llm-call");
const queuePath = require.resolve("../src/modules/ai/queue");

function loadSplitService(attempts) {
  const savedService = require.cache[servicePath];
  const savedLlm = require.cache[llmCallPath];
  const savedQueue = require.cache[queuePath];
  let call = 0;
  const realLlm = require(llmCallPath);
  const realQueue = require(queuePath);
  require.cache[llmCallPath] = { id: llmCallPath, filename: llmCallPath, loaded: true, exports: {
    ...realLlm,
    generateOnce: async () => ({}),
    generateChunkWithRetry: async options => {
      const output = attempts[Math.min(call++, attempts.length - 1)];
      return typeof output === "function" ? output(options) : structuredClone(output);
    },
  } };
  require.cache[queuePath] = { id: queuePath, filename: queuePath, loaded: true, exports: {
    ...realQueue, enqueue: async ({ fn }) => fn(),
  } };
  delete require.cache[servicePath];
  const service = require(servicePath);
  if (savedService) require.cache[servicePath] = savedService; else delete require.cache[servicePath];
  if (savedLlm) require.cache[llmCallPath] = savedLlm; else delete require.cache[llmCallPath];
  if (savedQueue) require.cache[queuePath] = savedQueue; else delete require.cache[queuePath];
  return service;
}

const sectionArgs = () => ({ signal: undefined, llmModel: null, systemPrompt: "s", syllabusPrompt: "p",
  zodSchema: {}, structure: { variables: [], loops: [] }, schemaOptions: {}, tools: {}, toolTexts: [], loops: [] });

test("split generation merges in INPUT order and authorizes only each section key", async () => {
  const service = loadSplitService([
    { course_outcomes: ["CO1"], learning_plan: ["LP"], unauthorized: "no" },
    { learning_plan: ["LP"], course_outcomes: ["CO1"] },
    { course_assessment_measures: "CAM" },
    { continuous_quality_improvement_measures: "CQI" },
  ]);
  const keys = ["course_outcomes", "learning_plan", "course_assessment_measures", "continuous_quality_improvement_measures"];
  const result = await service.runSplitSectionGeneration({
    keys,
    concurrency: 2,
    generateSection: async (key) => service.generateSingleCallWithQualityRetry({
      ...sectionArgs(),
      zodSchema: {},
      schemaOptions: { mode: "segment", includeKeys: [key] },
    }),
  });
  assert.deepEqual(Object.keys(result), keys, "input order preserved, no unauthorized key");
  assert.deepEqual(result.course_outcomes, ["CO1"]);
  assert.equal(result.continuous_quality_improvement_measures, "CQI");
});

test("split generation enforces the concurrency cap across section passes", async () => {
  const service = loadSplitService([{ a: 1 }, { b: 2 }, { c: 3 }]);
  let active = 0;
  let peak = 0;
  const result = await service.runSplitSectionGeneration({
    keys: ["a", "b", "c"],
    concurrency: 2,
    generateSection: async (key) => {
      active++; peak = Math.max(peak, active);
      await tick(); await tick();
      active--;
      return { [key]: key.toUpperCase() };
    },
  });
  assert.equal(peak, 2);
  assert.deepEqual(result, { a: "A", b: "B", c: "C" });
});

test("split generation settles all passes and fails closed on a missing section", async () => {
  const service = loadSplitService([{ a: 1 }]);
  const seen = [];
  await assert.rejects(service.runSplitSectionGeneration({
    keys: ["a", "b", "c"],
    concurrency: 2,
    generateSection: async (key) => {
      seen.push(key);
      if (key === "b") throw new Error("section b failed");
      return { [key]: key };
    },
  }), error => {
    assert.equal(error.reasonCode, "SECTION_GENERATION_FAILED");
    assert.deepEqual(error.failures.map(failure => failure.key), ["b"]);
    return true;
  });
  assert.deepEqual(seen.sort(), ["a", "b", "c"], "the failure did not cancel sibling sections");
});

test("a split pass that omits its own key is a rejection, never a dropped section", async () => {
  const service = loadSplitService([{ a: 1 }]);
  await assert.rejects(service.runSplitSectionGeneration({
    keys: ["a"],
    concurrency: 1,
    generateSection: async () => ({ other: "value" }),
  }), error => {
    assert.equal(error.reasonCode, "SECTION_GENERATION_FAILED");
    assert.match(String(error.failures[0].reason?.message), /did not include authorized section "a"/);
    return true;
  });
});

// --- full/auto wave wiring -------------------------------------------------

const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");

async function runFullWave(envConcurrency) {
  const originalLoad = Module._load;
  const calls = [];
  const overrides = [];
  const realTemplates = require("../src/modules/templates");
  const realPost = require("../src/modules/ai/generation/reference-postprocess");
  const realOutput = require("../src/modules/ai/generation/output-quality");
  const realReferences = require("../src/modules/ai/references");
  const stubs = {
    "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "",
      pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false, buildWeek1OrientationRule: () => "" },
    "../llm/llm-call": { generateChunkWithRetry: async options => {
      const keys = options.schemaOptions.includeKeys ?? [];
      calls.push({ keys, parallel: Boolean(options.parallelStrike) });
      await tick();
      return Object.fromEntries(keys.map(key => [key, "Generated"]));
    }, generateOnce: async () => ({}) },
    "./output-quality": { ...realOutput, activeLoopsFor: () => [], findRowDefects: () => [],
      findRubricStructureErrors: () => [], buildQualityFeedback: () => "", findScheduleContiguityDefects: () => [] },
    "../../templates": realTemplates,
    "../../../shared/lib/llm-client": { ...require("../src/shared/lib/llm-client"), setTtfbTimeoutOverride: (ms) => { overrides.push(ms); } },
    "../references": { ...realReferences, anchoredTopicTexts: async texts => texts ?? [] },
    "./reference-postprocess": { ...realPost, planSectionReferenceCitations: async () => {},
      normalizeDeterministicOutputFormatting: () => {} },
    "./document-context": { createDocumentContext: () => ({ prompt: "", tools: {}, readKeys: new Set(), validate: () => {} }) },
    "./scheduled-blocks": { buildScheduledBlocks: () => [], validateOutlineSchedule: () => {}, projectScheduledOutline: () => ({}) },
    "../guard/instruction-scrub": { scrubInstructionBleed: () => {} },
  };
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === generationPath && Object.hasOwn(stubs, request)) return stubs[request];
    return originalLoad.call(this, request, parent, ...args);
  };
  const saved = process.env.AI_SECTION_CONCURRENCY;
  if (envConcurrency === undefined) delete process.env.AI_SECTION_CONCURRENCY;
  else process.env.AI_SECTION_CONCURRENCY = envConcurrency;
  try {
    delete require.cache[generationPath];
    const { generateFullChunked } = require(generationPath);
    const structure = {
      variables: [
        { name: "code", semantic: { role: "generic", confirmed: true } },
        { name: "course_outcomes", semantic: { role: "course_outcomes", confirmed: true } },
      ],
      loops: [],
    };
    const result = await generateFullChunked({ structure, includeKeys: ["code", "course_outcomes"],
      basePromptArgs: {}, schemaOptions: {}, contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 } });
    return { result, calls, overrides };
  } finally {
    Module._load = originalLoad;
    if (saved === undefined) delete process.env.AI_SECTION_CONCURRENCY;
    else process.env.AI_SECTION_CONCURRENCY = saved;
  }
}

test("full/auto concurrency=1 keeps the legacy sequential wave (no parallel flag, no TTFB override)", async () => {
  const { calls, overrides } = await runFullWave("1");
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call.parallel === false), "no parallelStrike is passed to the model call");
  assert.deepEqual(overrides, [], "legacy path never sets the parallel TTFB override");
});

test("full/auto default concurrency=2 keeps the parallel wave semantics", async () => {
  const { calls, overrides } = await runFullWave("2");
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call.parallel === true), "both tier-1 chunks use the parallel attempt");
  assert.ok(overrides.some(ms => typeof ms === "number" && ms > 0), "a parallel TTFB override is set");
  assert.equal(overrides.at(-1), null, "solo deadline restored after the wave");
});
