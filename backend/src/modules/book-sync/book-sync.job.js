const cron = require("node-cron");
const { runBookSync } = require("./bookSync.service");
const { SOURCE_TYPES } = require("./utils/constants");

let inFlight = null;

async function runNightlySync() {
  if (inFlight) {
    console.warn("[book-sync] previous run still in flight, skipping tick");
    return { skipped: true };
  }

  inFlight = (async () => {
    try {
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

function startBookSyncJob() {
  if (process.env.ENABLE_BOOK_SYNC !== "true") {
    console.log(
      "[book-sync] ENABLE_BOOK_SYNC is not 'true'; nightly job not registered",
    );
    return null;
  }

  const task = cron.schedule(
    "0 3 * * *",
    async () => {
      console.log("[book-sync] nightly tick started");
      try {
        await runNightlySync();
        console.log("[book-sync] nightly tick completed");
      } catch (err) {
        console.error("[book-sync] nightly tick failed:", err?.message);
      }
    },
    { timezone: "Asia/Manila" },
  );

  console.log("[book-sync] nightly job scheduled at 0 3 * * * (Asia/Manila)");
  return task;
}

module.exports = {
  startBookSyncJob,
  runNightlySync,
};
