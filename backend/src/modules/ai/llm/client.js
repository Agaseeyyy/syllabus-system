const { createGoogle } = require("@ai-sdk/google");
const { createOpenAI } = require("@ai-sdk/openai");
const { getRotationModels } = require("./model-pool");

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

// Round-robin over the live model pool for a role.
function rotateModel(role, provider) {
  const models = getRotationModels(role, provider);
  if (!models.length) return undefined;
  const bucket = `__pool_${role}`;
  const i = rotationIndices[bucket] || 0;
  rotationIndices[bucket] = (i + 1) % models.length;
  return models[i];
}

// Resolve the actual model name that will be used, advancing the rotation.
// Kept separate from getVercelModel so the queue can bucket TPM by model.
function resolveModelName(role, provider, modelOverride) {
  const prefix = role.toUpperCase(); // "ORCHESTRATOR" or "WORKER"
  return (
    modelOverride ||
    rotateModel(role, provider) ||
    process.env[`${prefix}_MODEL`] ||
    process.env.LLM_MODEL
  );
}

// Ordered list of (provider, model-pool) candidates for a role. The orchestrator
// role appends a configured backup provider (AI_ORCHESTRATOR_FALLBACK_PROVIDER)
// so a fully quota-exhausted primary can degrade to the backup instead of
// failing. The worker role stays single-provider by design.
function buildProviderCandidates(role, primaryProvider) {
  const candidates = [
    { provider: primaryProvider, isFallback: false, fallbackModels: null },
  ];
  if (role === "orchestrator") {
    const fb = process.env.AI_ORCHESTRATOR_FALLBACK_PROVIDER;
    if (fb && fb !== primaryProvider) {
      const fbModels = (process.env.AI_ORCHESTRATOR_FALLBACK_MODELS || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      candidates.push({
        provider: fb,
        isFallback: true,
        fallbackModels: fbModels.length ? fbModels : null,
      });
    }
  }
  return candidates;
}

// Sensible default model per provider when no explicit fallback model is set.
const PROVIDER_DEFAULT_MODELS = {
  groq: "llama-3.1-8b-instant",
  openai: "gpt-4o-mini",
  google: "gemini-2.5-pro",
  gemini: "gemini-2.5-pro",
};

// Resolve the model to use for a candidate provider, advancing rotation.
// Fallback candidates use AI_ORCHESTRATOR_FALLBACK_MODELS (rotated) when set,
// otherwise the provider's sensible default model.
function resolveCandidateModel(role, candidate) {
  if (candidate.fallbackModels && candidate.fallbackModels.length) {
    const bucket = `__fb_${role}`;
    const i = rotationIndices[bucket] || 0;
    rotationIndices[bucket] = (i + 1) % candidate.fallbackModels.length;
    return candidate.fallbackModels[i];
  }
  if (candidate.isFallback) {
    return (
      PROVIDER_DEFAULT_MODELS[candidate.provider] ||
      resolveModelName(role, candidate.provider)
    );
  }
  return resolveModelName(role, candidate.provider);
}

function getVercelModel(providerOverride, modelOverride, role = "orchestrator", modelOptions = {}) {
  const prefix = role.toUpperCase(); // "ORCHESTRATOR" or "WORKER"

  // 1. Resolve Provider, Base URL, and Model directly from Environment Configuration
  const provider = providerOverride || process.env[`${prefix}_PROVIDER`] || process.env.LLM_PROVIDER || "google";
  const baseURL =
    process.env[`${provider.toUpperCase()}_BASE_URL`] ||
    process.env[`${prefix}_BASE_URL`] ||
    process.env.CUSTOM_BASE_URL;
  const apiKeyEnvName = `${prefix}_API_KEY`;
  // Rotate over the live model pool (fetched from the provider, self-pruning of
  // deprecated models) so load spreads across separate per-model quota pools.
  const defaultModelName = resolveModelName(role, provider, modelOverride);

  // 2. Rotate Keys — prefer a provider-specific key (e.g. GROQ_API_KEY) so a
  // fallback provider uses its own credentials, else fall back to the role's key.
  const apiKey =
    getNextKey(`${provider.toUpperCase()}_API_KEY`) ?? getNextKey(apiKeyEnvName);

  if (provider === "google" || provider === "gemini") {
    const google = createGoogle({ apiKey });
    return google(defaultModelName || "gemini-2.5-pro");
  }

  // 4. OpenAI-Compatible Client Setup
  // These OpenAI-compatible backends don't support the json_schema response standard
  // (which is a newer OpenAI extension, not part of the base spec). json_object is the closest fallback.
  const needsJsonSchemaFallback = PROVIDERS_WITHOUT_JSON_SCHEMA.some(
    (p) => provider.toLowerCase().includes(p) || (baseURL || "").toLowerCase().includes(p)
  );

  const compatFetch = needsJsonSchemaFallback
    ? async (url, init) => {
        if (init?.body) {
          try {
            const body = JSON.parse(init.body);
            if (body.response_format?.type === "json_schema") {
              body.response_format = { type: "json_object" };
            }
            init = { ...init, body: JSON.stringify(body) };
          } catch {}
        }
        return fetch(url, init);
      }
    : undefined;

  const client = createOpenAI({
    baseURL: baseURL || "http://localhost:8080/v1",
    apiKey: apiKey || "",
    compatibility: "compatible",
    ...(compatFetch ? { fetch: compatFetch } : {}),
  });

  return client.chat(defaultModelName || "gemma-4-e2b", { structuredOutputs: false, ...modelOptions });
}

module.exports = { getVercelModel, resolveModelName, buildProviderCandidates, resolveCandidateModel };
