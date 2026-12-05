const { prisma } = require("../../shared/lib/db");
const { AppError } = require("../../shared/utils/AppError");

const CONFIG_ID = "default";
const DEFAULT_DAILY_LIMIT = 15;
const MIN_DAILY_LIMIT = 1;
const MAX_DAILY_LIMIT = 1000;

function maskKey(key) {
  if (!key) return null;
  if (key.length <= 8) return "****";
  return key.slice(0, 4) + "****" + key.slice(-4);
}

async function getRaw() {
  const row = await prisma.aiConfig.findUnique({ where: { id: CONFIG_ID } }).catch(() => null);
  return row;
}

async function get() {
  const row = await getRaw();
  const envProvider = process.env.LLM_PROVIDER || "deepseek";
  const envModel = process.env.LLM_MODEL || "deepseek-chat";
  const envBaseUrl = process.env.CUSTOM_BASE_URL || process.env.LLM_BASE_URL || "";
  const envApiKey = process.env.LLM_API_KEY || "";

  const provider = row?.provider ?? envProvider;
  const model = row?.model ?? envModel;
  const baseUrl = row?.baseUrl ?? envBaseUrl;
  const apiKey = row?.apiKey ?? envApiKey;

  const source = {
    provider: row?.provider != null ? "db" : "env",
    model: row?.model != null ? "db" : "env",
    baseUrl: row?.baseUrl != null ? "db" : "env",
    apiKey: row?.apiKey != null ? "db" : "env",
    dailyGenerationLimit: row?.dailyGenerationLimit != null ? "db" : "default",
  };

  const dailyGenerationLimit = Number.isInteger(row?.dailyGenerationLimit) &&
    row.dailyGenerationLimit >= MIN_DAILY_LIMIT && row.dailyGenerationLimit <= MAX_DAILY_LIMIT
    ? row.dailyGenerationLimit
    : DEFAULT_DAILY_LIMIT;

  return {
    provider,
    model,
    baseUrl,
    dailyGenerationLimit,
    source,
    apiKeyMasked: maskKey(apiKey),
    hasApiKey: !!apiKey,
    updatedAt: row?.updatedAt?.toISOString() ?? null,
    // raw for internal use
    _rawApiKey: apiKey,
    _row: row,
  };
}

async function getEffectiveConfig() {
  const cfg = await get();
  // Normalize for llm-client
  return {
    provider: cfg.provider,
    model: cfg.model,
    baseUrl: cfg.baseUrl || undefined,
    apiKey: cfg._rawApiKey,
  };
}

async function update({ provider, model, baseUrl, apiKey, dailyGenerationLimit } = {}) {
  const data = {};
  if (provider !== undefined) data.provider = provider || null;
  if (model !== undefined) data.model = model || null;
  if (baseUrl !== undefined) data.baseUrl = baseUrl || null;
  if (dailyGenerationLimit !== undefined) {
    if (!Number.isInteger(dailyGenerationLimit) ||
        dailyGenerationLimit < MIN_DAILY_LIMIT || dailyGenerationLimit > MAX_DAILY_LIMIT) {
      throw new AppError(`dailyGenerationLimit must be an integer between ${MIN_DAILY_LIMIT} and ${MAX_DAILY_LIMIT}.`, 400);
    }
    data.dailyGenerationLimit = dailyGenerationLimit;
  }
  if (apiKey !== undefined) {
    // empty string means clear, undefined means no change, otherwise set
    if (apiKey === "" || apiKey === null) data.apiKey = null;
    else data.apiKey = apiKey;
  }
  await prisma.aiConfig.upsert({
    where: { id: CONFIG_ID },
    update: data,
    create: { id: CONFIG_ID, ...data },
  });
  // sync to process.env so llm-client (which reads env synchronously) picks up immediately
  if (data.provider !== undefined && data.provider != null) process.env.LLM_PROVIDER = data.provider;
  if (data.model !== undefined && data.model != null) process.env.LLM_MODEL = data.model;
  if (data.baseUrl !== undefined) process.env.CUSTOM_BASE_URL = data.baseUrl || "";
  if (data.apiKey !== undefined) process.env.LLM_API_KEY = data.apiKey || "";
  return get();
}

