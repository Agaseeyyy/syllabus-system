const { prisma } = require("../../shared/lib/db");
const {
  runBookSync,
  runBackfillPhases,
  BACKFILL_PHASES,
  SOURCE_TYPES,
  getSyncConfig,
  updateSyncConfig,
  requestCancelJob,
  KOHA_CATALOG_MAX_PAGES,
} = require("../book-sync");
const { recordAudit } = require("./audit.service");

let manualRunInFlight = false;
let manualRunPhase = null;

function getSchedule() {
  return getSyncConfig();
}

async function updateSchedule(input, actor) {
  const cfg = await updateSyncConfig(input);
  recordAudit({
    actorId: actor.id,
    action: "SYNC_SCHEDULE_UPDATED",
    entityType: "sync_config",
    entityId: "default",
    metadata: { enabled: cfg.enabled, cronExpression: cfg.cronExpression, timezone: cfg.timezone },
    ip: actor.ip,
  });
  return cfg;
}

// Jobs older than this interval are terminated runs from previous failures.
const RUNNING_FRESHNESS_MS = 2 * 60 * 60 * 1000;

async function getOverview() {
  const freshCutoff = new Date(Date.now() - RUNNING_FRESHNESS_MS);
  const [totalBooks, totalChunks, totalAuthors, booksWithEmbedding, running, recentJobs, lastFinished, schedule] =
    await Promise.all([
      prisma.book.count(),
      prisma.bookChunk.count(),
      prisma.author.count(),
      prisma.book.count({ where: { embeddedAt: { not: null } } }),
      prisma.bookSyncJob.findFirst({
        // CANCEL_REQUESTED still counts as running: the owning worker has
        // not finalized it yet (it stops at the next page boundary).
        where: { status: { in: ["RUNNING", "CANCEL_REQUESTED"] }, startedAt: { gte: freshCutoff } },
        orderBy: { startedAt: "desc" },
      }),
      prisma.bookSyncJob.findMany({ take: 10, orderBy: { startedAt: "desc" } }),
      prisma.bookSyncJob.findFirst({
        where: { status: { notIn: ["RUNNING", "CANCEL_REQUESTED"] } },
        // Postgres sorts NULLs first on DESC, and the boot sweep can leave a job
        // with a null finishedAt — without nulls:"last" that orphan wins.
        orderBy: { finishedAt: { sort: "desc", nulls: "last" } },
      }),
      getSchedule(),
    ]);

  const cfg = schedule;
  return {
    stats: {
      totalBooks,
      totalChunks,
      totalAuthors,
      embeddingCoveragePct: totalBooks > 0 ? Math.round((booksWithEmbedding / totalBooks) * 100) : 0,
      booksWithEmbedding,
      manualRunInFlight,
      manualRunPhase,
    },
    runningJob: running,
    lastCompletedJob: lastFinished,
    recentJobs,
    schedule: {
      enabled: cfg.enabled,
      cron: cfg.enabled ? cfg.cronExpression : null,
      cronExpression: cfg.cronExpression,
      timezone: cfg.timezone,
      kohaSweepPage: cfg.kohaSweepPage,
      source: cfg.source,
      updatedAt: cfg.updatedAt,
      description: cfg.enabled
        ? `Scheduled sync: ${cfg.cronExpression} (${cfg.timezone})`
        : "Schedule disabled. Use manual triggers or enable it.",
      sources: process.env.OFFICIAL_LIBRARY_URL
        ? [SOURCE_TYPES.OPEN_ALEX, SOURCE_TYPES.OAPEN, SOURCE_TYPES.CSPC_LIBRARY]
        : [SOURCE_TYPES.OPEN_ALEX, SOURCE_TYPES.OAPEN],
    },
  };
}

async function listJobs({ page = 1, pageSize = 20, status, sourceType } = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeSize = Math.min(100, Math.max(1, Number(pageSize) || 20));
  const where = {};
  if (status) where.status = status;
  if (sourceType) where.sourceType = sourceType;

  const [total, jobs] = await Promise.all([
    prisma.bookSyncJob.count({ where }),
    prisma.bookSyncJob.findMany({
      where,
      orderBy: { startedAt: "desc" },
      skip: (safePage - 1) * safeSize,
      take: safeSize,
    }),
  ]);

  return {
    jobs: jobs.map((j) => ({
      ...j,
      durationMs:
        j.finishedAt && j.startedAt ? j.finishedAt.getTime() - j.startedAt.getTime() : null,
    })),
    pagination: { page: safePage, pageSize: safeSize, total, totalPages: Math.ceil(total / safeSize) },
  };
}

