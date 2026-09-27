const { runBookSync, runBackfillPhases, sweepKohaCatalog } = require("./book-sync.service");
const { bootSchedule } = require("./sync-config.service");
const { createSyncJob, finishSyncJob } = require("./sync-job.repository");
const { runStage } = require("./utils/sync-stage");

const ENRICHMENT_PHASES = ["descriptions", "rechunk", "embeddings", "content"];

let inFlight = null;

/**
 * Nightly enrichment, recorded as one row in sync history. The per-batch
 * EMBEDDING_BACKFILL rows only prove the embedding phase ran, so before this a
 * failed descriptions/rechunk/content phase left no trace in the admin UI. The
 * aggregate error from runBackfillPhases names every failed phase, so a FAILED
 * row is enough to tell a clean night from a partial one.
 */
async function runEnrichmentWithHistory() {
  // finishSyncJob replaces metadata rather than merging, so the phase list is
  // repeated on every write: a RUNNING row has to say what it asked for too.
  const base = { phase: "ENRICHMENT", phases: ENRICHMENT_PHASES };
  const job = await createSyncJob("ENRICHMENT", base);
  try {
    const results = await runBackfillPhases(ENRICHMENT_PHASES, null);
    await finishSyncJob(job.id, {
      status: "COMPLETED",
      // sync history has no metadata view, so the per-phase counts land in the
      // record columns the table already renders: descriptions, rechunk and
      // embeddings modify existing books, only content ingestion adds them.
      recordsUpdated:
        (results.descriptions?.descriptionsBackfilled ?? 0) +
        (results.rechunk?.booksRechunked ?? 0) +
        (results.embeddings?.booksEmbedded ?? 0),
      recordsCreated: results.content?.booksIngested ?? 0,
      metadata: { ...base, results },
    });
    return results;
  } catch (err) {
    await finishSyncJob(job.id, {
      status: "FAILED",
      errorMessage: err?.message ?? String(err),
      recordsFailed: err?.failedPhaseCount ?? 1,
      metadata: base,
    });
    throw err;
  }
}

async function runNightlySync() {
  if (inFlight) {
    console.warn("[book-sync] previous run still in flight, skipping tick");
    return { skipped: true };
  }

  inFlight = (async () => {
    try {
      const { SOURCE_TYPES } = require("./utils/constants");
      const web = await runStage("web sync", () =>
        runBookSync({
          sourceTypes: [SOURCE_TYPES.OPEN_ALEX, SOURCE_TYPES.OAPEN],
          skipEnrichment: true,
        })
      );

      // Koha runs as a resumable cursor-based sweep instead of the head-only
      // early-stop scan, so successive nights keep walking deeper into the
      // ~45k-item catalog where the early-stop used to cut every run off.
      let koha = null;
      if (process.env.OFFICIAL_LIBRARY_URL) {
        koha = await runStage("Koha sweep", () => sweepKohaCatalog());
      }

      // Enrich last so sweep-created books are in scope. Same phases the
      // inline runBookSync enrichment ran, across all sources. A failed fetch
      // stage above must not skip it, or new books never get descriptions or
      // embeddings.
      const enrichment = await runStage("enrichment", () => runEnrichmentWithHistory());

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
