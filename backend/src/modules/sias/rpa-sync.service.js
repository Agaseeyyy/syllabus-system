"use strict";

const { prisma } = require("../../shared/lib/db");
const { SiasClient } = require("./client");
const {
  parsePeriod,
  unwrapRows,
  isLegacySubjectLoad,
  readLegacySubjectLoad,
  assignmentKey,
  normalizeCode,
  nameKey,
  firstLastKey,
  text,
} = require("./normalize");
const { syncFacultyCache } = require("./faculty-cache.service");
const { mapLimit } = require("./sync.service");
const {
  buildSubjectCatalog,
  planCourses,
  planAssignments,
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

function sameJson(left, right) {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}

function isAssignmentUnchanged(current, next) {
  return (
    current.programId === next.programId &&
    current.yearLevel === next.yearLevel &&
    current.section === next.section &&
    current.classCode === next.classCode &&
    current.periodCode === next.periodCode &&
    sameJson(current.schedule, next.schedule)
  );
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
 * upsert term assignments without touching curriculum or requisites. Always
 * records a status row; a failed run never deletes stale assignments.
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

    const [courses, programs, settings] = await Promise.all([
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
        select: {
          id: true,
          name: true,
          curricula: {
            select: {
              id: true,
              name: true,
              _count: { select: { courses: true } },
            },
          },
        },
      }),
      prismaClient.systemSettings.findUnique({
        where: { id: "default" },
        select: { academicYear: true, semester: true },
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
      placementsSkipped: 0,
      ambiguousCurricula: 0,
      classComponentsUpdated: 0,
      classComponentConflicts: 0,
      classComponentsSkippedManual: 0,
      assignments: 0,
      assignmentsCreated: 0,
      assignmentsUpdated: 0,
      assignmentsUnchanged: 0,
      assignmentsDeleted: 0,
      unmatchedInstructors: 0,
      unmatchedSubjects: 0,
      unrecognizedRows: 0,
    };

    // A full snapshot owns the term only when every load succeeded and every
    // row was understood. Partial or empty reads never clear stale rows.
    const fullSnapshot =
      !scoped &&
      failures.length === 0 &&
      coursePlan.ambiguousCourses.length === 0;

    const report = await prismaClient.$transaction(async (tx) => {
      const createdIds = [];
      for (const course of coursePlan.coursesToCreate) {
        const created = await tx.courses.create({ data: course });
        createdIds.push(created.id);
        // Keep the local catalog in sync so assignments map to the new ids.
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
        ? { placements: [], skipped: [], ambiguousCurricula: [] }
        : planPlacements({
            subjectRows,
            courses,
            programs,
            semester: settings?.semester || term.semester,
          });
      stats.placementsSkipped = placementPlan.skipped.length;
      stats.ambiguousCurricula = placementPlan.ambiguousCurricula.length;

      if (placementPlan.placements.length > 0) {
        const existingPlacements = await tx.curriculumCourse.findMany({
          where: {
            courseId: { in: placementPlan.placements.map((placement) => placement.courseId) },
          },
          select: {
            id: true,
            curriculumId: true,
            courseId: true,
            yearLevel: true,
            semester: true,
          },
        });
        const existingPlacementByKey = new Map(
          existingPlacements.map((placement) => [
            `${placement.curriculumId}|${placement.courseId}`,
            placement,
          ]),
        );
        for (const placement of placementPlan.placements) {
          const key = `${placement.curriculumId}|${placement.courseId}`;
          const current = existingPlacementByKey.get(key);
          if (!current) {
            await tx.curriculumCourse.create({ data: placement });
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
          await tx.curriculumCourse.update({
            where: { id: current.id },
            data: {
              yearLevel: placement.yearLevel,
              semester: placement.semester,
            },
          });
          stats.placementsUpdated += 1;
        }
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

      const assignmentPlan = planAssignments({
        term,
        subjectRows,
        courses,
        users: matchableUsers,
        programs,
        syncedAt,
      });
      stats.assignments = assignmentPlan.assignments.length;
      stats.unmatchedInstructors = assignmentPlan.unmatchedInstructors.length;
      stats.unmatchedSubjects = assignmentPlan.unmatchedSubjects.length;
      stats.unrecognizedRows = assignmentPlan.unrecognizedRows;

      const canOwnTerm =
        fullSnapshot &&
        assignmentPlan.unrecognizedRows === 0 &&
        assignmentPlan.assignments.length > 0;

      const existing = await tx.teachingAssignment.findMany({
        where: {
          academicYear: term.academicYear,
          semester: term.semester,
          source: "SIAS",
        },
        select: {
          id: true,
          courseId: true,
          instructorId: true,
          programId: true,
          yearLevel: true,
          section: true,
          classCode: true,
          sectionKey: true,
          periodCode: true,
          schedule: true,
        },
      });
      const existingByKey = new Map(
        existing.map((row) => [
          assignmentKey({
            courseId: row.courseId,
            instructorId: row.instructorId,
            term,
            sectionKey: row.sectionKey,
          }),
          row,
        ]),
      );

      for (const assignment of assignmentPlan.assignments) {
        const key = assignmentKey({
          courseId: assignment.courseId,
          instructorId: assignment.instructorId,
          term,
          sectionKey: assignment.sectionKey,
        });
        const current = existingByKey.get(key);
        const data = {
          curriculumId: null,
          programId: assignment.programId,
          yearLevel: assignment.yearLevel,
          periodCode: assignment.periodCode,
          section: assignment.section,
          classCode: assignment.classCode,
          schedule: assignment.schedule,
          syncedAt,
        };
        if (!current) {
          await tx.teachingAssignment.create({
            data: {
              courseId: assignment.courseId,
              instructorId: assignment.instructorId,
              academicYear: assignment.academicYear,
              semester: assignment.semester,
              sectionKey: assignment.sectionKey,
              source: "SIAS",
              ...data,
            },
          });
          stats.assignmentsCreated += 1;
        } else if (isAssignmentUnchanged(current, data)) {
          stats.assignmentsUnchanged += 1;
        } else {
          await tx.teachingAssignment.update({ where: { id: current.id }, data });
          stats.assignmentsUpdated += 1;
        }
      }

      // Only courses with consistent LEC/LAB hours and write permission are
      // rewritten. Conflicting or manually curated courses keep their rows.
      for (const write of classComponentPlan.writes) {
        await tx.classComponent.deleteMany({ where: { courseId: write.courseId } });
        await tx.classComponent.createMany({
          data: write.components.map((component) => ({ courseId: write.courseId, ...component })),
        });
        stats.classComponentsUpdated += write.components.length;
      }

      if (canOwnTerm) {
        const keep = new Set(
          assignmentPlan.assignments.map((assignment) =>
            assignmentKey({
              courseId: assignment.courseId,
              instructorId: assignment.instructorId,
              term,
              sectionKey: assignment.sectionKey,
            }),
          ),
        );
        const stale = existing.filter(
          (row) =>
            !keep.has(
              assignmentKey({
                courseId: row.courseId,
                instructorId: row.instructorId,
                term,
                sectionKey: row.sectionKey,
              }),
            ),
        );
        if (stale.length > 0) {
          await tx.teachingAssignment.deleteMany({
            where: { id: { in: stale.map((row) => row.id) } },
          });
          stats.assignmentsDeleted = stale.length;
        }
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
            fullSnapshot: canOwnTerm,
            overwriteManualCourses: Boolean(overwriteManualCourses),
            ...stats,
            failedInstructorCodes: failures.map((failure) => failure.code),
            ambiguousCourses: coursePlan.ambiguousCourses,
            placementSkipped: placementPlan.skipped,
            ambiguousCurricula: placementPlan.ambiguousCurricula,
            classComponentConflicts: classComponentPlan.conflicts,
            unmatchedInstructors: assignmentPlan.unmatchedInstructors,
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
        fullSnapshot: canOwnTerm,
        stats,
        failedInstructors: failures,
        ambiguousCourses: coursePlan.ambiguousCourses,
        placementSkipped: placementPlan.skipped,
        ambiguousCurricula: placementPlan.ambiguousCurricula,
        classComponentConflicts: classComponentPlan.conflicts,
        unmatchedInstructors: assignmentPlan.unmatchedInstructors,
        unmatchedSubjects: assignmentPlan.unmatchedSubjects,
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
