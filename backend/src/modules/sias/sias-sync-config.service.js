"use strict";

const cron = require("node-cron");
const { prisma } = require("../../shared/lib/db");
const {
  CONFIG_ID,
  DEFAULT_CRON,
  DEFAULT_TIMEZONE,
  DEFAULT_DEPARTMENT,
  DEFAULT_LEVEL,
} = require("./sias.constants");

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

/** (Re)register the cron task from config. Safe to call repeatedly. */
function applySyncSchedule({ enabled, cronExpression, timezone }) {
  stopCurrentTask();
  if (!enabled) return null;

  currentTask = cron.schedule(
    cronExpression,
    async () => {
      console.log("[sias-rpa] scheduled tick started");
      try {
        // Deferred require breaks the boot-time cycle: the schedule is needed
        // at boot, the job only at tick time.
        const { runScheduledSync } = require("./rpa-sync.job");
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

module.exports = { getSyncConfig, applySyncSchedule, bootSchedule, stopCurrentTask };
