const cron = require("node-cron");
const { prisma } = require("../../shared/lib/db");

const CONFIG_ID = "default";
const DEFAULT_TIMEZONE = "Asia/Manila";

let currentTask = null;

/**
 * Effective schedule: DB row is the admin-managed override; env
 * ENABLE_BOOK_SYNC remains the bootstrap default.
 */
async function getSyncConfig() {
  const row = await prisma.syncConfig.findUnique({ where: { id: CONFIG_ID } });
  const envEnabled = process.env.ENABLE_BOOK_SYNC === "true";

  return {
    enabled: row ? row.enabled : envEnabled,
    cronExpression: row?.cronExpression || "0 3 * * *",
    timezone: row?.timezone || DEFAULT_TIMEZONE,
    kohaSweepPage: row?.kohaSweepPage ?? 1,
    source: row ? "db" : "env",
    updatedAt: row?.updatedAt ?? null,
  };
}

/** Persist the manual Koha sweep cursor (next page to scan). */
async function setKohaSweepPage(page) {
  const safe = Math.max(1, Number(page) || 1);
  await prisma.syncConfig.upsert({
    where: { id: CONFIG_ID },
    update: { kohaSweepPage: safe },
    // First write materializes the row; keep the env bootstrap value for
    // `enabled` so the sweep can't silently switch the schedule off on a
    // fresh DB. Cron/timezone defaults match getSyncConfig's fallbacks.
    create: { id: CONFIG_ID, enabled: process.env.ENABLE_BOOK_SYNC === "true", kohaSweepPage: safe },
  });
}

function stopCurrentTask() {
  if (currentTask) {
    currentTask.stop();
    currentTask = null;
  }
}

/**
 * (Re)register the cron task from a config object. Safe to call repeatedly.
 */
function applySyncSchedule({ enabled, cronExpression, timezone }) {
  stopCurrentTask();
  if (!enabled) return null;

  currentTask = cron.schedule(
    cronExpression,
    async () => {
      console.log("[book-sync] scheduled tick started");
      try {
        // fallow-ignore-next-line circular-dependency — deferred require breaks the load-time cycle: the job needs the schedule at boot, the schedule only needs the job at tick time
        const { runNightlySync } = require("./book-sync.job");
        await runNightlySync();
        console.log("[book-sync] scheduled tick completed");
      } catch (err) {
        console.error("[book-sync] scheduled tick failed:", err?.message);
      }
    },
    { timezone: timezone || DEFAULT_TIMEZONE }
  );
  return currentTask;
}

/** Boot hook: sweep zombie jobs, then register the DB/env schedule once. */
async function bootSchedule() {
  // Jobs still RUNNING from a previous process can never finish — the
  // process that owned them is gone. Mark them INTERRUPTED so history
  // and gating stay truthful. CANCEL_REQUESTED counts too: the owning
  // worker was supposed to finish it as CANCELLED.
  try {
    const swept = await prisma.bookSyncJob.updateMany({
      where: { status: { in: ["RUNNING", "CANCEL_REQUESTED"] } },
      data: { status: "INTERRUPTED", errorMessage: "Server restarted before this job finished" },
    });
    if (swept.count > 0) console.log(`[book-sync] marked ${swept.count} stale job(s) as INTERRUPTED`);
  } catch (err) {
    console.error("[book-sync] zombie sweep failed:", err?.message);
  }

  const cfg = await getSyncConfig();
  if (cfg.enabled) {
    applySyncSchedule(cfg);
    console.log(`[book-sync] schedule registered: "${cfg.cronExpression}" (${cfg.timezone}) [${cfg.source}]`);
  } else {
    console.log(`[book-sync] schedule disabled [${cfg.source}]`);
  }
  return cfg;
}

function validateTimezone(tz) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Validate + persist + live-apply a new schedule.
 * @param {{enabled?: boolean, cronExpression?: string, timezone?: string, kohaSweepPage?: number}} input
 */
async function updateSyncConfig(input) {
  const current = await getSyncConfig();
  const next = {
    enabled: current.enabled,
    cronExpression: current.cronExpression,
    timezone: current.timezone,
  };

  if (typeof input.enabled === "boolean") next.enabled = input.enabled;
  if (typeof input.cronExpression === "string") {
    const expr = input.cronExpression.trim();
    if (!cron.validate(expr)) {
      throw new Error(`Invalid cron expression: "${expr}". Use 5 fields, e.g. "0 3 * * *" (daily 03:00).`);
    }
    next.cronExpression = expr;
  }
  if (typeof input.timezone === "string" && input.timezone.trim()) {
    const tz = input.timezone.trim();
    if (!validateTimezone(tz)) {
      throw new Error(`Unknown timezone: "${tz}". Use an IANA name, e.g. "Asia/Manila".`);
    }
    next.timezone = tz;
  }
  // Manual sweep-cursor override: set the page the next manual Koha full scan
  // resumes from (e.g. skip past a region already walked after a restart).
  if (input.kohaSweepPage !== undefined && input.kohaSweepPage !== null) {
    const page = Math.floor(Number(input.kohaSweepPage));
    const { KOHA_CATALOG_MAX_PAGES } = require("./utils/constants");
    if (!Number.isFinite(page) || page < 1 || page > KOHA_CATALOG_MAX_PAGES) {
      throw new Error(`Koha start page must be between 1 and ${KOHA_CATALOG_MAX_PAGES}.`);
    }
    next.kohaSweepPage = page;
  }

  const { kohaSweepPage, ...scheduleFields } = next;
  await prisma.syncConfig.upsert({
    where: { id: CONFIG_ID },
    update: scheduleFields,
    create: { id: CONFIG_ID, ...scheduleFields },
  });
  if (kohaSweepPage !== undefined) await setKohaSweepPage(kohaSweepPage);

  applySyncSchedule(next);

  return { ...(await getSyncConfig()), source: "db" };
}

module.exports = { getSyncConfig, updateSyncConfig, setKohaSweepPage, bootSchedule };
