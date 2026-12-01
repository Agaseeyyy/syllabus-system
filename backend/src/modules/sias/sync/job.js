"use strict";

const cron = require("node-cron");
const { prisma } = require("../../../shared/lib/db");
const {
  CONFIG_ID,
  DEFAULT_CRON,
  DEFAULT_TIMEZONE,
  DEFAULT_DEPARTMENT,
  DEFAULT_LEVEL,
} = require("../constants");
const { runRpaSync } = require("./service");

let inFlight = null;
let currentTask = null;

/** DB row when present, otherwise the documented defaults. */
async function getSyncConfig() {
  const row = await prisma.siasSyncConfig.findUnique({ where: { id: CONFIG_ID } });
  return {
    enabled: row?.enabled ?? false,
    cronExpression: row?.cronExpression ?? DEFAULT_CRON,
    timezone: row?.timezone ?? DEFAULT_TIMEZONE,
    department: row?.department ?? DEFAULT_DEPARTMENT,
    level: row?.level ?? DEFAULT_LEVEL,
    source: row ? "db" : "defaults",
    updatedAt: row?.updatedAt ?? null,
  };
}

function stopCurrentTask() {
  if (currentTask) {
    currentTask.stop();
    currentTask = null;
  }
}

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

/** (Re)register the cron task from config. Safe to call repeatedly. */
function applySyncSchedule({ enabled, cronExpression, timezone }) {
  stopCurrentTask();
  if (!enabled) return null;

  currentTask = cron.schedule(
    cronExpression,
    async () => {
      console.log("[sias-rpa] scheduled tick started");
      try {
        await runScheduledSync();
        console.log("[sias-rpa] scheduled tick completed");
      } catch (err) {
        console.error("[sias-rpa] scheduled tick failed:", err?.message);
      }
    },
    { timezone: timezone || DEFAULT_TIMEZONE },
  );
  return currentTask;
}

/** Boot hook: register the DB-driven schedule. Disabled by default. */
async function bootSchedule() {
  const config = await getSyncConfig();
  if (config.enabled && cron.validate(config.cronExpression)) {
    applySyncSchedule(config);
    console.log(
      `[sias-rpa] schedule registered: "${config.cronExpression}" (${config.timezone}) [${config.source}]`,
    );
  } else {
    console.log(`[sias-rpa] schedule disabled [${config.source}]`);
  }
  return config;
}

/** Boot hook, called once from app.js alongside the book-sync job. */
function startRpaSyncJob() {
  bootSchedule().catch((err) =>
    console.error("[sias-rpa] boot schedule failed:", err?.message),
  );
  return null;
}

module.exports = { startRpaSyncJob, runScheduledSync };
