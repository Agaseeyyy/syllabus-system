const { createGoogle } = require("@ai-sdk/google");
const { createOpenAI } = require("@ai-sdk/openai");

// Round-robin over a base env var (comma-separated) plus numbered suffixes
// (_1, _2, ...). Used for both API keys (separate accounts => separate quota)
// and model names (separate models => separate quota pools).
const rotationIndices = {};
function collectValues(envName) {
  const raw = process.env[envName] || "";
  const values = raw.split(",").map((v) => v.trim()).filter(Boolean);
  let index = 1;
  while (true) {
    const extra = process.env[`${envName}_${index}`];
    if (extra === undefined) break;
    const trimmed = extra.trim();
    if (trimmed) values.push(trimmed);
    index++;
  }
  return values;
}

function getNextValue(envName) {
  if (!envName) return undefined;
  const values = collectValues(envName);
  if (values.length === 0) return undefined;
  const i = rotationIndices[envName] || 0;
  rotationIndices[envName] = (i + 1) % values.length;
  return values[i];
}

function getNextKey(envName) {
  return getNextValue(envName);
}

function getVercelModel(providerOverride, modelOverride, role = "orchestrator") {
  const prefix = role.toUpperCase(); // "ORCHESTRATOR" or "WORKER"

  // 1. Resolve Provider, Base URL, and Model directly from Environment Configuration
  const provider = providerOverride || process.env[`${prefix}_PROVIDER`] || process.env.LLM_PROVIDER || "google";
  const baseURL = process.env[`${prefix}_BASE_URL`] || process.env.CUSTOM_BASE_URL;
  const apiKeyEnvName = `${prefix}_API_KEY`;
  // Rotate over ${prefix}_MODELS (comma list / _N suffixes) so load spreads
  // across models with separate quota pools; fall back to the single model.
  const defaultModelName =
    modelOverride ||
    getNextValue(`${prefix}_MODELS`) ||
    process.env[`${prefix}_MODEL`] ||
    process.env.LLM_MODEL;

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
