function isRetryableGoogleError(error) {
  const message = String(error?.message ?? "");

  if (message.includes("timeout") || message.includes("aborted")) {
    return false;
  }

  return (
    error?.code === 429 ||
    error?.code === 500 ||
    error?.code === 502 ||
    error?.code === 503 ||
    error?.status === 429 ||
    error?.status === 500 ||
    error?.status === 502 ||
    error?.status === 503 ||
    error?.status === "AI_INVALID_JSON" ||
    error?.status === "RESOURCE_EXHAUSTED" ||
    error?.status === "INTERNAL" ||
    error?.status === "UNAVAILABLE" ||
    message.includes("RESOURCE_EXHAUSTED") ||
    message.includes("INTERNAL") ||
    message.includes("UNAVAILABLE") ||
    message.includes("high demand") ||
    message.includes("quota") ||
    message.includes("rate limit")
  );
}

async function withRetry(fn, attempts = 10) {
  let lastError;

  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      console.warn(`Attempt ${i + 1}/${attempts} failed`, error.message);

      if (!isRetryableGoogleError(error)) {
        throw error;
      }

      await new Promise((resolve) =>
        setTimeout(resolve, Math.min(30000, 1000 * 2 ** i)),
      );
    }
  }

  throw lastError;
}

module.exports = {
  withRetry,
};
