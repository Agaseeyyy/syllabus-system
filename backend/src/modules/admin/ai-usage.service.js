"use strict";

// Admin-facing token/request rollup over the per-job AI usage ledger.
// All bucketing uses the Asia/Manila calendar so the numbers line up with the
// quota's midnight reset. Aggregation is intentionally done in JS over raw
// rows: the window is days, not years, and this keeps the shape identical to
// the quota service without a cross-module import.

const { prisma } = require("../../shared/lib/db");
const { AppError } = require("../../shared/utils/AppError");
const { ROLES } = require("../../shared/constants/roles");

const CONFIG_ID = "default";
const DEFAULT_DAILY_LIMIT = 15;
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DAYS = 7;
const MIN_DAYS = 1;
const MAX_DAYS = 30;

const formatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function manilaDayKey(date) {
  const parts = formatter.formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function midnightForDayKey(dayKey) {
  return new Date(`${dayKey}T00:00:00+08:00`);
}

function emptyMetrics() {
  return { requests: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, modelCalls: 0 };
}

function addRow(metrics, row) {
  metrics.requests += 1;
  metrics.inputTokens += Number(row.inputTokens) || 0;
  metrics.outputTokens += Number(row.outputTokens) || 0;
  metrics.totalTokens += Number(row.totalTokens) || 0;
  metrics.modelCalls += Number(row.modelCalls) || 0;
  return metrics;
}

async function getLimit() {
  const row = await prisma.aiConfig
    .findUnique({ where: { id: CONFIG_ID }, select: { dailyGenerationLimit: true } })
    .catch(() => null);
  const value = Number(row?.dailyGenerationLimit);
  return Number.isInteger(value) && value >= 1 && value <= 1000 ? value : DEFAULT_DAILY_LIMIT;
}

/**
 * @param {{days?: unknown, now?: Date}} options - look-back window, 1..30 (default 7);
 *   `now` is injectable so day bucketing can be tested against fixed boundaries.
 * @returns {Promise<object>} admin usage payload (no secrets)
 */
async function getUsage({ days, now = new Date() } = {}) {
  const windowDays = days === undefined ? DEFAULT_DAYS : Number(days);
  if (!Number.isInteger(windowDays) || windowDays < MIN_DAYS || windowDays > MAX_DAYS) {
    throw new AppError(`days must be an integer between ${MIN_DAYS} and ${MAX_DAYS}.`, 400);
  }

  const todayKey = manilaDayKey(now);
  const firstKey = manilaDayKey(new Date(now.getTime() - (windowDays - 1) * DAY_MS));
  const since = midnightForDayKey(firstKey);
  const resetAt = new Date(midnightForDayKey(todayKey).getTime() + DAY_MS).toISOString();

  const [limit, rows] = await Promise.all([
    getLimit(),
    prisma.aiGenerationUsage.findMany({
      where: { startedAt: { gte: since } },
      include: { user: { select: { name: true, email: true, role: true } } },
      orderBy: { startedAt: "asc" },
    }),
  ]);

  const today = emptyMetrics();
  const byUser = new Map();
  for (const row of rows) {
    const dayKey = manilaDayKey(new Date(row.startedAt));
    if (dayKey === todayKey) addRow(today, row);

    let entry = byUser.get(row.userId);
    if (!entry) {
      entry = {
        userId: row.userId,
        name: row.user?.name ?? "",
        email: row.user?.email ?? "",
        role: row.user?.role ?? "",
        exempt: row.user?.role === ROLES.ADMIN,
        today: emptyMetrics(),
        totals: emptyMetrics(),
        days: new Map(),
      };
      byUser.set(row.userId, entry);
    }
    addRow(entry.totals, row);
    if (dayKey === todayKey) addRow(entry.today, row);
    if (!entry.days.has(dayKey)) entry.days.set(dayKey, { dayKey, ...emptyMetrics() });
    addRow(entry.days.get(dayKey), row);
  }

  const users = [...byUser.values()]
    .map(({ days: dayMap, ...user }) => ({
      ...user,
      days: [...dayMap.values()].sort((a, b) => a.dayKey.localeCompare(b.dayKey)),
    }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)) || a.userId.localeCompare(b.userId));

  return { days: windowDays, limit, resetAt, today, users };
}

module.exports = { getUsage, manilaDayKey };
