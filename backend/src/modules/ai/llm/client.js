const { createOpenAI } = require("@ai-sdk/openai");

/**
 * DeepSeek API rejects json_schema and only supports json_object for
 * structured output. Inject response_format on chat/completions when absent.
 * Disable with AI_JSON_MODE=off.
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
    } catch (_) {}
    return fetch(url, init);
  };
}

function getVercelModel(modelOptions) {
  const apiKey = process.env.LLM_API_KEY;
  const baseURL = process.env.CUSTOM_BASE_URL;
  const model = process.env.LLM_MODEL || "deepseek-chat";
  const url = baseURL || "https://api.deepseek.com/v1";

  // json_object is provider-specific — only reliably supported on DeepSeek-compatible hosts
  const jsonMode =
    process.env.AI_JSON_MODE === "on" ||
    (process.env.AI_JSON_MODE !== "off" && url.includes("api.deepseek.com"));

  const client = createOpenAI({
    baseURL: url,
    apiKey: apiKey || "",
    // OpenAI-compatible mode avoids per-provider forks (DeepSeek, Ollama, LM Studio)
    compatibility: "compatible",
    ...(jsonMode ? { fetch: createJsonModeFetch() } : {}),
  });

  return client.chat(model, modelOptions);
}

module.exports = { getVercelModel };
