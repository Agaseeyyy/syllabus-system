const { prisma } = require("../../shared/lib/db");
const {
  runBookSync,
  backfillDescriptions,
  rechunkBooksWithShortContent,
  backfillEmbeddings,
  ingestContentForBooks,
} = require("../book-sync/book-sync.service");
const { SOURCE_TYPES } = require("../book-sync/utils/constants");
const { getSyncConfig, updateSyncConfig } = require("../book-sync/sync-config.service");
const { recordAudit } = require("./audit.service");

let manualRunInFlight = false;
let manualRunPhase = null;

function isRunning() {
  return manualRunInFlight;
}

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

// Jobs older than this are zombies from crashed runs, not live work.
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
        where: { status: "RUNNING", startedAt: { gte: freshCutoff } },
        orderBy: { startedAt: "desc" },
      }),
      prisma.bookSyncJob.findMany({ take: 10, orderBy: { startedAt: "desc" } }),
      prisma.bookSyncJob.findFirst({ where: { status: { not: "RUNNING" } }, orderBy: { finishedAt: "desc" } }),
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
      source: cfg.source,
      updatedAt: cfg.updatedAt,
      description: cfg.enabled
        ? `Scheduled sync: ${cfg.cronExpression} (${cfg.timezone})`
        : "Schedule disabled — use manual triggers or enable it",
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

// Backfill-only phases (no external fetching). Batch sizes mirror runBookSync.
const BACKFILL_PHASES = ["descriptions", "rechunk", "embeddings", "content"];

async function runBackfillPhases(phases, allowedTags, onPhase) {
  const results = {};
  if (phases.includes("descriptions")) {
    if (onPhase) await onPhase("descriptions");
    results.descriptions = await backfillDescriptions({ batchSize: 50, allowedTags });
  }
  if (phases.includes("rechunk")) {
    if (onPhase) await onPhase("rechunk");
    results.rechunk = await rechunkBooksWithShortContent({ batchSize: 20, allowedTags });
  }
  if (phases.includes("embeddings")) {
    if (onPhase) await onPhase("embeddings");
    results.embeddings = await backfillEmbeddings({ batchSize: 50, allowedTags });
  }
  if (phases.includes("content")) {
    if (onPhase) await onPhase("content-ingestion");
    results.content = await ingestContentForBooks({ batchSize: 10, allowedTags });
  }
  if (onPhase) await onPhase(null);
  return results;
}

/**
 * Fire-and-forget sync trigger. Returns immediately; monitor via job rows.
 * Pass `phases` (subset of BACKFILL_PHASES) for a backfill-only run with no
 * external fetching — enrichment runs against stored books scoped to the
 * selected source tags.
 * @param {{sourceTypes?: string[], skipEnrichment?: boolean, phases?: string[]}} opts
 */
async function triggerSync({ sourceTypes, skipEnrichment = false, phases }, actor) {
  if (manualRunInFlight) {
    return { started: false, reason: "A manual sync is already running" };
  }

  const validSources = Object.values(SOURCE_TYPES);
  let selected = sourceTypes?.filter((s) => validSources.includes(s));
  if (!selected || selected.length === 0) selected = [SOURCE_TYPES.OPEN_ALEX, SOURCE_TYPES.OAPEN];

  const wanted = Array.isArray(phases)
    ? [...new Set(phases)].filter((p) => BACKFILL_PHASES.includes(p))
    : [];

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
    metadata: { sourceTypes: selected, skipEnrichment },
  });

  manualRunPhase = "sync";
  // Detached — the HTTP request returns right away.
  const done = settle("sync");
  runBookSync({ sourceTypes: selected, skipEnrichment, onPhase })
    .then(done.ok)
    .catch(done.fail)
    .finally(() => {
      manualRunInFlight = false;
      manualRunPhase = null;
    });

  return { started: true, sourceTypes: selected, skipEnrichment };
}

module.exports = { getOverview, listJobs, triggerSync, getSchedule, updateSchedule, isRunning, BACKFILL_PHASES, runBackfillPhases };
