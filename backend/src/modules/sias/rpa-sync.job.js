"use strict";

const { getSyncConfig, bootSchedule } = require("./sias-sync-config.service");
const { runRpaSync } = require("./rpa-sync.service");

let inFlight = null;

/** One scheduled run per tick; no overlapping faculty/course scans. */
async function runScheduledSync() {
  if (inFlight) {
    console.warn("[sias-rpa] previous run still in flight, skipping tick");
    return { skipped: true };
  }
  inFlight = (async () => {
    const config = await getSyncConfig();
    return runRpaSync({
      department: config.department,
      level: config.level,
      overwriteManualCourses: false,
      actorId: null,
    });
  })();
  try {
    return await inFlight;
  } finally {
    inFlight = null;
  }
}

/** Boot hook, called once from app.js alongside the book-sync job. */
function startRpaSyncJob() {
  bootSchedule().catch((err) =>
    console.error("[sias-rpa] boot schedule failed:", err?.message),
  );
  return null;
}

module.exports = { startRpaSyncJob, runScheduledSync };
