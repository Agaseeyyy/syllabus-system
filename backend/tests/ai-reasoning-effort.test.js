"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

test("reasoning effort is sent only for enabled reasoning and leaves provider defaults intact", async () => {
  const modulePath = require.resolve("../src/modules/ai/llm/llm-call");
  const originalLoad = Module._load;
  const originalModule = require.cache[modulePath];
  const previousEffort = process.env.AI_REASONING_EFFORT;
  const previousThinking = process.env.AI_THINKING;
  const models = [];
  const calls = [];
  const stubs = {
    ai: { stepCountIs: () => () => false, streamText: options => {
      calls.push(options);
      return { text: Promise.resolve("{}"), steps: Promise.resolve([]), usage: Promise.resolve({}), finishReason: Promise.resolve("stop") };
    } },
    "../../../shared/lib/llm-client": { getVercelModel: options => { models.push(options); return {}; } },
    "./parse-validate": { parseAndValidate: () => ({}) },
  };
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === modulePath && Object.hasOwn(stubs, request)) return stubs[request];
    return originalLoad.call(this, request, parent, ...args);
  };
  let generateOnce;
  try {
    delete require.cache[modulePath];
    ({ generateOnce } = require(modulePath));
  } finally { Module._load = originalLoad; }
  try {
    process.env.AI_THINKING = "off";
    process.env.AI_REASONING_EFFORT = "low";
    const options = { systemPrompt: "", syllabusPrompt: "", schemaOptions: {}, tools: {}, maxTokens: 10000 };
    await generateOnce({ ...options, useThinking: true });
    assert.deepEqual(models[0], { extraBody: { reasoning_effort: "low" } });
    assert.equal(calls[0].maxOutputTokens, 40000);
    await generateOnce({ ...options, useThinking: false });
    assert.deepEqual(models[1], { extraBody: { thinking: { type: "disabled" } } });
    assert.equal(calls[1].maxOutputTokens, 10000);
    delete process.env.AI_REASONING_EFFORT;
    await generateOnce({ ...options, useThinking: true });
    assert.deepEqual(models[2], {});
  } finally {
    if (previousEffort === undefined) delete process.env.AI_REASONING_EFFORT;
    else process.env.AI_REASONING_EFFORT = previousEffort;
    if (previousThinking === undefined) delete process.env.AI_THINKING;
    else process.env.AI_THINKING = previousThinking;
    if (originalModule) require.cache[modulePath] = originalModule;
    else delete require.cache[modulePath];
  }
});
