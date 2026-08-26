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

function createInjectFetch(extraBody, jsonMode) {
  return async (url, init) => {
    try {
      if (
        init &&
        init.method === "POST" &&
        typeof init.body === "string" &&
        String(url).includes("/chat/completions")
      ) {
        const body = JSON.parse(init.body);
        if (extraBody && typeof extraBody === "object") {
          for (const [key, value] of Object.entries(extraBody)) {
            if (body[key] == null) {
              body[key] = value;
            } else if (
              typeof value === "object" &&
              value !== null &&
              typeof body[key] === "object" &&
              body[key] !== null &&
              !Array.isArray(value)
            ) {
              body[key] = { ...body[key], ...value };
            } else {
              body[key] = value;
            }
          }
        }
        if (jsonMode && !body.response_format) {
          body.response_format = { type: "json_object" };
          init = { ...init, body: JSON.stringify(body) };
        } else if (extraBody) {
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

  const extraBody = modelOptions?.extraBody;
  const needFetch = Boolean(extraBody) || jsonMode;
  const fetch = needFetch ? createInjectFetch(extraBody, jsonMode) : undefined;

  const client = createOpenAI({
    baseURL: url,
    apiKey: apiKey || "",
    // OpenAI-compatible mode avoids per-provider forks (DeepSeek, Ollama, LM Studio)
    compatibility: "compatible",
    ...(fetch ? { fetch } : {}),
  });

  return client.chat(model);
}

module.exports = { getVercelModel };
