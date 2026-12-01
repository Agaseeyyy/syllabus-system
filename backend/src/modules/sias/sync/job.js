"use strict";

const { getSyncConfig, bootSchedule } = require("../config/sync-config.service");
const { runRpaSync } = require("../sync/sync.service");

let inFlight = null;

/** Run one sync per tick. Do not overlap faculty or course scans. */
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
