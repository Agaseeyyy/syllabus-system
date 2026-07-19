const { createGoogle } = require("@ai-sdk/google");
const { createOpenAI } = require("@ai-sdk/openai");

// Unified dynamic API key rotation helper
const keyIndices = {};
function getNextKey(envName) {
  if (!envName) return undefined;
  if (!keyIndices[envName]) keyIndices[envName] = 0;

  const raw = process.env[envName] || "";
  const keys = raw.split(",").map((k) => k.trim()).filter(Boolean);
  let index = 2;
  while (true) {
    const key = process.env[`${envName}_${index}`];
    if (!key) break;
    keys.push(key);
    index++;
  }

  const activeKeys = keys.filter(Boolean);
  if (activeKeys.length === 0) return undefined;

  const key = activeKeys[keyIndices[envName]];
  keyIndices[envName] = (keyIndices[envName] + 1) % activeKeys.length;
  return key;
}

function getVercelModel(providerOverride, modelOverride, role = "orchestrator") {
  const prefix = role.toUpperCase(); // "ORCHESTRATOR" or "WORKER"

  // 1. Resolve Provider, Base URL, and Model directly from Environment Configuration
  const provider = providerOverride || process.env[`${prefix}_PROVIDER`] || process.env.LLM_PROVIDER || "google";
  const baseURL = process.env[`${prefix}_BASE_URL`] || process.env.CUSTOM_BASE_URL;
  const apiKeyEnvName = `${prefix}_API_KEY`;
  const defaultModelName = modelOverride || process.env[`${prefix}_MODEL`] || process.env.LLM_MODEL;

  // 2. Rotate Keys
  const apiKey = getNextKey(apiKeyEnvName);

  if (provider === "google" || provider === "gemini") {
    const google = createGoogle({ apiKey });
    return google(defaultModelName || "gemini-2.5-pro");
  }

  // 4. OpenAI-Compatible Client Setup
  const client = createOpenAI({
    baseURL: baseURL || "http://localhost:8080/v1",
    apiKey: apiKey || "",
    compatibility: "compatible",
  });

  return client(defaultModelName || "gemma-4-e2b", { structuredOutputs: false });
}

module.exports = { getVercelModel };
