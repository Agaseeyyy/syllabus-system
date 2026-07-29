"use strict";

// Rate-limit + TPM budget queue for AI generation.
//
// Each provider role ("orchestrator" | "worker") gets its own limiter that
// enforces:
//   1. max concurrency  -> never overwhelm a free-tier provider
//   2. TPM budget       -> sliding token bucket refilled per minute, so we
//      stay under the provider's tokens-per-minute cap (Groq = 6000 TPM)
//      and avoid 429s in the first place.
//
// Jobs are wrapped by the caller (the AI service) and resolved with the
// generation result, so the HTTP contract stays unchanged.

const env = process.env;

const SAFETY = 0.85; // never consume the full provider cap; leave headroom

// Count configured API keys under an env prefix (e.g. "GOOGLE", "ORCHESTRATOR").
// Supports a comma-separated base var plus numbered suffixes (_1, _2, ...).
function rawKeyCount(prefix) {
  const raw = env[`${prefix}_API_KEY`] || "";
  let n = raw.split(",").map((k) => k.trim()).filter(Boolean).length;
  let i = 1;
  while (env[`${prefix}_API_KEY_${i}`] !== undefined) {
    if ((env[`${prefix}_API_KEY_${i}`] || "").trim()) n++;
    i++;
  }
  return n;
}

// Configured key count for a role. Each key is a separate account, so each
// carries its own daily quota pool -> the daily budget scales with key count.
function countKeys(prefix) {
  return Math.max(rawKeyCount(prefix), 1);
}

// Effective distinct-account count backing a role, mirroring the key rotation in
// llm/client.js: a provider-specific pool (e.g. GOOGLE_API_KEY) is preferred,
// else the role pool (e.g. ORCHESTRATOR_API_KEY). Each account = an independent
// per-model quota bucket, so this is the safe ceiling for concurrent in-flight
// requests on the same model.
function effectiveKeyCount(rolePrefix, providerEnvName, defaultProvider) {
  const provider = (env[providerEnvName] || env.LLM_PROVIDER || defaultProvider).toUpperCase();
  const providerKeys = rawKeyCount(provider);
  const effective = providerKeys > 0 ? providerKeys : rawKeyCount(rolePrefix);
  return Math.max(effective, 1);
}

// Per-key, per-day request allowance (free tiers ~14.4K RPD per model/account).
const RPD_PER_KEY = Number(env.AI_RPD_PER_KEY) || 14400;

// Raw provider TPM caps (SAFETY is applied once in the ProviderLimiter ctor).
// Free-tier reality: Gemma-4 orchestrator ~15K TPM, Groq llama-3.1-8b 6K TPM.
// rpdCap is a coarse per-role daily generation budget that scales with the
// number of stacked API keys (each = a separate account/quota pool). Model
// rotation adds further real headroom we don't count, so this stays a
// conservative safety valve. Absolute override via AI_RPD_CAP_*. UTC-midnight reset.
const ROLE_CONFIG = {
  orchestrator: {
    tpmCap: Number(env.AI_TPM_CAP_ORCHESTRATOR) || 15000,
    maxConcurrent: Number(env.AI_CONCURRENCY_ORCHESTRATOR) || Math.max(2, effectiveKeyCount("ORCHESTRATOR", "ORCHESTRATOR_PROVIDER", "google")),
    rpdCap: Number(env.AI_RPD_CAP_ORCHESTRATOR) || RPD_PER_KEY * countKeys("ORCHESTRATOR"),
  },
  worker: {
    tpmCap: Number(env.AI_TPM_CAP_WORKER) || 6000,
    maxConcurrent: Number(env.AI_CONCURRENCY_WORKER) || Math.max(1, effectiveKeyCount("WORKER", "WORKER_PROVIDER", "google")),
    rpdCap: Number(env.AI_RPD_CAP_WORKER) || RPD_PER_KEY * countKeys("WORKER"),
  },
};

// Optional per-model TPM overrides, e.g.
//   AI_TPM_CAPS_JSON={"llama-3.3-70b-versatile":12000,"openai/gpt-oss-120b":12000}
// lets the bigger worker models use their own (higher) free-tier TPM cap
// instead of the role's lowest-common-denominator cap. An explicit override
// always wins over the value learned from the provider's rate-limit header.
// Unknown models fall back to the role default — nothing breaks if unset.
const ENV_TPM_OVERRIDES = {};
try {
  const raw = env.AI_TPM_CAPS_JSON;
  if (raw) Object.assign(ENV_TPM_OVERRIDES, JSON.parse(raw));
} catch (e) {
  console.warn("[queue] Invalid AI_TPM_CAPS_JSON; using role-default TPM caps:", e.message);
}
// Caps learned live from each provider's x-ratelimit-limit-tokens response header.
// Kept separate from ENV_TPM_OVERRIDES so an explicit env override always wins,
// and so a later header can refresh an earlier header value.
const liveTpmCaps = {};

function getTpmCapForModel(role, model) {
  const cfg = ROLE_CONFIG[role] || ROLE_CONFIG.worker;
  if (model && Number(ENV_TPM_OVERRIDES[model]) > 0) return Number(ENV_TPM_OVERRIDES[model]);
  if (model && Number(liveTpmCaps[model]) > 0) return Number(liveTpmCaps[model]);
  return cfg.tpmCap;
}

