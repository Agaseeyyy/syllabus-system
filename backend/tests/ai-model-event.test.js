const test = require("node:test");
const assert = require("node:assert/strict");

const ENV_KEYS = ["LLM_MODEL", "CUSTOM_BASE_URL", "LLM_API_KEY"];
const API_KEY = "sk-SECRET-CANARY-MUST-NEVER-APPEAR";

function withEnv(values, run) {
  const saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  for (const [key, value] of Object.entries(values)) process.env[key] = value;
  return Promise.resolve()
    .then(run)
    .finally(() => {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });
}

test("describeModel reports model id, base URL and provider, never the API key", async () => {
  const { getVercelModel, describeModel } = require("../src/shared/lib/llm-client");
  await withEnv({
    LLM_MODEL: "deepseek-v4-1-flash-1017",
    CUSTOM_BASE_URL: "https://api.mistral.ai/v1",
    LLM_API_KEY: API_KEY,
  }, () => {
    const description = describeModel(getVercelModel());
    assert.equal(description.modelId, "deepseek-v4-1-flash-1017");
    assert.equal(description.baseUrl, "https://api.mistral.ai/v1");
    assert.equal(description.provider, "openai.chat");
    assert.ok(!JSON.stringify(description).includes(API_KEY));
  });
});

test("a generation job emits one model event naming the serving model without the API key", async () => {
  const servicePath = require.resolve("../src/modules/ai/ai.service");
  const events = [];
  await withEnv({
    LLM_MODEL: "deepseek-v4-1-flash-1017",
    CUSTOM_BASE_URL: "https://api.mistral.ai/v1",
    LLM_API_KEY: API_KEY,
  }, async () => {
    const svc = require(servicePath);
    // The model event is emitted at the very top of runSyllabusSuggestion,
    // before loadGenerationContext; the missing course/syllabus makes the run
    // reject, but by then the event has been recorded.
    await assert.rejects(() => svc.generateSyllabusSuggestion({
      instruction: "Add the selected books to Weeks 5-6 of the Learning Plan.",
      onEvent: (type, message) => events.push({ type, message }),
    }));
  });
  const modelEvents = events.filter((event) => event.type === "model");
  assert.equal(modelEvents.length, 1, "exactly one model event per top-level job");
  assert.equal(
    modelEvents[0].message,
    "Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)",
  );
  assert.ok(!modelEvents[0].message.includes(API_KEY));
});
