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

// Raw provider TPM caps (SAFETY is applied once in the ProviderLimiter ctor).
// Free-tier reality: Gemma-4 orchestrator ~15K TPM, Groq llama-3.1-8b 6K TPM.
const ROLE_CONFIG = {
  orchestrator: {
    tpmCap: Number(env.AI_TPM_CAP_ORCHESTRATOR) || 15000,
    maxConcurrent: Number(env.AI_CONCURRENCY_ORCHESTRATOR) || 2,
  },
  worker: {
    tpmCap: Number(env.AI_TPM_CAP_WORKER) || 6000,
    maxConcurrent: Number(env.AI_CONCURRENCY_WORKER) || 1,
  },
};

class ProviderLimiter {
  constructor({ tpmCap, maxConcurrent, windowMs = 60000 }) {
    this.cap = Math.floor(tpmCap * SAFETY);
    this.windowMs = windowMs;
    this.maxConcurrent = maxConcurrent;
    this.tokens = this.cap;
    this.last = Date.now();
    this.active = 0;
    this.waiters = [];
  }

  async _acquireConcurrency() {
    if (this.active < this.maxConcurrent) {
      this.active++;
      return;
    }
    await new Promise((resolve) => this.waiters.push(resolve));
  }

  _releaseConcurrency() {
    this.active--;
    if (this.waiters.length > 0) {
      const next = this.waiters.shift();
      next();
    }
  }

  async _acquireTokens(weight) {
    const w = Math.min(Math.max(weight, 1), this.cap);
    // Busy-wait on a timer until the bucket has enough tokens.
    while (true) {
      const now = Date.now();
      const elapsed = now - this.last;
      if (elapsed > 0) {
        this.tokens = Math.min(
          this.cap,
          this.tokens + (elapsed / this.windowMs) * this.cap,
        );
        this.last = now;
      }
      if (this.tokens >= w) {
        this.tokens -= w;
        return;
      }
      const waitMs = Math.ceil(((w - this.tokens) / this.cap) * this.windowMs) + 25;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }

  async run(fn, weight = 1000) {
    await this._acquireConcurrency();
    try {
      await this._acquireTokens(weight);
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
    limiters[role] = new ProviderLimiter(cfg);
  }
  return limiters[role];
}

/**
 * Enqueue a generation job under the role's rate/TPM limits.
 * @param {{ provider: 'orchestrator'|'worker', weight?: number, fn: Function }} job
 * @returns {Promise<any>} resolves with the generation result
 */
async function enqueue({ provider, weight = 1000, fn }) {
  const role = provider === "worker" ? "worker" : "orchestrator";
  return getLimiter(role).run(fn, weight);
}

module.exports = { enqueue, getLimiter, ROLE_CONFIG, ProviderLimiter };
