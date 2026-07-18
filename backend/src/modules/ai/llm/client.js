const { createLocalProvider } = require("./providers/local");
const { createGeminiProvider } = require("./providers/gemini");
const { createGroqProvider } = require("./providers/groq");

function createLLMClient() {
  const provider = process.env.LLM_PROVIDER || "local";
  switch (provider) {
    case "gemini":
      return createGeminiProvider();
    case "groq":
      return createGroqProvider();
    default:
      return createLocalProvider();
  }
}

module.exports = { createLLMClient };
