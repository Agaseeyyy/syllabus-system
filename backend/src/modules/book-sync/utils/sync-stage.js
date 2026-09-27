/**
 * Runs one sync stage without letting its failure reject the caller. The
 * nightly tick used to await fetch stages unprotected, so a Koha page 500
 * aborted the whole run and the enrichment phases below it never executed.
 * @returns {Promise<{ok: boolean, value?: unknown, error?: string}>}
 */
async function runStage(label, fn) {
  try {
    return { ok: true, value: await fn() };
  } catch (err) {
    console.error(`[bookSync] ${label} failed:`, err?.message);
    return { ok: false, error: err?.message ?? String(err) };
  }
}

module.exports = { runStage };
