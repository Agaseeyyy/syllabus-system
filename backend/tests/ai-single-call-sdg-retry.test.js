"use strict";

// Production-wiring regression for the single-call output quality retry. This
// is the path that used to bypass the chunked JSON/SDG recovery ladder. The
// regression drives the REAL generateSingleCallWithQualityRetry (exported as a
// test seam), stubbing only the model-call boundary and the queue wrapper.

const test = require("node:test");
const assert = require("node:assert/strict");

const servicePath = require.resolve("../src/modules/ai/ai.service");
const llmCallPath = require.resolve("../src/modules/ai/llm/llm-call");
const queuePath = require.resolve("../src/modules/ai/queue");

function withStubbedModel(attempts, loadService) {
  const savedService = require.cache[servicePath];
  const savedLlm = require.cache[llmCallPath];
  const savedQueue = require.cache[queuePath];
  let call = 0;
  const realLlm = require("../src/modules/ai/llm/llm-call");
  const realQueue = require("../src/modules/ai/queue");
  require.cache[llmCallPath] = { id: llmCallPath, filename: llmCallPath, loaded: true, exports: {
    ...realLlm,
    generateOnce: async () => ({}),
    generateChunkWithRetry: async () => attempts[Math.min(call++, attempts.length - 1)],
  } };
  require.cache[queuePath] = { id: queuePath, filename: queuePath, loaded: true, exports: {
    ...realQueue, enqueue: async ({ fn }) => fn(),
  } };
  delete require.cache[servicePath];
  try {
    return loadService(require(servicePath));
  } finally {
    if (savedService) require.cache[servicePath] = savedService; else delete require.cache[servicePath];
    if (savedLlm) require.cache[llmCallPath] = savedLlm; else delete require.cache[llmCallPath];
    if (savedQueue) require.cache[queuePath] = savedQueue; else delete require.cache[queuePath];
  }
}

const structure = { variables: [], loops: [] };
const loops = [];
const baseArgs = { signal: undefined, llmModel: null, systemPrompt: "s", syllabusPrompt: "p",
  zodSchema: {}, structure, schemaOptions: {}, tools: {}, toolTexts: [], loops };

test("an invalid generated SDG value is corrected by the single-call quality retry", async () => {
  const bad = { plan: [{ week: "Week 1", topic: "Orientation", _sdgIds: "not-json" }] };
  const good = { plan: [{ week: "Week 1", topic: "Orientation", _sdgIds: "[]" }] };
  const validateCandidate = candidate => {
    if (JSON.stringify(candidate).includes("not-json")) throw new Error("SDG selections must contain official catalog IDs.");
    return candidate;
  };
  const result = await withStubbedModel([bad, good], service => service.generateSingleCallWithQualityRetry({
    ...baseArgs, validateCandidate,
  }));
  assert.equal(result.plan[0]._sdgIds, "[]", "the corrected single-call result is accepted");
});

test("a permanently invalid SDG value fails closed in the single-call path", async () => {
  const bad = { plan: [{ week: "Week 1", topic: "Orientation", _sdgIds: "not-json" }] };
  const validateCandidate = () => { throw new Error("SDG selections must contain official catalog IDs."); };
  await assert.rejects(
    withStubbedModel([bad, bad], service => service.generateSingleCallWithQualityRetry({ ...baseArgs, validateCandidate })),
    /SDG selections must contain official catalog IDs/,
  );
});
