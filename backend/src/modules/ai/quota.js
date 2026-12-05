"use strict";

// Daily AI generation quota + token ledger.
//
// The counter is reserved with one atomic PostgreSQL upsert at admission, and
// the per-user in-process lock below serializes the "is a job active?" check
// with that reservation. Usage rows are created before the job starts and
// finalized in its finally block so a crashed run is never counted as success.

const { randomUUID } = require("node:crypto");
const { prisma } = require("../../shared/lib/db");
const { ROLES } = require("../../shared/constants/roles");

const DEFAULT_DAILY_LIMIT = 15;
const MIN_DAILY_LIMIT = 1;
const MAX_DAILY_LIMIT = 1000;
const MANILA_TIME_ZONE = "Asia/Manila";
const ACTIVE_JOB_TTL_MS = 30 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const dayFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: MANILA_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** YYYY-MM-DD for the Asia/Manila calendar day containing `date`. */
function manilaDayKey(date = new Date()) {
  const parts = dayFormatter.formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Date for the next 00:00 Asia/Manila (PH has no DST). */
function nextManilaMidnight(date = new Date()) {
  const base = new Date(`${manilaDayKey(date)}T00:00:00+08:00`).getTime();
  return new Date(base + DAY_MS);
}

function clampLimit(value) {
  const integer = Number(value);
  if (!Number.isInteger(integer) || integer < MIN_DAILY_LIMIT || integer > MAX_DAILY_LIMIT) {
    return DEFAULT_DAILY_LIMIT;
  }
  return integer;
}

/** Effective daily limit from AiConfig, with a defensive default. */
async function getDailyLimit() {
  const row = await prisma.aiConfig
    .findUnique({ where: { id: "default" }, select: { dailyGenerationLimit: true } })
    .catch(() => null);
  return clampLimit(row?.dailyGenerationLimit ?? DEFAULT_DAILY_LIMIT);
}

/** A still-live RUNNING usage row means this user already has a job in flight. */
async function findActiveUsage(userId) {
  try {
    return await prisma.aiGenerationUsage.findFirst({
      where: {
        userId,
        status: "RUNNING",
        startedAt: { gte: new Date(Date.now() - ACTIVE_JOB_TTL_MS) },
      },
      orderBy: { startedAt: "desc" },
    });
  } catch (error) {
    // The active check is advisory: a transient read failure must not strand a
    // user whose submission would otherwise be valid. Log and fall through.
    console.warn("[ai/quota] active-usage lookup failed", error?.message);
    return null;
  }
}

// userId -> tail promise. Only one admission per user crosses the active check
// and counter reservation at a time; different users never block each other.
const userLocks = new Map();

async function withUserLock(userId, fn) {
  const previous = userLocks.get(userId) ?? Promise.resolve();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const tail = previous.catch(() => {}).then(() => gate);
  userLocks.set(userId, tail);
  await previous.catch(() => {});
  try {
    return await fn();
  } finally {
    release();
    if (userLocks.get(userId) === tail) userLocks.delete(userId);
  }
}

/**
 * Reserve one generation slot for a user.
 * ADMINs skip the counter but still fail if another job is active.
 * @returns {Promise<{allowed: boolean, reason?: string, limit: number, used: number|null,
 *   resetAt: string, dayKey: string, reserved: boolean}>}
 */
async function admitGeneration({ userId, role } = {}) {
  return withUserLock(String(userId), async () => {
    const now = new Date();
    const dayKey = manilaDayKey(now);
    const resetAt = nextManilaMidnight(now).toISOString();
    const limit = await getDailyLimit();

    const active = await findActiveUsage(userId);
    if (active) return { allowed: false, reason: "active", limit, used: null, resetAt, dayKey, reserved: false };

    if (role === ROLES.ADMIN) {
      return { allowed: true, limit, used: null, resetAt, dayKey, reserved: false };
    }

    const rows = await prisma.$queryRaw`
      INSERT INTO "ai_generation_quota" ("id", "userId", "dayKey", "count", "updatedAt")
      VALUES (${randomUUID()}, ${userId}, ${dayKey}, 1, NOW())
      ON CONFLICT ("userId", "dayKey") DO UPDATE
        SET "count" = "ai_generation_quota"."count" + 1, "updatedAt" = NOW()
      WHERE "ai_generation_quota"."count" < ${limit}
      RETURNING "count"
    `;
    const reservedCount = rows?.[0]?.count;
    if (reservedCount != null) {
      return { allowed: true, limit, used: Number(reservedCount), resetAt, dayKey, reserved: true };
    }

    // No row returned: an existing counter is already at the limit. Report the
    // real count in the 429 payload rather than the configured ceiling.
    const current = await prisma.aiGenerationQuota
      .findUnique({ where: { userId_dayKey: { userId, dayKey } }, select: { count: true } })
      .catch(() => null);
    return {
      allowed: false,
      reason: "limit",
      limit,
      used: current?.count ?? limit,
      resetAt,
      dayKey,
      reserved: false,
    };
  });
}

/** Undo a reservation when the job cannot be started. Never throws. */
async function releaseQuota(userId, dayKey) {
  try {
    await prisma.$executeRaw`
      UPDATE "ai_generation_quota"
      SET "count" = "count" - 1, "updatedAt" = NOW()
      WHERE "userId" = ${userId} AND "dayKey" = ${dayKey} AND "count" > 0
    `;
  } catch (error) {
    console.warn("[ai/quota] could not release reserved slot", error?.message);
  }
}

/** Open the RUNNING usage row for a newly admitted job. */
async function startUsage({ userId, syllabusId = null, requestId = null, jobId = null } = {}) {
  return prisma.aiGenerationUsage.create({
    data: {
      userId,
      syllabusId: syllabusId ?? null,
      requestId: requestId ?? null,
      jobId: jobId ?? null,
      feature: "syllabus_generation",
      status: "RUNNING",
    },
    select: { id: true },
  });
}

/** Finalize a usage row. Never throws into the generation job path. */
async function finishUsage(id, { status, inputTokens = 0, outputTokens = 0, totalTokens = 0, modelCalls = 0 } = {}) {
  if (!id) return;
  try {
    await prisma.aiGenerationUsage.update({
      where: { id },
      data: {
        status: status === "COMPLETED" ? "COMPLETED" : "FAILED",
        inputTokens: Math.max(0, Number(inputTokens) || 0),
        outputTokens: Math.max(0, Number(outputTokens) || 0),
        totalTokens: Math.max(0, Number(totalTokens) || 0),
        modelCalls: Math.max(0, Number(modelCalls) || 0),
        finishedAt: new Date(),
      },
    });
  } catch (error) {
    console.warn("[ai/quota] could not finalize usage row", id, error?.message);
  }
}

/**
 * Pure HTTP mapping for a denied admission. Kept separate so the 429 contract
 * can be unit-tested without a database or an Express app.
 * @returns {{status: number, body: object}|null} null when admitted
 */
function admissionError(admission) {
  if (!admission || admission.allowed) return null;
  if (admission.reason === "active") {
    return {
      status: 429,
      body: {
        success: false,
        message: "A generation is already running for your account. Wait for it to finish.",
        data: { code: "AI_GENERATION_ACTIVE" },
      },
    };
  }
  return {
    status: 429,
    body: {
      success: false,
      message: `Daily AI generation limit reached (${admission.limit} per day). Resets at ${admission.resetAt}.`,
      data: {
        code: "AI_DAILY_LIMIT_REACHED",
        limit: admission.limit,
        used: admission.used,
        resetAt: admission.resetAt,
      },
    },
  };
}

module.exports = {
  DEFAULT_DAILY_LIMIT,
  MANILA_TIME_ZONE,
  ACTIVE_JOB_TTL_MS,
  manilaDayKey,
  nextManilaMidnight,
  getDailyLimit,
  findActiveUsage,
  admitGeneration,
  releaseQuota,
  startUsage,
  finishUsage,
  admissionError,
};
