const { runBookSync } = require("./book-sync.service");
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
      const sourceTypes = [SOURCE_TYPES.OPEN_ALEX, SOURCE_TYPES.OAPEN];
      if (process.env.OFFICIAL_LIBRARY_URL) {
        sourceTypes.push(SOURCE_TYPES.CSPC_LIBRARY);
      }
      return await runBookSync({ sourceTypes });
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
