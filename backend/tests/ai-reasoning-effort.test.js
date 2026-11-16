"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

test("reasoning effort is sent for enabled reasoning and an explicit no-reasoning signal when disabled", async () => {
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
    // The DeepSeek-only `thinking` body field is rejected by strict
    // OpenAI-compatible upstreams; `reasoning_effort: "none"` is the portable
    // no-reasoning signal.
    assert.deepEqual(models[1], { extraBody: { reasoning_effort: "none" } });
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

test("assessment transport validates its envelope while the model still receives the exact decision schema", async () => {
  const { z } = require("zod");
  const modulePath = require.resolve("../src/modules/ai/llm/llm-call");
  const originalLoad = Module._load;
  const originalModule = require.cache[modulePath];
  const calls = [];
  const raw = { decisions: [{ id: 0, verdict: "unsupported", reason_short: "Prelim/Midterm: not an allowed field" }] };
  const stubs = {
    ai: { stepCountIs: () => () => false, streamText: options => {
      calls.push(options);
      return { text: Promise.resolve(JSON.stringify(raw)), steps: Promise.resolve([]), usage: Promise.resolve({}), finishReason: Promise.resolve("stop") };
    } },
    "../../../shared/lib/llm-client": { getVercelModel: () => ({}) },
  };
  let generateOnce;
  try {
    Module._load = function(request, parent, ...args) {
      return parent?.filename === modulePath && Object.hasOwn(stubs, request) ? stubs[request] : originalLoad.call(this, request, parent, ...args);
    };
    delete require.cache[modulePath];
    ({ generateOnce } = require(modulePath));
  } finally { Module._load = originalLoad; }
  try {
    const decision = z.object({ id: z.number().int(), verdict: z.enum(["supported", "unsupported"]) }).strict();
    const zodSchema = z.object({ decisions: z.array(decision) }).strict();
    const responseSchema = z.object({ decisions: z.array(z.unknown()) }).strict();
    const options = { systemPrompt: "Return JSON.", syllabusPrompt: "Assess the cases.", zodSchema,
      schemaOptions: { noCoercion: true, skipContentNormalization: true }, tools: {} };
    assert.deepEqual(await generateOnce({ ...options, responseSchema }), raw, "do not strip or repair malformed decision fields before caller validation");
    const sentSchema = JSON.parse(calls[0].prompt.split("OUTPUT JSON SCHEMA (copy property names exactly; return only JSON):\n")[1]);
    assert.equal(sentSchema.properties.decisions.items.additionalProperties, false);
    assert.deepEqual(sentSchema.properties.decisions.items.required, ["id", "verdict"]);
    await assert.rejects(generateOnce(options), /Unrecognized key/);
    const { parseAndValidate } = require("../src/modules/ai/llm/parse-validate");
    const contentSchema = z.object({ description: z.string() });
    assert.deepEqual(parseAndValidate('{"description":"Prelim/Midterm/Finals"}', contentSchema, undefined, { noCoercion: true }),
      { description: "Midterm/Finals" }, "ordinary syllabus callers retain the existing normalization");
  } finally {
    if (originalModule) require.cache[modulePath] = originalModule;
    else delete require.cache[modulePath];
  }
});