async function testConnection(candidate) {
  let cfg = await get();
  if (candidate && (candidate.provider || candidate.model || candidate.baseUrl || candidate.apiKey)) {
    cfg = {
      provider: candidate.provider ?? cfg.provider,
      model: candidate.model ?? cfg.model,
      baseUrl: candidate.baseUrl ?? cfg.baseUrl,
      _rawApiKey: candidate.apiKey ?? cfg._rawApiKey,
    };
  }
  const apiKey = cfg._rawApiKey;
  const baseUrl = cfg.baseUrl || "https://api.deepseek.com/v1";
  if (!apiKey) throw new Error("No API key configured");

  // Try a minimal chat completion
  const url = baseUrl.replace(/\/$/, "") + "/chat/completions";
  const start = Date.now();
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: cfg.model,
      messages: [{ role: "user", content: "ping" }],
      max_tokens: 5,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let errorDetail = body.slice(0, 500);
    try {
      const parsed = JSON.parse(body);
      if (parsed?.error?.message) {
        errorDetail = parsed.error.message;
      } else if (parsed?.message) {
        errorDetail = parsed.message;
      }
    } catch {}
    throw new Error(`Provider ${cfg.provider} test failed (${res.status}): ${errorDetail}`);
  }
  const latencyMs = Date.now() - start;
  let sample = "ok";
  try { const j = await res.clone().json(); sample = j?.choices?.[0]?.message?.content?.slice(0,200) || "ok"; } catch {}
  return { ok: true, provider: cfg.provider, model: cfg.model, latencyMs, sample };
}

async function getBalance() {
  const cfg = await get();
  const apiKey = cfg._rawApiKey;
  if (!apiKey) return { ok: false, provider: cfg.provider, error: "No API key configured for balance lookup." };

  try {
    if (cfg.provider === "deepseek" || (cfg.baseUrl || "").includes("deepseek")) {
      const res = await fetch("https://api.deepseek.com/user/balance", {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        return { ok: false, provider: cfg.provider, error: `DeepSeek balance failed ${res.status}: ${body.slice(0, 300)}` };
      }
      const json = await res.json();
      // DeepSeek returns { is_available, balance_infos: [{currency, total_balance, ...}]}
      const balance = json?.balance_infos?.[0]?.total_balance ?? json?.total_balance ?? null;
      const currency = json?.balance_infos?.[0]?.currency ?? "USD";
      return { ok: true, provider: cfg.provider, balance: balance != null ? String(balance) : null, currency, isAvailable: json?.is_available ?? true };
    }
    if (cfg.provider === "openrouter" || (cfg.baseUrl || "").includes("openrouter")) {
      const res = await fetch("https://openrouter.ai/api/v1/auth/key", {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        return { ok: false, provider: cfg.provider, error: `OpenRouter key check failed ${res.status}: ${body.slice(0, 300)}` };
      }
      const json = await res.json();
      // OpenRouter returns { data: { limit, usage, ... } }
      return { ok: true, provider: cfg.provider, balance: json?.data?.limit != null ? String(json.data.limit - (json.data.usage || 0)) : null, usage: json?.data?.usage ?? null, limit: json?.data?.limit ?? null, isAvailable: true };
    }
    return { ok: false, provider: cfg.provider, unsupported: true, error: "Balance lookup is only supported for DeepSeek and OpenRouter." };
  } catch (err) {
    return { ok: false, provider: cfg.provider, error: err.message };
  }
}

async function syncEnvFromDb() {
  try {
    const row = await getRaw();
    if (row?.provider) process.env.LLM_PROVIDER = row.provider;
    if (row?.model) process.env.LLM_MODEL = row.model;
    if (row?.baseUrl != null) process.env.CUSTOM_BASE_URL = row.baseUrl || "";
    if (row?.apiKey) process.env.LLM_API_KEY = row.apiKey;
  } catch {}
}
// fire-and-forget sync on load so llm-client sees DB override without explicit init
syncEnvFromDb();

module.exports = { get, getRaw, getEffectiveConfig, update, testConnection, getBalance, syncEnvFromDb };
