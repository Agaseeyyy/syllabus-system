const { createLocalProvider } = require("./providers/local");
const { createGeminiProvider } = require("./providers/gemini");

function createLLMClient() {
  const provider = process.env.LLM_PROVIDER || "local";
  return provider === "gemini" ? createGeminiProvider() : createLocalProvider();
}

module.exports = { createLLMClient };
