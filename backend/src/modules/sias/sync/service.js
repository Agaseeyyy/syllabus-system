"use strict";

const { prisma } = require("../../../shared/lib/db");
const { SiasClient } = require("../client");
const { CONFIG_ID } = require("../constants");
const { recordStatus } = require("./status");
const { parsePeriod } = require("../period");
const {
  unwrapRows,
  isLegacySubjectLoad,
  readLegacySubjectLoad,
  normalizeCode,
  nameKey,
  firstLastKey,
  readNormalizedRow,
  text,
} = require("../normalize");
const { syncFacultyCache } = require("../faculty/cache");
const { mapLimit, withRetry } = require("../concurrency");
const { writeRpaSync } = require("./writer");
const { buildSubjectCatalog, planCourses } = require("./course-plan");
const { applyElectiveMappings } = require("./placement-plan");

const LOAD_CONCURRENCY = 3;
let syncInFlight = false;
const LOAD_KEYS = [
  "data",
  "subjectLoad",
  "subject_load",
  "loads",
  "classes",
  "subjects",
  "rows",
  "items",
  "results",
];

// SIAS owns the active period. Without an explicit period, read /academic-year.
// SystemSettings is never a substitute.
async function resolvePeriod(period, { client }) {
  if (period) {
    const parsed = parsePeriod(period);
    if (!parsed) {
      throw new Error(`Invalid SIAS period "${period}". Expected YY-S, for example 26-1.`);
    }
    return parsed;
  }

  let payload;
  try {
    payload = await client.request("/academic-year");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not read the active period from SIAS (/academic-year): ${reason}`, {
      cause: error,
    });
  }
  const code = text(
    payload?.periodCode ??
      payload?.data?.periodCode ??
      payload?.data?.academicYear?.periodCode ??
      payload?.academicYear?.periodCode,
  );
  const parsed = code ? parsePeriod(code) : null;
  if (!parsed) {
    throw new Error(
      `SIAS did not return a valid period code from /academic-year (got ${code ? `"${code}"` : "none"}). Pass period explicitly.`,
    );
  }
  return parsed;
}

// Refresh faculty, sync courses from instructor loads, and add roster links.
// Requisites and existing links are never removed.
async function runRpaSync(options = {}) {
  const scoped = Boolean(options?.instructorCode);
  if (scoped) {
    return runRpaSyncUnlocked(options);
  }
  if (syncInFlight) {
    const err = new Error("A SIAS sync is already running.");
    err.status = 409;
    throw err;
  }
  syncInFlight = true;
  try {
    return await runRpaSyncUnlocked(options);
  } finally {
    syncInFlight = false;
  }
}

async function runRpaSyncUnlocked({
  period = null,
  department = process.env.SIAS_DEPARTMENT || "CCS",
  level = process.env.SIAS_LEVEL || "college",
  overwriteManualCourses = false,
  actorId = null,
  client,
  prismaClient = prisma,
  retryDelayMs = 250,
  instructorCode = null,
  instructorUserId = null,
  writeStatus = true,
  refreshFaculty = true,
} = {}) {
  const sias = client || SiasClient.fromEnv();
  const term = await resolvePeriod(period, { client: sias });
  const wantedDepartment = String(department || "CCS").trim().toUpperCase();
  const scoped = Boolean(instructorCode);

  try {
    const config = await prismaClient.siasSyncConfig.findUnique({
      where: { id: CONFIG_ID },
      select: { scopeCodes: true, scopePeriod: true },
    });
    const scopeCodes = Array.isArray(config?.scopeCodes)
      ? config.scopeCodes.map((code) => String(code).trim()).filter(Boolean)
      : [];
    // A discovered scope owns the weekly query for its period. A stale scope
    // falls back to the old department filter, so a term change never silently
    // narrows the run without a warning.
    const scopeFresh =
      !scoped && scopeCodes.length > 0 && config?.scopePeriod === term.periodCode;

    const facultyResult = refreshFaculty
      ? await syncFacultyCache({ client: sias, prismaClient })
      : {
          fetched: 0,
          cached: await prismaClient.siasFaculty.count(),
          lastSyncedAt: null,
        };
    const [faculties, users] = await Promise.all([
      prismaClient.siasFaculty.findMany(),
      prismaClient.user.findMany({
        select: { id: true, name: true, siasInstructorCode: true },
      }),
    ]);
    // Match CCS faculty plus empty-department faculty to app users by saved code
    // or unique name. A scoped run matches only its own user.
    const matchableUsers =
      scoped && instructorUserId
        ? users.filter((user) => user.id === instructorUserId)
        : users;
    const userCodes = new Set(
      matchableUsers.map((user) => normalizeCode(user.siasInstructorCode)).filter(Boolean),
    );
    const usersByName = new Map();
    const usersByFirstLast = new Map();
    for (const user of matchableUsers) {
      const key = nameKey(user.name);
      if (key) {
        const bucket = usersByName.get(key) ?? [];
        bucket.push(user);
        usersByName.set(key, bucket);
      }
      const loose = firstLastKey(user.name);
      if (loose) {
        const bucket = usersByFirstLast.get(loose) ?? [];
        bucket.push(user);
        usersByFirstLast.set(loose, bucket);
      }
    }
    const departmentCodes = faculties
      .filter(
        (faculty) =>
          String(faculty.departmentCode ?? "").toUpperCase() === wantedDepartment,
      )
      .map((faculty) => faculty.code);
    const linkedCodes = faculties
      .filter(
        (faculty) =>
          userCodes.has(normalizeCode(faculty.code)) ||
          usersByName.get(nameKey(faculty.name))?.length === 1 ||
          usersByFirstLast.get(firstLastKey(faculty.name))?.length === 1,
      )
      .map((faculty) => faculty.code);
    const codes = scoped
      ? [String(instructorCode).trim()]
      : [
          ...new Set(
            (scopeFresh
              ? [...scopeCodes, ...linkedCodes]
              : [...departmentCodes, ...linkedCodes]
            )
              .map((code) => String(code).trim())
              .filter(Boolean),
          ),
        ];
    if (codes.length === 0 || (scoped && !codes[0])) {
      const staleHint =
        !scoped && scopeCodes.length > 0 && !scopeFresh
          ? ` The stored instructor scope is for ${config?.scopePeriod ?? "an unknown period"}; run scope discovery for ${term.periodCode}.`
          : "";
      throw new Error(
        scoped
          ? "Instructor code is required for a scoped sync."
          : `No SIAS faculty found in department ${department}. Check SIAS_DEPARTMENT and the faculty cache.${staleHint}`,
      );
    }

    const results = await mapLimit(codes, LOAD_CONCURRENCY, async (code) => {
      try {
        const payload = await withRetry(
          // The instructor scopes the load. A department filter can hide
          // empty-department or cross-department rows, so it is used only to
          // choose which faculty codes to query.
          () => sias.getSubjectLoad({ period: term.periodCode, level, instructor: code }),
          { delayMs: retryDelayMs },
        );
        return { code, payload };
      } catch (error) {
        return {
          code,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    });
    const failures = results.filter((result) => result.error);
    const facultyByCode = new Map(
      faculties.map((faculty) => [normalizeCode(faculty.code), faculty]),
    );
    const subjectRows = results
      .filter((result) => result.payload)
      .flatMap(({ code, payload }) => {
        const instructorName = facultyByCode.get(normalizeCode(code))?.name ?? null;
        // Raw captures stay readable. The RPA path asks for normalized loads,
        // which carry LEC/LAB contact hours.
        if (isLegacySubjectLoad(payload)) {
          return readLegacySubjectLoad(payload).map((row) => ({
            ...row,
            instructorCode: row.instructor ?? code,
            instructorName: row.instructorName ?? instructorName,
          }));
        }
        return unwrapRows(payload, LOAD_KEYS)
          .map((row) => readNormalizedRow(row, { instructorCode: code, instructorName }))
          .filter(Boolean);
      });
    const catalog = buildSubjectCatalog(subjectRows);

    const [courses, programs, settings, electiveMappings] = await Promise.all([
      prismaClient.courses.findMany({
        select: {
          id: true,
          courseCode: true,
          title: true,
          units: true,
          siasCourseCode: true,
          manualOverride: true,
          siasSyncedAt: true,
        },
      }),
      prismaClient.program.findMany({
        select: { id: true, name: true },
      }),
      prismaClient.systemSettings.findUnique({
        where: { id: "default" },
        select: { academicYear: true, semester: true },
      }),
      prismaClient.electiveMapping.findMany({
        where: { periodCode: term.periodCode },
        select: { programId: true, siasCode: true, courseId: true },
      }),
    ]);

    // The assignment term comes from the SIAS period. The app's active term
    // must agree, otherwise assignments would be stored under a different
    // semester than the loads they came from.
    if (settings?.academicYear && settings?.semester) {
      if (
        settings.academicYear !== term.academicYear ||
        settings.semester !== term.semester
      ) {
        throw new Error(
          `SystemSettings term "${settings.academicYear} ${settings.semester}" does not match SIAS period "${term.periodCode}" (${term.academicYear} ${term.semester}). Update Settings or the SIAS period before syncing.`,
        );
      }
    }

    const syncedAt = new Date();
    // The slot still feeds the catalog and class components.
    // Only placement and roster planning see the chair's mapped course.
    const electivePlan = applyElectiveMappings({
      subjectRows,
      mappings: electiveMappings,
      courses,
      programs,
    });
    const placementRows = electivePlan.rows;
    const coursePlan = planCourses({
      catalog,
      courses,
      overwriteManualCourses: Boolean(overwriteManualCourses),
      syncedAt,
    });

    const stats = {
      term: term.periodCode,
      facultyCached: facultyResult.cached,
      instructorsQueried: codes.length,
      failedInstructors: failures.length,
      subjectRows: subjectRows.length,
      catalogSubjects: catalog.length,
      coursesCreated: 0,
      coursesUpdated: 0,
      duplicateCourses: 0,
      coursesSkippedManual: coursePlan.coursesSkippedManual,
      coursesUnchanged: coursePlan.coursesUnchanged,
      ambiguousCourses: coursePlan.ambiguousCourses.length,
      placementsCreated: 0,
      placementsUpdated: 0,
      placementsUnchanged: 0,
      placementsRemoved: 0,
      placementsSkipped: 0,
      electiveMappingsApplied: electivePlan.applied,
      classComponentsUpdated: 0,
      classComponentConflicts: 0,
      classComponentsSkippedManual: 0,
      rosterLinks: 0,
      rosterLinksAdded: 0,
      rosterLinksUnchanged: 0,
      rostersUpdated: 0,
      rostersUnchanged: 0,
      snapshotsCaptured: 0,
      unmatchedInstructors: 0,
      unmatchedSubjects: 0,
      unrecognizedRows: 0,
    };

    // Descriptive only: a complete department run. Roster links are add-only,
    // so no run can clear another run's (or a manual edit's) assignments.
    const fullSnapshot =
      !scoped &&
      failures.length === 0 &&
      coursePlan.ambiguousCourses.length === 0;

    const { placementPlan, classComponentPlan, rosterPlan, duplicateCourses = [] } =
      await prismaClient.$transaction((tx) =>
        writeRpaSync(tx, {
          scoped,
          coursePlan,
          courses,
          placementRows,
          programs,
          settings,
          term,
          electivePlan,
          subjectRows,
          overwriteManualCourses,
          fullSnapshot,
          stats,
          matchableUsers,
          syncedAt,
          failures,
          actorId,
          codes,
        }),
      );
    stats.duplicateCourses = duplicateCourses.length;

    const report = {
      mode: "apply",
      scope: scoped ? "instructor" : "department",
      scopeSource: scoped ? "instructor" : scopeFresh ? "discovered" : "department",
      scopePeriod: scopeFresh ? config.scopePeriod : null,
      scopeCodes: scopeFresh ? scopeCodes.length : null,
      instructorCode: scoped ? codes[0] : null,
      term,
      department,
      level,
      fullSnapshot,
      stats,
      failedInstructors: failures,
      ambiguousCourses: coursePlan.ambiguousCourses,
      duplicateCourses,
      placementSkipped: placementPlan.skipped,
      classComponentConflicts: classComponentPlan.conflicts,
      unmatchedInstructors: rosterPlan.unmatchedInstructors,
      unmatchedSubjects: rosterPlan.unmatchedSubjects,
      faculty: facultyResult,
    };

    if (writeStatus) {
      await recordStatus(prismaClient, "SUCCESS", stats);
    }
    return report;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (writeStatus) {
      try {
        await recordStatus(prismaClient, "FAILED", { error: message });
      } catch {
        // The original failure is the useful one. Do not hide it with a status write.
      }
    }
    throw error;
  }
}

module.exports = {
  runRpaSync,
  resolvePeriod,
  withRetry,
};
