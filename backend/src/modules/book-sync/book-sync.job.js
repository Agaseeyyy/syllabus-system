const { runBookSync, runBackfillPhases } = require("./book-sync.service");
const { bootSchedule } = require("./sync-config.service");

let inFlight = null;

async function runNightlySync() {
  if (inFlight) {
    console.warn("[book-sync] previous run still in flight, skipping tick");
    return { skipped: true };
  }

  inFlight = (async () => {
    try {
      const { SOURCE_TYPES } = require("./utils/constants");
      // Koha is not part of the nightly run: its catalog scan is a manual,
      // resumable cursor sweep (admin "Full catalog scan"), so the cron never
      // competes with it for the library server.
      const web = await runBookSync({
        sourceTypes: [SOURCE_TYPES.OPEN_ALEX, SOURCE_TYPES.OAPEN],
        skipEnrichment: true,
      });

      // Enrich last so any new books are in scope. Same phases the
      // inline runBookSync enrichment ran, across all sources.
      const enrichment = await runBackfillPhases(["descriptions", "rechunk", "embeddings", "content"], null);

      return { web, enrichment };
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}

/**
 * Boot hook — registers the DB-driven schedule (env ENABLE_BOOK_SYNC as
 * bootstrap default). Exported through the module barrel for app wiring.
 */
function startBookSyncJob() {
  bootSchedule().catch((err) => console.error("[book-sync] boot schedule failed:", err?.message));
  return null;
}

module.exports = {
  startBookSyncJob,
  runNightlySync,
};
