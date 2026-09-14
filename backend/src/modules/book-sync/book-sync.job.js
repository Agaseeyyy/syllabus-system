const { runBookSync, runBackfillPhases, sweepKohaCatalog } = require("./book-sync.service");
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
      const web = await runBookSync({
        sourceTypes: [SOURCE_TYPES.OPEN_ALEX, SOURCE_TYPES.OAPEN],
        skipEnrichment: true,
      });

      // Koha runs as a resumable cursor-based sweep instead of the head-only
      // early-stop scan, so successive nights keep walking deeper into the
      // ~45k-item catalog where the early-stop used to cut every run off.
      let koha = null;
      if (process.env.OFFICIAL_LIBRARY_URL) {
        koha = await sweepKohaCatalog();
      }

      // Enrich last so sweep-created books are in scope. Same phases the
      // inline runBookSync enrichment ran, across all sources.
      const enrichment = await runBackfillPhases(["descriptions", "rechunk", "embeddings", "content"], null);

      return { web, koha, enrichment };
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
