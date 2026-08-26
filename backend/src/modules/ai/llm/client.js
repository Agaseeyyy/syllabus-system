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

/**
 * Model selection (env-driven):
 * - LLM_MODEL controls the model (default: deepseek-chat). Any deepseek-* passes
 *   through on api.deepseek.com so LLM_MODEL=deepseek-v4-flash (latest) or
 *   deepseek-reasoner can be set via env without code change.
 * - Only truly foreign model names are clamped to deepseek-chat to avoid 404s.
 * - Thinking disabled via Vercel provider options when tools are present
 *   (ai.service.js: extraBody:{thinking:{type:"disabled"}}), not hardcoded.
 */
function getVercelModel(modelOptions) {
  const apiKey = process.env.LLM_API_KEY;
  const baseURL = process.env.CUSTOM_BASE_URL;
  let model = process.env.LLM_MODEL || "deepseek-chat";
  const url = baseURL || "https://api.deepseek.com/v1";
  // Only clamp truly foreign model names on the official DeepSeek host to avoid
  // 404s. Any deepseek-* (e.g. deepseek-v4-flash, deepseek-reasoner, deepseek-chat)
  // passes through so the model can be configured via LLM_MODEL env.
  if (url.includes("api.deepseek.com") && !model.startsWith("deepseek-")) {
    console.warn(
      `[llm/client] LLM_MODEL "${model}" not recognized for ${url} — falling back to deepseek-chat. Set LLM_MODEL=deepseek-v4-flash or deepseek-reasoner via env.`,
    );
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
