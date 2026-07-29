const { createOpenAI } = require("@ai-sdk/openai");

function getVercelModel(modelOptions) {
  const provider = process.env.LLM_PROVIDER || "deepseek";
  const apiKey = process.env.LLM_API_KEY;
  const baseURL = process.env.CUSTOM_BASE_URL;
  const model = process.env.LLM_MODEL || "deepseek-chat";

  const client = createOpenAI({
    baseURL: baseURL || "https://api.deepseek.com/v1",
    apiKey: apiKey || "",
    compatibility: "compatible",
  });

  return client.chat(model, modelOptions);
}

module.exports = { getVercelModel };
