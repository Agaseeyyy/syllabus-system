"use strict";

const { prisma } = require("../../shared/lib/db");
const { SiasClient } = require("./client");
const { CONFIG_ID } = require("./sias.constants");
const { mapLimit } = require("./concurrency");
const { syncFacultyCache } = require("./faculty-cache.service");
const {
  unwrapRows,
  isLegacySubjectLoad,
  readLegacySubjectLoad,
  parseSection,
} = require("./normalize");

const CONCURRENCY = 4;
const MAX_ATTEMPTS = 2;
const LOAD_KEYS = [
  "data",
  "subjectLoad",
  "subject_load",
  "loads",
  "rows",
  "items",
  "results",
];

function rowsOf(payload) {
  if (isLegacySubjectLoad(payload)) return readLegacySubjectLoad(payload);
  return unwrapRows(payload, LOAD_KEYS);
}

function sectionOf(row) {
  return row?.section ?? row?.sectionCode ?? row?.sectionName ?? null;
}

async function fetchWithRetry(fn, { attempts = MAX_ATTEMPTS, delayMs = 150 } = {}) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt + 1 < attempts && delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs * 2 ** attempt));
      }
    }
  }
  throw lastError;
}

/**
 * Discover which SIAS instructors teach at least one section in a program the
 * app knows about. This is the only step that queries every faculty code; its
 * result is persisted so the weekly sync never has to. Dry-run by default.
 */
async function discoverInstructorScope({
  period,
  level = process.env.SIAS_LEVEL || "college",
  apply = false,
  refreshFaculty = true,
  client,
  prismaClient = prisma,
  concurrency = CONCURRENCY,
  retryDelayMs = 150,
} = {}) {
  if (!period) throw new Error("A SIAS period is required for scope discovery.");
  const sias = client || SiasClient.fromEnv();

  if (refreshFaculty) {
    await syncFacultyCache({ client: sias, prismaClient });
  }

  const [faculties, programs] = await Promise.all([
    prismaClient.siasFaculty.findMany({
      select: { code: true, name: true, departmentCode: true },
    }),
    prismaClient.program.findMany({ select: { id: true } }),
  ]);
  if (faculties.length === 0) {
    throw new Error("The SIAS faculty cache is empty. Sync the roster first.");
  }
  const programIds = new Set(programs.map((program) => String(program.id).toUpperCase()));

  // Some SIAS codes contain spaces ("SIR IAN", "MAM DESA") and are real
  // instructors, so codes are deduped but not filtered by shape. Placeholder
  // codes that do not exist fail the request and are reported, never applied.
  const seen = new Set();
  const targets = [];
  for (const faculty of faculties) {
    const code = String(faculty.code ?? "").trim();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    targets.push({
      code,
      name: faculty.name ?? null,
      departmentCode: faculty.departmentCode ?? null,
    });
  }
  if (targets.length === 0) {
    throw new Error("No queryable SIAS faculty codes were found.");
  }

  const results = await mapLimit(targets, concurrency, async (target) => {
    try {
      const payload = await fetchWithRetry(
        () => sias.getSubjectLoad({ period, level, instructor: target.code }),
        { delayMs: retryDelayMs },
      );
      const rows = rowsOf(payload);
      const ccsRows = rows.filter((row) =>
        programIds.has(parseSection(sectionOf(row)).programCode),
      );
      return { ...target, rows: rows.length, ccsRows: ccsRows.length };
    } catch (error) {
      return {
        ...target,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  });

  const failures = results.filter((result) => result.error);
  const scoped = results.filter((result) => !result.error && result.ccsRows > 0);
  const codes = [...new Set(scoped.map((result) => result.code))].sort();
  const discoveredAt = new Date();

  // Placeholder codes that SIAS says do not exist are expected; a timeout or
  // an auth failure is not. Refuse to replace the stored scope when a real
  // request failed, so one transient error cannot silently drop an instructor.
  const blockingFailures = failures.filter(
    (result) => !/doesn't exist/i.test(String(result.error)),
  );
  if (apply && blockingFailures.length > 0) {
    throw new Error(
      `Scope discovery had ${blockingFailures.length} non-placeholder failure(s): ${blockingFailures
        .slice(0, 5)
        .map((result) => result.code)
        .join(", ")}. The stored scope was not changed.`,
    );
  }

  if (apply && codes.length === 0) {
    throw new Error(
      `Discovery found no instructors teaching an app program in ${period}; the stored scope was not changed.`,
    );
  }

  if (apply) {
    await prismaClient.siasSyncConfig.upsert({
      where: { id: CONFIG_ID },
      update: {
        scopeCodes: codes,
        scopePeriod: period,
        scopeDiscoveredAt: discoveredAt,
      },
      create: {
        id: CONFIG_ID,
        scopeCodes: codes,
        scopePeriod: period,
        scopeDiscoveredAt: discoveredAt,
      },
    });
  }

  return {
    period,
    level,
    applied: apply,
    discoveredAt,
    queried: targets.length,
    excludedCodes: faculties.length - targets.length,
    failed: failures.length,
    blockingFailed: blockingFailures.length,
    instructors: codes.length,
    rows: scoped.reduce((total, result) => total + result.ccsRows, 0),
    codes,
    failures: failures.map((result) => ({
      code: result.code,
      name: result.name,
      reason: result.error,
    })),
    skipped: results.filter((result) => !result.error && result.ccsRows === 0).length,
  };
}

module.exports = { discoverInstructorScope };
