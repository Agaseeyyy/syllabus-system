"use strict";

const { prisma } = require("../../shared/lib/db");
const { SiasClient } = require("./client");
const { parsePeriod, readLegacySubjectLoad, assignmentKey } = require("./normalize");
const { normalizeSemester } = require("../../shared/utils/academic-term");
const { syncFacultyCache } = require("./faculty-cache.service");
const { mapLimit } = require("./sync.service");
const {
  buildSubjectCatalog,
  planCourses,
  planAssignments,
} = require("./rpa-sync.planner");

const CONFIG_ID = "default";
const LOAD_CONCURRENCY = 3;
const MAX_ATTEMPTS = 3;

/**
 * The active app term maps to a SIAS period ("2026-2027" + "1st Semester" ->
 * "26-1"). Manual runs may pass an explicit period; scheduled runs read
 * SystemSettings and fail loudly if the term cannot be mapped.
 */
async function resolvePeriod(period, prismaClient) {
  if (period) {
    const parsed = parsePeriod(period);
    if (!parsed) {
      throw new Error(`Invalid SIAS period "${period}". Expected YY-S, for example 26-1.`);
    }
    return parsed;
  }

  const settings = await prismaClient.systemSettings.findUnique({
    where: { id: CONFIG_ID },
  });
  const year = /^(\d{4})-\d{4}$/.exec(settings?.academicYear ?? "");
  const semesterCode = {
    "1st Semester": 1,
    "2nd Semester": 2,
    Summer: 3,
  }[normalizeSemester(settings?.semester)];
  if (!year || !semesterCode) {
    throw new Error(
      "The active term in System Settings cannot be mapped to a SIAS period. Set a YYYY-YYYY academic year and a recognized semester, or pass a period explicitly.",
    );
  }
  const parsed = parsePeriod(`${String(Number(year[1]) % 100).padStart(2, "0")}-${semesterCode}`);
  if (!parsed) throw new Error("Could not resolve the active SIAS period.");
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
} = {}) {
  const term = await resolvePeriod(period, prismaClient);
  const sias = client || SiasClient.fromEnv();
  const wantedDepartment = String(department || "CCS").trim().toUpperCase();

  try {
    const facultyResult = await syncFacultyCache({ client: sias, prismaClient });
    const faculties = await prismaClient.siasFaculty.findMany();
    // All CCS faculty plus department-missing faculty already linked to an
    // account (the service account is one of those).
    const codes = [
      ...new Set(
        [
          ...faculties
            .filter((faculty) => String(faculty.departmentCode ?? "").toUpperCase() === wantedDepartment)
            .map((faculty) => faculty.code),
          ...faculties
            .filter((faculty) => !faculty.departmentCode && faculty.userId)
            .map((faculty) => faculty.code),
        ]
          .map((code) => String(code).trim())
          .filter(Boolean),
      ),
    ];
    if (codes.length === 0) {
      throw new Error(
        `No SIAS faculty found in department ${department}. Check SIAS_DEPARTMENT and the faculty cache.`,
      );
    }

    const results = await mapLimit(codes, LOAD_CONCURRENCY, async (code) => {
      try {
        const payload = await withRetry(
          () => sias.getSubjectLoadRaw({ period: term.periodCode, level, department, instructor: code }),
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
    const payloads = results.filter((result) => result.payload).map((result) => result.payload);
    const subjectRows = payloads.flatMap((payload) => readLegacySubjectLoad(payload));
    const catalog = buildSubjectCatalog(payloads);

    const [users, courses, programs] = await Promise.all([
      prismaClient.user.findMany({
        select: { id: true, name: true, siasInstructorCode: true },
      }),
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
      prismaClient.program.findMany({ select: { id: true, name: true } }),
    ]);

    const syncedAt = new Date();
    const coursePlan = planCourses({
      catalog,
      courses,
      overwriteManualCourses: Boolean(overwriteManualCourses),
      syncedAt,
    });

    const stats = {
      facultyCached: facultyResult.cached,
      facultyLinked: facultyResult.linkedUsers,
      instructorsQueried: codes.length,
      failedInstructors: failures.length,
      subjectRows: subjectRows.length,
      catalogSubjects: catalog.length,
      coursesCreated: 0,
      coursesUpdated: 0,
      coursesSkippedManual: coursePlan.coursesSkippedManual,
      coursesUnchanged: coursePlan.coursesUnchanged,
      ambiguousCourses: coursePlan.ambiguousCourses.length,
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

      const assignmentPlan = planAssignments({
        term,
        subjectRows,
        courses,
        users,
        faculties,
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
            fullSnapshot: canOwnTerm,
            overwriteManualCourses: Boolean(overwriteManualCourses),
            ...stats,
            failedInstructorCodes: failures.map((failure) => failure.code),
            ambiguousCourses: coursePlan.ambiguousCourses,
            unmatchedInstructors: assignmentPlan.unmatchedInstructors,
          },
        },
      });

      return {
        mode: "apply",
        term,
        department,
        level,
        fullSnapshot: canOwnTerm,
        stats,
        failedInstructors: failures,
        ambiguousCourses: coursePlan.ambiguousCourses,
        unmatchedInstructors: assignmentPlan.unmatchedInstructors,
        unmatchedSubjects: assignmentPlan.unmatchedSubjects,
        faculty: facultyResult,
      };
    });

    await recordStatus(prismaClient, "SUCCESS", stats);
    return report;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    try {
      await recordStatus(prismaClient, "FAILED", { error: message });
    } catch {
      // The original failure is the useful one; a status write must not hide it.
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