/**
 * Fire-and-forget sync trigger. Returns immediately; monitor via job rows.
 * Pass `phases` (subset of BACKFILL_PHASES) for a backfill-only run with no
 * external fetching — enrichment runs against stored books scoped to the
 * selected source tags. `fullSync` refreshes stored Koha books with missing
 * years, then disables incremental early-stop to walk the full catalog.
 * `kohaStartPage` (1–500) picks which catalog page a manual Koha run begins on.
 * @param {{sourceTypes?: string[], skipEnrichment?: boolean, phases?: string[], fullSync?: boolean, kohaStartPage?: number}} opts
 */
async function triggerSync({ sourceTypes, skipEnrichment = false, phases, fullSync = false, kohaStartPage }, actor) {
  if (manualRunInFlight) {
    return { started: false, reason: "A manual sync is currently running." };
  }

  const validSources = Object.values(SOURCE_TYPES);
  let selected = sourceTypes?.filter((s) => validSources.includes(s));

  let startPage = 1;
  if (kohaStartPage !== undefined && kohaStartPage !== null) {
    const page = Math.floor(Number(kohaStartPage));
    if (!Number.isFinite(page) || page < 1 || page > KOHA_CATALOG_MAX_PAGES) {
      return { started: false, reason: `Koha start page must be between 1 and ${KOHA_CATALOG_MAX_PAGES}.` };
    }
    startPage = page;
  }

  const wanted = Array.isArray(phases)
    ? [...new Set(phases)].filter((p) => BACKFILL_PHASES.includes(p))
    : [];

  if (!selected || selected.length === 0) {
    selected = wanted.length > 0
      ? validSources
      : (process.env.OFFICIAL_LIBRARY_URL
          ? [SOURCE_TYPES.OPEN_ALEX, SOURCE_TYPES.OAPEN, SOURCE_TYPES.CSPC_LIBRARY]
          : [SOURCE_TYPES.OPEN_ALEX, SOURCE_TYPES.OAPEN]);
  }

  const onPhase = (phase) => {
    manualRunPhase = phase;
    if (phase) console.log(`[admin] enrichment phase: ${phase}`);
  };
  const settle = (label) => ({
    ok: () => console.log(`[admin] manual book ${label} completed`),
    fail: (err) => console.error(`[admin] manual book ${label} failed:`, err?.message),
  });

  if (wanted.length > 0) {
    manualRunInFlight = true;
    recordAudit({
      actorId: actor.id,
      action: "BOOK_SYNC_BACKFILL_TRIGGERED",
      entityType: "book_sync",
      metadata: { phases: wanted, sourceTypes: selected },
    });

    manualRunPhase = "backfill";
    // Detached — the HTTP request returns right away.
    const done = settle(`backfill (${wanted.join(", ")})`);
    runBackfillPhases(wanted, selected, onPhase)
      .then(done.ok)
      .catch(done.fail)
      .finally(() => {
        manualRunInFlight = false;
        manualRunPhase = null;
      });

    return { started: true, backfill: true, phases: wanted, sourceTypes: selected };
  }

  manualRunInFlight = true;
  recordAudit({
    actorId: actor.id,
    action: "BOOK_SYNC_TRIGGERED",
    entityType: "book_sync",
    metadata: { sourceTypes: selected, skipEnrichment, fullSync },
  });

  manualRunPhase = "sync";
  // Detached — the HTTP request returns right away.
  const done = settle("sync");
  runBookSync({
    sourceTypes: selected,
    skipEnrichment,
    fullSync,
    kohaOptions: {
      earlyStopOnExisting: !fullSync,
      startPage,
      refreshMissingYearsFirst: fullSync,
    },
    onPhase,
  })
    .then(done.ok)
    .catch(done.fail)
    .finally(() => {
      manualRunInFlight = false;
      manualRunPhase = null;
    });

  return { started: true, sourceTypes: selected, skipEnrichment };
}

/**
 * Ask a running Koha scan to stop at its next page boundary (cooperative —
 * the worker finishes the job as CANCELLED itself). Only Koha jobs poll for
 * cancel; other sources run short enough that mid-run cancel isn't wired.
 */
async function cancelJob(jobId, actor) {
  const job = await prisma.bookSyncJob.findUnique({
    where: { id: jobId },
    select: { status: true, sourceType: true },
  });
  if (!job) return { cancelled: false, reason: "Job not found." };
  if (job.status !== "RUNNING") return { cancelled: false, reason: "Job is no longer running." };
  if (job.sourceType !== SOURCE_TYPES.CSPC_LIBRARY) {
    return { cancelled: false, reason: "Only Koha catalog scans can be cancelled mid-run." };
  }

  const cancelled = await requestCancelJob(jobId);
  if (cancelled) {
    recordAudit({
      actorId: actor.id,
      action: "BOOK_SYNC_CANCELLED",
      entityType: "book_sync",
      entityId: jobId,
      ip: actor.ip,
    });
  }
  return { cancelled, reason: cancelled ? null : "Job finished before the cancel landed." };
}

module.exports = { getOverview, listJobs, triggerSync, cancelJob, getSchedule, updateSchedule };
