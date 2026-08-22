const { createOpenAI } = require("@ai-sdk/openai");

function getVercelModel(modelOptions) {
  const apiKey = process.env.LLM_API_KEY;
  const baseURL = process.env.CUSTOM_BASE_URL;
  let model = process.env.LLM_MODEL || "deepseek-chat";
  const url = baseURL || "https://api.deepseek.com/v1";
  if (url.includes("api.deepseek.com") && !["deepseek-chat", "deepseek-reasoner"].includes(model)) {
    model = "deepseek-chat";
  }

  const client = createOpenAI({
    baseURL: url,
    apiKey: apiKey || "",
    // Use OpenAI-compatible mode so any OpenAI-like provider
    // (DeepSeek, Ollama, LM Studio) works without per-provider forks.
    compatibility: "compatible",
  });

  return client.chat(model, modelOptions);
}

module.exports = { getVercelModel };
