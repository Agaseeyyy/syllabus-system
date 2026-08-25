const { createOpenAI } = require("@ai-sdk/openai");

/**
 * Wrap fetch so chat-completions requests carry DeepSeek's supported structured
 * output flag (response_format: {type:"json_object"}). Never sends json_schema —
 * the DeepSeek API rejects it. Disable with AI_JSON_MODE=off.
 */
function createJsonModeFetch() {
  return async (url, init) => {
    try {
      if (
        init &&
        init.method === "POST" &&
        typeof init.body === "string" &&
        String(url).includes("/chat/completions")
      ) {
        const body = JSON.parse(init.body);
        if (!body.response_format) {
          body.response_format = { type: "json_object" };
          init = { ...init, body: JSON.stringify(body) };
        }
      }
    } catch (_) {
      // fall through with the original request untouched
    }
    return fetch(url, init);
  };
}

function getVercelModel(modelOptions) {
  const apiKey = process.env.LLM_API_KEY;
  const baseURL = process.env.CUSTOM_BASE_URL;
  let model = process.env.LLM_MODEL || "deepseek-chat";
  const url = baseURL || "https://api.deepseek.com/v1";
  if (url.includes("api.deepseek.com") && !["deepseek-chat", "deepseek-reasoner"].includes(model)) {
    model = "deepseek-chat";
  }

  // JSON mode is provider-specific (json_object support varies outside
  // DeepSeek-compatible APIs), so only enable it on the DeepSeek host unless
  // explicitly forced with AI_JSON_MODE=on / disabled with AI_JSON_MODE=off.
  const jsonMode =
    process.env.AI_JSON_MODE === "on" ||
    (process.env.AI_JSON_MODE !== "off" && url.includes("api.deepseek.com"));

  const client = createOpenAI({
    baseURL: url,
    apiKey: apiKey || "",
    // Use OpenAI-compatible mode so any OpenAI-like provider
    // (DeepSeek, Ollama, LM Studio) works without per-provider forks.
    compatibility: "compatible",
    ...(jsonMode ? { fetch: createJsonModeFetch() } : {}),
  });

  return client.chat(model, modelOptions);
}

module.exports = { getVercelModel };
