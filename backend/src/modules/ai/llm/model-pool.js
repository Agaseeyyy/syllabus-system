"use strict";

// Live model pool for rotation. Providers meter quota per model, so we rotate
// across several models. Hardcoding the list rots when a provider deprecates a
// model, so instead we fetch the provider's /models endpoint and keep only
// generation-capable models, using the providers' own capability metadata:
//
//   Groq   -> active === true, text output, supported_features includes
//             "json_mode" (and "tools" for an orchestrator role)
//   Google -> supportedGenerationMethods includes "generateContent"
//             (image/robotics/tts/embed excluded by name; no capability flag)
//
// Deprecated models drop out automatically. If ${ROLE}_MODELS is set it acts as
// a vetted allowlist that is intersected with what's actually live. Results are
// cached; refresh is async so the hot path never blocks, falling back to the
// configured allowlist / single ${ROLE}_MODEL until the first fetch lands.

const env = process.env;

const TTL_MS = Number(env.AI_MODEL_POOL_TTL_MS) || 60 * 60 * 1000; // 1h

// Names that can't do plain text/JSON generation for our use case.
const EXCLUDE = /whisper|tts|guard|embed|vision|moderation|distil|playai|image|robotics|computer-use|omni|orpheus|allam|compound/i;

const cache = {}; // role -> { models: string[], ts: number, refreshing: bool }

function splitEnv(name) {
  const raw = env[name] || "";
  const values = raw.split(",").map((v) => v.trim()).filter(Boolean);
  let i = 1;
  while (true) {
    const extra = env[`${name}_${i}`];
    if (extra === undefined) break;
    const t = extra.trim();
    if (t) values.push(t);
    i++;
  }
  return values;
}

function firstKey(prefix) {
  return (env[`${prefix}_API_KEY`] || "").split(",")[0]?.trim();
}

// Allowlist entries may use "*" wildcards (e.g. "gemma-*-it"), so newer model
// versions match automatically and deprecated ones drop out. Exact names still
// match exactly.
function matchPattern(pattern, id) {
  if (!pattern.includes("*")) return pattern === id;
  const rx = new RegExp("^" + pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");
  return rx.test(id);
}

async function fetchGoogle(prefix) {
  const key = firstKey(prefix);
  if (!key) return [];
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${key}`);
  if (!res.ok) throw new Error(`google ${res.status}`);
  const body = await res.json();
  return (body.models || [])
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""))
    .filter((id) => /gemma|gemini/.test(id) && !EXCLUDE.test(id));
}

async function fetchGroq(prefix, role) {
  const key = firstKey(prefix);
  if (!key) return [];
  const base = (env[`${prefix}_BASE_URL`] || "https://api.groq.com/openai/v1").replace(/\/$/, "");
  const res = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${key}` } });
  if (!res.ok) throw new Error(`groq ${res.status}`);
  const body = await res.json();
  return (body.data || [])
    .filter((m) => m.active !== false)
    .filter((m) => (m.output_modalities ? m.output_modalities.includes("text") : true))
    .filter((m) => {
      const feats = m.supported_features || [];
      if (!feats.includes("json_mode")) return false;
      if (role === "orchestrator" && !feats.includes("tools")) return false;
      return true;
    })
    .map((m) => m.id)
    .filter((id) => !EXCLUDE.test(id));
}

async function refresh(role, provider, prefix) {
  const entry = cache[role] || (cache[role] = { models: [], ts: 0, refreshing: false });
  if (entry.refreshing) return;
  entry.refreshing = true;
  try {
    const live =
      provider === "google" || provider === "gemini"
        ? await fetchGoogle(prefix)
        : await fetchGroq(prefix, role);
    const allow = splitEnv(`${prefix}_MODELS`);
    const models = allow.length
      ? live.filter((id) => allow.some((pat) => matchPattern(pat, id)))
      : live;
    entry.models = models;
    entry.ts = Date.now();
  } catch {
    // keep the previous cache; hot path falls back to env if still empty
  } finally {
    entry.refreshing = false;
  }
}

/**
 * Returns the current rotation pool for a role (sync). Triggers an async refresh
 * when the cache is stale/cold. Falls back to the ${ROLE}_MODELS allowlist, then
 * the single ${ROLE}_MODEL, so a cold start or a failed fetch never breaks.
 */
function getRotationModels(role, provider) {
  const prefix = role.toUpperCase();
  const entry = cache[role];
  if (!entry || Date.now() - entry.ts > TTL_MS) {
    refresh(role, provider, prefix); // fire and forget
  }
  if (entry && entry.models.length) return entry.models;
  // Fallback (cold start / failed fetch / empty match): only concrete names are
  // usable directly — wildcard patterns are meaningless without the live list.
  const concrete = splitEnv(`${prefix}_MODELS`).filter((m) => !m.includes("*"));
  if (concrete.length) return concrete;
  const single = env[`${prefix}_MODEL`] || env.LLM_MODEL;
  return single ? [single] : [];
}

module.exports = { getRotationModels };
