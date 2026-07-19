function isRetryableGoogleError(error) {
  const message = String(error?.message ?? "").toLowerCase();



  return (
    error?.code === 429 ||
    error?.code === 500 ||
    error?.code === 502 ||
    error?.code === 503 ||
    error?.code === 504 ||
    error?.status === 429 ||
    error?.status === 500 ||
    error?.status === 502 ||
    error?.status === 503 ||
    error?.status === 504 ||
    error?.status === "AI_INVALID_JSON" ||
    error?.status === "RESOURCE_EXHAUSTED" ||
    error?.status === "INTERNAL" ||
    error?.status === "UNAVAILABLE" ||
    error?.status === "DEADLINE_EXCEEDED" ||
    message.includes("RESOURCE_EXHAUSTED") ||
    message.includes("INTERNAL") ||
    message.includes("UNAVAILABLE") ||
    message.includes("DEADLINE_EXCEEDED") ||
    message.includes("deadline") ||
    message.includes("high demand") ||
    message.includes("quota") ||
    message.includes("rate limit") ||
    message.includes("timeout") ||
    message.includes("timed out") ||
    message.includes("aborted") ||
    message.includes("status code 500") ||
    message.includes("status code 502") ||
    message.includes("status code 503") ||
    message.includes("status code 504") ||
    message.includes("Local LLM failed") ||
    message.includes("status code 429") ||
    message.includes("rate_limit_exceeded") ||
    message.includes("validation") ||
    message.includes("failed validation")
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

      let waitTime = Math.min(2000, 500 * 2 ** i);
      const match = String(error.message || "").match(/Please (?:retry|try again) in (\d+(\.\d+)?)/i);
      if (match) {
        waitTime = (parseFloat(match[1]) + 1.5) * 1000;
        console.log(`[retry] Extracted retry delay: waiting ${waitTime / 1000}s...`);
      }
      await new Promise((resolve) => setTimeout(resolve, waitTime));
    }
  }

  throw lastError;
}

module.exports = {
  withRetry,
};