// Auto-tune a model's TPM cap from a provider's x-ratelimit-limit-tokens header.
// Lets the bucket track the real account-tier limit without manual config.
// Never overrides an explicit AI_TPM_CAPS_JSON value for that model.
function setTpmCapForModel(model, tpm) {
  if (!model || !Number.isFinite(tpm) || tpm <= 0) return;
  if (Number(ENV_TPM_OVERRIDES[model]) > 0) return; // explicit override wins
  liveTpmCaps[model] = tpm;
}

function nextUtcMidnight(now = Date.now()) {
  const d = new Date(now);
  d.setUTCHours(24, 0, 0, 0);
  return d.getTime();
}

// Non-retryable: retrying a daily-budget rejection just wastes attempts.
class RateLimitError extends Error {
  constructor(message, resetAt) {
    super(message);
    this.name = "RateLimitError";
    this.statusCode = 429;
    this.status = 429; // consumed by the express error middleware
    this.retryable = false;
    this.resetAt = resetAt; // epoch ms when the budget resets (optional)
  }
}

class ProviderLimiter {
  constructor({ maxConcurrent, rpdCap = 0, role = "worker", windowMs = 60000 }) {
    this.windowMs = windowMs;
    this.maxConcurrent = maxConcurrent;
    this.active = 0;
    this.waiters = [];
    this.role = role;
    this.rpdCap = rpdCap;
    this.rpdCount = 0;
    this.rpdReset = nextUtcMidnight();
    // Per-model sliding TPM buckets, so each model is capped independently at
    // its own free-tier rate (bigger worker models can be given higher caps).
    this.tpmBuckets = new Map(); // model -> { tokens, last }
  }

  _consumeDailyBudget() {
    const now = Date.now();
    if (now >= this.rpdReset) {
      this.rpdCount = 0;
      this.rpdReset = nextUtcMidnight(now);
    }
    if (this.rpdCap > 0 && this.rpdCount >= this.rpdCap) {
      throw new RateLimitError(
        `Daily AI generation limit reached (${this.rpdCap}/day). It resets at ${new Date(this.rpdReset).toISOString()}.`,
        this.rpdReset,
      );
    }
    this.rpdCount++;
  }

  async _acquireConcurrency() {
    if (this.active < this.maxConcurrent) {
      this.active++;
      return;
    }
    await new Promise((resolve) => this.waiters.push(resolve));
  }

  _releaseConcurrency() {
    if (this.waiters.length > 0) {
      // Hand the slot directly to the next waiter; active count is unchanged.
      const next = this.waiters.shift();
      next();
    } else {
      this.active--;
    }
  }

  async _acquireTokens(model, weight) {
    const cap = Math.floor(getTpmCapForModel(this.role, model) * SAFETY);
    let bucket = this.tpmBuckets.get(model);
    if (!bucket) {
      bucket = { tokens: cap, last: Date.now() };
      this.tpmBuckets.set(model, bucket);
    }
    const w = Math.min(Math.max(weight, 1), cap);
    // Busy-wait on a timer: a scheduler with per-model wake-up events would be
    // more CPU-efficient, but the sliding-bucket math needs the true elapsed
    // wall-clock time to refill correctly. setTimeout-based polling at 25ms
    // granularity is simpler and accurate enough for TPM-level (~1.7s per token)
    // granularity. The wait is IO-free so there's no real throughput loss.
    while (true) {
      const now = Date.now();
      const elapsed = now - bucket.last;
      if (elapsed > 0) {
        bucket.tokens = Math.min(
          cap,
          bucket.tokens + (elapsed / this.windowMs) * cap,
        );
        bucket.last = now;
      }
      if (bucket.tokens >= w) {
        bucket.tokens -= w;
        return;
      }
      const waitMs = Math.ceil(((w - bucket.tokens) / cap) * this.windowMs) + 25;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }

  async run(fn, weight = 1000, model) {
    this._consumeDailyBudget(); // fail fast before holding any slot
    await this._acquireConcurrency();
    try {
      await this._acquireTokens(model, weight);
      return await fn();
    } finally {
      this._releaseConcurrency();
    }
  }
}

const limiters = {};

function getLimiter(role) {
  if (!limiters[role]) {
    const cfg = ROLE_CONFIG[role] || ROLE_CONFIG.worker;
    limiters[role] = new ProviderLimiter({ ...cfg, role });
  }
  return limiters[role];
}

/**
 * Enqueue a generation job under the role's rate/TPM limits.
 * @param {{ provider: 'orchestrator'|'worker', weight?: number, model?: string, fn: Function }} job
 * @returns {Promise<any>} resolves with the generation result
 */
async function enqueue({ provider, weight = 1000, model, fn }) {
  const role = provider === "worker" ? "worker" : "orchestrator";
  return getLimiter(role).run(fn, weight, model);
}

module.exports = { enqueue, getLimiter, ROLE_CONFIG, ProviderLimiter, RateLimitError, getTpmCapForModel, setTpmCapForModel };
