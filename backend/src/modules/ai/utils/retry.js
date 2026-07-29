async function withRetry(fn, attempts = 3) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const msg = String(error?.message ?? "").toLowerCase();
      // Only retry on transient network/provider errors — not validation or auth failures.
      const isTransient = /timeout|timed out|unavailable|internal|5\d\d/i.test(msg);
      if (!isTransient || i === attempts - 1) throw error;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
    }
  }
  throw lastError;
}

module.exports = { withRetry };
