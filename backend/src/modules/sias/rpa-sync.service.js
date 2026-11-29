"use strict";

const { prisma } = require("../../shared/lib/db");
const { SiasClient } = require("./client");
const {
  parsePeriod,
  unwrapRows,
  isLegacySubjectLoad,
  readLegacySubjectLoad,
  normalizeCode,
  nameKey,
  firstLastKey,
  text,
} = require("./normalize");
const { syncFacultyCache } = require("./faculty-cache.service");
const { mapLimit } = require("./concurrency");
const { captureCourseLoadSnapshots } = require("./course-load-snapshot.service");
const {
  buildSubjectCatalog,
  planCourses,
  applyElectiveMappings,
  planRosterLinks,
  planClassComponents,
  planPlacements,
} = require("./rpa-sync.planner");

const CONFIG_ID = "default";
const LOAD_CONCURRENCY = 3;
const MAX_ATTEMPTS = 3;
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

/**
 * SIAS owns the active period: with no explicit period, ask /academic-year and
 * use its periodCode ("26-1"). The app's SystemSettings term is never a
 * substitute, because it can be set to a different academic year.
 */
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

async function withRetry(fn, { attempts = MAX_ATTEMPTS, delayMs = 250 } = {}) {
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

function asNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/**
 * Normalized loads do not carry instructor identity and name their fields
 * differently from the legacy raw reader. Stamp the queried code and the
 * roster name, then use one stable row shape for catalog, assignments and
 * class components.
 */
function readNormalizedRow(row, { instructorCode, instructorName }) {
  if (!row || typeof row !== "object") return null;
  const subject = text(row.subjectCode ?? row.subject ?? row.courseCode);
  if (!subject) return null;
  const schedules = Array.isArray(row.classSchedules) ? row.classSchedules : [];
  const readable = schedules
    .map((entry) => {
      const time = [entry?.start, entry?.end].filter(Boolean).join("-");
      return [entry?.day, time].filter(Boolean).join(" ");
    })
    .filter(Boolean)
    .join("; ");
  return {
    subject,
    subjectTitle: text(row.subjectName ?? row.subjectTitle ?? row.descriptiveTitle),
    section: text(row.sectionCode ?? row.section ?? row.sectionName),
    classCode: text(row.classCode ?? row.class ?? row.classId),
    // Course units are subject units, never load units. CCIT 106 is 3 subject
    // units with a 5.0 load, so falling back to loadUnits would corrupt it.
    units: asNumber(row.subjectUnits ?? row.units),
    schedule: readable || row.schedule || null,
    room: text(row.room) || schedules.map((entry) => text(entry?.room)).filter(Boolean).join(", ") || null,
    component:
      text(row.component) ||
      [...new Set(schedules.map((entry) => text(entry?.type)).filter(Boolean))].join(", ") ||
      null,
    classSchedules: schedules,
    lectureHours: asNumber(row.lectureHours),
    laboratoryHours: asNumber(row.laboratoryHours),
    lectureUnits: asNumber(row.lectureUnits),
    laboratoryUnits: asNumber(row.laboratoryUnits),
    loadUnits: asNumber(row.loadUnits),
    classDuration: row.classDuration ?? null,
    classSize: asNumber(row.classSize),
    instructorCode,
    instructorName,
  };
}

async function recordStatus(prismaClient, lastStatus, lastStats) {
  await prismaClient.siasSyncConfig.upsert({
    where: { id: CONFIG_ID },
    update: { lastRunAt: new Date(), lastStatus, lastStats },
    create: { id: CONFIG_ID, lastRunAt: new Date(), lastStatus, lastStats },
  });
}

/** Read-only status for the Courses-page sync card. */
async function getRpaSyncStatus({ prismaClient = prisma } = {}) {
  const [config, facultyCount, managedCourses, manualCourses] = await Promise.all([
    prismaClient.siasSyncConfig.findUnique({ where: { id: CONFIG_ID } }),
    prismaClient.siasFaculty.count(),
    prismaClient.courses.count({ where: { manualOverride: false } }),
    prismaClient.courses.count({ where: { manualOverride: true } }),
  ]);

  return {
    config: {
      enabled: config?.enabled ?? false,
      cronExpression: config?.cronExpression ?? "0 2 * * 0",
      timezone: config?.timezone ?? "Asia/Manila",
      department: config?.department ?? "CCS",
      level: config?.level ?? "college",
      lastFacultySyncAt: config?.lastFacultySyncAt ?? null,
      scopeCodes: config?.scopeCodes?.length ?? 0,
      scopePeriod: config?.scopePeriod ?? null,
      scopeDiscoveredAt: config?.scopeDiscoveredAt ?? null,
    },
    lastRunAt: config?.lastRunAt ?? null,
    lastStatus: config?.lastStatus ?? null,
    lastStats: config?.lastStats ?? null,
    facultyCount,
    managedCourses,
    manualCourses,
  };
}

/**
 * Refresh the faculty cache, sync all CCS courses from instructor loads, and
 * add SIAS instructors to their course rosters. Requisites and existing roster
 * links are never removed. Always records a status row for a full run.
 */
async function runRpaSync({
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
    // All CCS faculty plus department-missing faculty that a signed-in user
    // can be matched to, either by saved SIAS code or by a unique name. The
    // roster cache stores no link; this is evaluated fresh every run.
    // A scoped run is requested by one user: matching only against that user
    // keeps a same-named account from making the instructor ambiguous.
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
        // Raw captures stay readable; the RPA path itself asks for normalized
        // loads, which carry LEC/LAB contact hours.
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
    // The slot still feeds the catalog and class components; only placement and
    // roster planning see the chair's mapped course.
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

    const report = await prismaClient.$transaction(async (tx) => {
      const createdIds = [];
      for (const course of coursePlan.coursesToCreate) {
        const created = await tx.courses.create({ data: course });
        createdIds.push(created.id);
        // Keep the local catalog in sync so roster rows map to the new ids.
        courses.push({ ...course, id: created.id });
      }
      stats.coursesCreated = createdIds.length;

      for (const update of coursePlan.courseUpdates) {
        const { id, ...data } = update;
        await tx.courses.update({ where: { id }, data });
        const current = courses.find((course) => course.id === id);
        if (current) Object.assign(current, data);
      }
      stats.coursesUpdated = coursePlan.courseUpdates.length;

      const placementPlan = scoped
        ? { placements: [], skipped: [] }
        : planPlacements({
            subjectRows: placementRows,
            courses,
            programs,
            semester: settings?.semester || term.semester,
          });
      stats.placementsSkipped = placementPlan.skipped.length;

      if (placementPlan.placements.length > 0) {
        const coveredProgramIds = [
          ...new Set(
            placementPlan.placements.map((placement) => placement.programId),
          ),
        ];
        const existingPlacements = await tx.programCourse.findMany({
          where: { programId: { in: coveredProgramIds } },
          select: {
            id: true,
            programId: true,
            courseId: true,
            yearLevel: true,
            semester: true,
          },
        });
        const existingPlacementByKey = new Map(
          existingPlacements.map((placement) => [
            `${placement.programId}|${placement.courseId}`,
            placement,
          ]),
        );
        for (const placement of placementPlan.placements) {
          const key = `${placement.programId}|${placement.courseId}`;
          const current = existingPlacementByKey.get(key);
          if (!current) {
            await tx.programCourse.create({ data: placement });
            stats.placementsCreated += 1;
            continue;
          }
          const currentYears = [...current.yearLevel].sort((a, b) => a - b);
          const sameYears =
            currentYears.length === placement.yearLevel.length &&
            currentYears.every((year, index) => year === placement.yearLevel[index]);
          if (sameYears && current.semester === placement.semester) {
            stats.placementsUnchanged += 1;
            continue;
          }
          await tx.programCourse.update({
            where: { id: current.id },
            data: {
              yearLevel: placement.yearLevel,
              semester: placement.semester,
            },
          });
          stats.placementsUpdated += 1;
        }

        // A complete run replaces the plan for every program it covers, so
        // courses that are no longer offered do not linger. A partial run
        // (failed fetch or ambiguous code) keeps stale rows: deleting them
        // would remove courses the run could not see. The exception is a
        // mapped elective slot: the chair's mapping is explicit input, so the
        // generic course is stale even when another fetch failed.
        const plannedKeys = new Set(
          placementPlan.placements.map(
            (placement) => `${placement.programId}|${placement.courseId}`,
          ),
        );
        const replacedKeys = new Set(
          electivePlan.replacedPlacements.map(
            (placement) => `${placement.programId}|${placement.courseId}`,
          ),
        );
        const staleIds = existingPlacements
          .filter((placement) => {
            const key = `${placement.programId}|${placement.courseId}`;
            if (plannedKeys.has(key)) return false;
            return fullSnapshot || replacedKeys.has(key);
          })
          .map((placement) => placement.id);
        if (staleIds.length > 0) {
          await tx.programCourse.deleteMany({ where: { id: { in: staleIds } } });
          stats.placementsRemoved = staleIds.length;
        }
      }

      // Membership outlives the placement. A deleted stale placement still
      // leaves the course in the program catalog.
      if (placementPlan.placements.length > 0) {
        await tx.programCourseCatalog.createMany({
          data: placementPlan.placements.map(({ programId, courseId }) => ({
            programId,
            courseId,
          })),
          skipDuplicates: true,
        });
      }

      const classComponentPlan = scoped
        ? { writes: [], conflicts: [], skippedManual: 0 }
        : planClassComponents({
            subjectRows,
            courses,
            overwriteManualCourses: Boolean(overwriteManualCourses),
          });
      stats.classComponentConflicts = classComponentPlan.conflicts.length;
      stats.classComponentsSkippedManual = classComponentPlan.skippedManual;

      // Only courses with consistent LEC/LAB hours and write permission are
      // rewritten. Conflicting or manually curated courses keep their rows.
      for (const write of classComponentPlan.writes) {
        await tx.classComponent.deleteMany({ where: { courseId: write.courseId } });
        await tx.classComponent.createMany({
          data: write.components.map((component) => ({ courseId: write.courseId, ...component })),
        });
        stats.classComponentsUpdated += write.components.length;
      }

      // SIAS adds instructors to the standing course roster. A full run uses
      // the placements it just seated; a scoped run uses existing placements
      // only and skips courses that have not been placed yet.
      const allPlacements = await tx.programCourse.findMany({
        where: { courseId: { in: courses.map((course) => course.id) } },
        select: {
          id: true,
          courseId: true,
          programId: true,
          instructors: { select: { id: true } },
        },
      });
      const plannedPlacementKeys = new Set(
        placementPlan.placements.map(
          (placement) => `${placement.programId}|${placement.courseId}`,
        ),
      );
      const rosterPlacements = scoped
        ? allPlacements
        : allPlacements.filter((placement) =>
            plannedPlacementKeys.has(`${placement.programId}|${placement.courseId}`),
          );
      const rosterPlan = planRosterLinks({
        subjectRows: placementRows,
        courses,
        users: matchableUsers,
        programs,
        placements: rosterPlacements,
      });
      stats.rosterLinks = rosterPlan.links.length;
      stats.unmatchedInstructors = rosterPlan.unmatchedInstructors.length;
      stats.unmatchedSubjects = rosterPlan.unmatchedSubjects.length;
      stats.unrecognizedRows = rosterPlan.unrecognizedRows;

      const rosterById = new Map(
        rosterPlacements.map((placement) => [placement.id, placement]),
      );
      const rosterByPlacement = new Map();
      for (const link of rosterPlan.links) {
        const entry = rosterByPlacement.get(link.placementId) ?? {
          existing: new Set(
            (rosterById.get(link.placementId)?.instructors ?? []).map(
              (instructor) => instructor.id,
            ),
          ),
          wanted: new Set(),
        };
        entry.wanted.add(link.userId);
        rosterByPlacement.set(link.placementId, entry);
      }
      for (const [placementId, entry] of rosterByPlacement) {
        const additions = [...entry.wanted].filter((userId) => !entry.existing.has(userId));
        stats.rosterLinksUnchanged += entry.wanted.size - additions.length;
        if (additions.length === 0) {
          stats.rostersUnchanged += 1;
          continue;
        }
        await tx.programCourse.update({
          where: { id: placementId },
          data: { instructors: { connect: additions.map((id) => ({ id })) } },
        });
        stats.rosterLinksAdded += additions.length;
        stats.rostersUpdated += 1;
      }

      // Capture after the roster writes so history sees the final instructor
      // list, not the pre-sync one. SIAS names are included even when the
      // instructor has no app account; the live roster still links users only.
      if (!scoped && placementPlan.placements.length > 0) {
        stats.snapshotsCaptured = await captureCourseLoadSnapshots(tx, {
          term,
          placements: placementPlan.placements,
          fullSnapshot,
          replacedPlacements: electivePlan.replacedPlacements,
          siasInstructorsByPlacement: new Map(
            rosterPlan.instructorsByPlacement.map(
              ({ placementId, instructors }) => [placementId, instructors],
            ),
          ),
          capturedAt: syncedAt,
        });
      }

      await tx.auditLog.create({
        data: {
          action: "SIAS_RPA_SYNC",
          entityType: "sias_sync",
          entityId: term.periodCode,
          ...(actorId ? { actorId } : {}),
          metadata: {
            mode: "apply",
            scope: scoped ? "instructor" : "department",
            instructorCode: scoped ? codes[0] : null,
            fullSnapshot,
            overwriteManualCourses: Boolean(overwriteManualCourses),
            ...stats,
            failedInstructorCodes: failures.map((failure) => failure.code),
            ambiguousCourses: coursePlan.ambiguousCourses,
            placementSkipped: placementPlan.skipped,
            classComponentConflicts: classComponentPlan.conflicts,
            unmatchedInstructors: rosterPlan.unmatchedInstructors,
          },
        },
      });

      return {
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
        placementSkipped: placementPlan.skipped,
        classComponentConflicts: classComponentPlan.conflicts,
        unmatchedInstructors: rosterPlan.unmatchedInstructors,
        unmatchedSubjects: rosterPlan.unmatchedSubjects,
        faculty: facultyResult,
      };
    });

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
        // The original failure is the useful one; a status write must not hide it.
      }
    }
    throw error;
  }
}

module.exports = {
  runRpaSync,
  getRpaSyncStatus,
  resolvePeriod,
  withRetry,
  recordStatus,
};
