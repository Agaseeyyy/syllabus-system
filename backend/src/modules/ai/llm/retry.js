const TRANSIENT_ERROR_PATTERN =
  /timeout|timed out|unavailable|internal server error|\bHTTP(?: status)?[:\s]+5\d\d\b|rate.?limit|quota|too many requests|provider busy|请求数限制|频率限制|达到总请求/i;
const PROVIDER_BUSY_TEXT_PATTERN =
  /\b(429|rate.?limit|quota|insufficient balance|too many requests|busy)\b/i;
// Long backoffs for provider rate-limit/busy bodies: 2s, 5s, 10s, 20s (+ jitter).
const BUSY_RETRY_DELAYS_MS = [2000, 5000, 10000, 20000];
const BUSY_JITTER_MS = 1000;

class ProviderBusyError extends Error {
  constructor(message) {
    super(message);
    this.name = "ProviderBusyError";
    this.transient = "rate_limit";
  }
}

// A request the provider refused because the prompt does not fit its context
// window is a property of the payload, not of the moment: nothing about a
// retry changes either. (Measured on a live run that sent the identical
// oversized request three times.) Relays report it under a few different
// shapes, so the reason is read from the error, its nested cause, and the
// captured response body.
const CONTEXT_LIMIT_CODES = new Set(["context_length_exceeded", "context_length_invalid", "context_length_support_exceeded", "string_above_max_length"]);
const CONTEXT_LIMIT_PATTERN = /context[_\s-]?(?:length|window)|maximum input tokens|input tokens?.*exceed|exceeds? .*maximum (?:context|input)|prompt is too long|request is too large|too many (?:input )?tokens/i;

function contextLimitCause(error) {
  const seen = new Set();
  const queue = [error];
  while (queue.length && seen.size < 8) {
    const current = queue.shift();
    if (!current || seen.has(current)) continue;
    seen.add(current);
    if (typeof current === "string") {
      if (CONTEXT_LIMIT_PATTERN.test(current)) return current.slice(0, 300);
      continue;
    }
    if (typeof current !== "object") continue;
    const code = String(current.code ?? current.error?.code ?? "");
    if (CONTEXT_LIMIT_CODES.has(code)) return String(current.error?.message ?? current.message ?? code).slice(0, 300);
    for (const text of [current.message, current.responseBody, current.text, current.data]) {
      if (typeof text === "string" && CONTEXT_LIMIT_PATTERN.test(text)) return text.slice(0, 300);
    }
    queue.push(current.cause, current.error);
    for (const nested of Array.isArray(current.errors) ? current.errors : []) queue.push(nested);
  }
  return null;
}

function isPermanentRequestError(error) {
  return Boolean(contextLimitCause(error));
}

function looksLikeProviderBusyText(text) {
  const t = String(text ?? "").trim();
  // Small authorized deltas are valid answers, not evidence of rate limiting.
  // JSON validity and schema errors belong to parse-validate, including {}.
  if (/^(?:\{|\[|```(?:json)?\s*[[{])/i.test(t)) return false;
  return t.length < 50 || PROVIDER_BUSY_TEXT_PATTERN.test(t);
}

function isProviderBusyError(err) {
  if (err?.reasonCode) return false;
  const status = err?.statusCode ?? err?.status;
  if (typeof status === "number") return status === 429;
  if (typeof status === "string" && status.startsWith("AI_")) return false;
  return err instanceof ProviderBusyError || err?.transient === "rate_limit" ||
    /rate.?limit|quota|too many requests|provider busy|请求数限制|频率限制|达到总请求/i.test(String(err?.message ?? ""));
}

function isTransientProviderError(err) {
  if (err?.reasonCode) return false;
  if (isPermanentRequestError(err)) return false;
  const status = err?.statusCode ?? err?.status;
  if (typeof status === "number") return [408, 429].includes(status) || status >= 500 && status <= 599;
  if (typeof status === "string" && status.startsWith("AI_")) return false;
  const code = err?.code ?? err?.cause?.code;
  return isProviderBusyError(err) || ["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET"].includes(code) ||
    TRANSIENT_ERROR_PATTERN.test(String(err?.message ?? ""));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function busyDelayMs(attempt) {
  const base = BUSY_RETRY_DELAYS_MS[Math.min(attempt, BUSY_RETRY_DELAYS_MS.length - 1)];
  return base + Math.floor(Math.random() * BUSY_JITTER_MS);
}

async function withRetry(fn, attempts = 3) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      // Only retry on transient network/provider errors — not validation or auth failures.
      if (!isTransientProviderError(error) || i === attempts - 1) throw error;
      await sleep(isProviderBusyError(error) ? busyDelayMs(i) : 1000 * 2 ** i);
    }
  }
  throw lastError;
}

module.exports = {
  withRetry,
  ProviderBusyError,
  looksLikeProviderBusyText,
  isProviderBusyError,
  isTransientProviderError,
  isPermanentRequestError,
  contextLimitCause,
  busyDelayMs,
  sleep,
};
