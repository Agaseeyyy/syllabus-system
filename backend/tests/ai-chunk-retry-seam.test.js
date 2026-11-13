"use strict";

// Regression for the single-call JSON recovery seam. generateChunkWithRetry
// must call the INJECTED generateAttempt (so integration fixtures can stub the
// model), feed AI_INVALID_JSON back as targeted feedback, and recover within
// the bounded retry budget without permissive parsing.

const test = require("node:test");
const assert = require("node:assert/strict");

const llmCallPath = require.resolve("../src/modules/ai/llm/llm-call");
const retryPath = require.resolve("../src/modules/ai/llm/retry");

function loadWithInstantSleep() {
  const realRetry = require("../src/modules/ai/llm/retry");
  const savedRetry = require.cache[retryPath];
  const savedLlm = require.cache[llmCallPath];
  require.cache[retryPath] = { id: retryPath, filename: retryPath, loaded: true,
    exports: { ...realRetry, sleep: async () => {} } };
  delete require.cache[llmCallPath];
  return () => {
    const llm = require(llmCallPath);
    if (savedRetry) require.cache[retryPath] = savedRetry; else delete require.cache[retryPath];
    if (savedLlm) require.cache[llmCallPath] = savedLlm; else delete require.cache[llmCallPath];
    return llm;
  };
}

test("generateChunkWithRetry uses the injected generateAttempt, not the module default", async () => {
  const restore = loadWithInstantSleep();
  const { generateChunkWithRetry } = restore();
  let injectedCalled = false;
  const output = await generateChunkWithRetry({
    syllabusPrompt: "p",
    generateAttempt: async () => { injectedCalled = true; return { plan: [{ week: "Week 1" }] }; },
  });
  assert.equal(injectedCalled, true, "the injected attempt is the one that runs");
  assert.equal(output.plan[0].week, "Week 1");
});

test("an invalid JSON result is retried with targeted feedback and recovers", async () => {
  const restore = loadWithInstantSleep();
  const { generateChunkWithRetry } = restore();
  const prompts = [];
  let attempt = 0;
  const output = await generateChunkWithRetry({
    syllabusPrompt: "BASE PROMPT",
    generateAttempt: async options => {
      prompts.push(options.syllabusPrompt);
      attempt += 1;
      if (attempt === 1) {
        const error = new Error("Unexpected token '<'");
        error.status = "AI_INVALID_JSON";
        error.parseError = "Unexpected token '<'";
        throw error;
      }
      return { plan: [{ week: "Week 1", topic: "Recovered" }] };
    },
  });
  assert.equal(attempt, 2, "one bounded retry after invalid JSON");
  assert.match(prompts[1], /PREVIOUS OUTPUT REJECTED.*invalid JSON/);
  assert.match(prompts[1], /Return one complete JSON object/);
  assert.equal(output.plan[0].topic, "Recovered", "the recovered output is returned");
});

test("a permanent context-limit error is surfaced immediately without a retry", async () => {
  const restore = loadWithInstantSleep();
  const { generateChunkWithRetry } = restore();
  let attempt = 0;
  await assert.rejects(generateChunkWithRetry({
    syllabusPrompt: "p",
    generateAttempt: async () => {
      attempt += 1;
      const error = new Error("context length exceeded");
      error.code = "context_length_exceeded";
      throw error;
    },
  }), /context length exceeded/);
  assert.equal(attempt, 1, "a permanent request error is not re-sent");
});
