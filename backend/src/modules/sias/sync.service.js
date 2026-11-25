"use strict";

const { prisma } = require("../../shared/lib/db");
const { SiasClient } = require("./client");
const {
  parsePeriod,
  unwrapRows,
  firstObject,
  readFacultyRow,
  readSubjectLoadRow,
  assignmentKey,
} = require("./normalize");
const { buildAssignmentPlan } = require("./planner");

const FACULTY_KEYS = ["data", "faculties", "faculty", "rows", "items", "results"];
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

function rowsOf(payload, keys) {
  return unwrapRows(payload, keys).filter((row) => row && typeof row === "object");
}

async function mapLimit(items, limit, mapper) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await mapper(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

async function loadSubjectRows({
  client,
  period,
  level,
  department,
  instructorCode,
  allInstructors,
  facultyRows,
  onRaw,
}) {
  if (instructorCode) {
    const payload = await client.getSubjectLoad({
      period,
      level,
      department,
      instructor: instructorCode,
    });
    onRaw?.(`subject-load.${instructorCode}`, payload);
    return { raw: [payload], rows: rowsOf(payload, LOAD_KEYS) };
  }

  if (!allInstructors) {
    const payload = await client.getSubjectLoad({ period, level, department });
    onRaw?.("subject-load", payload);
    return { raw: [payload], rows: rowsOf(payload, LOAD_KEYS) };
  }

  const codes = [...new Set(facultyRows.map((row) => row.code).filter(Boolean))];
  const payloads = await mapLimit(codes, 3, async (code) => {
    const payload = await client.getSubjectLoad({
      period,
      level,
      department,
      instructor: code,
    });
    onRaw?.(`subject-load.${code}`, payload);
    return payload;
  });
  return {
    raw: payloads,
    rows: payloads.flatMap((payload) => rowsOf(payload, LOAD_KEYS)),
  };
}

function sameJson(left, right) {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}

function isUnchanged(current, next) {
  return (
    current.curriculumId === next.curriculumId &&
    current.programId === next.programId &&
    current.yearLevel === next.yearLevel &&
    current.section === next.section &&
    current.classCode === next.classCode &&
    current.periodCode === next.periodCode &&
    sameJson(current.schedule, next.schedule)
  );
}

async function persistPlan({ prismaClient, plan, term, fullSnapshot, stats }) {
  const syncedAt = new Date();
  return prismaClient.$transaction(async (tx) => {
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
        curriculumId: true,
        programId: true,
        yearLevel: true,
        section: true,
        classCode: true,
        sectionKey: true,
        schedule: true,
        periodCode: true,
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

    for (const assignment of plan.assignments) {
      const key = assignmentKey({
        courseId: assignment.courseId,
        instructorId: assignment.instructorId,
        term,
        sectionKey: assignment.sectionKey,
      });
      const current = existingByKey.get(key);
      const data = {
        curriculumId: assignment.curriculumId,
        programId: assignment.programId,
        yearLevel: assignment.yearLevel,
        periodCode: assignment.periodCode,
        section: assignment.section,
        classCode: assignment.classCode,
        schedule: assignment.schedule ?? null,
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
        stats.created += 1;
      } else if (isUnchanged(current, { ...data, periodCode: assignment.periodCode })) {
        stats.unchanged += 1;
      } else {
        await tx.teachingAssignment.update({
          where: { id: current.id },
          data,
        });
        stats.updated += 1;
      }
    }

    // A full snapshot owns the term. An instructor-scoped run must not delete
    // rows it never looked at.
    if (fullSnapshot) {
      const keep = new Set(
        plan.assignments.map((assignment) =>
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
        stats.deleted += stale.length;
      }
    }

    await tx.auditLog.create({
      data: {
        action: "SIAS_SYNC",
        entityType: "teaching_assignment",
        entityId: term.periodCode,
        metadata: {
          mode: "apply",
          fullSnapshot,
          ...stats,
          unmatchedInstructors: plan.unmatchedInstructors.length,
          unmatchedSubjects: plan.unmatchedSubjects.length,
        },
      },
    });
  });
}

/**
 * Read SIAS subject loads for one period and, when `apply` is true, upsert the
 * term-scoped teaching assignments. Always returns a report; dry-run performs
 * no writes.
 */
async function runSiasSync({
  period,
  apply = false,
  force = false,
  instructorCode = null,
  allInstructors = false,
  department = process.env.SIAS_DEPARTMENT || "CCS",
  level = process.env.SIAS_LEVEL || "college",
  client,
  prismaClient = prisma,
  onRaw,
  logger = console,
} = {}) {
  const term = parsePeriod(period);
  if (!term) {
    throw new Error(
      `Invalid SIAS period "${period}". Expected YY-S, for example 25-1 or 25-2.`,
    );
  }
  if (instructorCode && allInstructors) {
    throw new Error("Choose either one instructor or allInstructors, not both.");
  }

  const sias = client || SiasClient.fromEnv();
  logger.info?.(`[sias] reading period ${term.periodCode} (${term.academicYear} ${term.semester})`);

  const rawFaculties = await sias.getFaculties();
  onRaw?.("faculties", rawFaculties);
  const facultyRows = rowsOf(rawFaculties, FACULTY_KEYS)
    .map(readFacultyRow)
    .filter(Boolean);

  const load = await loadSubjectRows({
    client: sias,
    period: term.periodCode,
    level,
    department,
    instructorCode,
    allInstructors,
    facultyRows,
    onRaw,
  });
  const subjectRows = load.rows.map(readSubjectLoadRow).filter(Boolean);
  const unrecognizedRows = load.rows.length - subjectRows.length;

  const [users, courses, programs, placements] = await Promise.all([
    prismaClient.user.findMany({
      select: { id: true, name: true, email: true, siasInstructorCode: true },
    }),
    prismaClient.courses.findMany({
      select: { id: true, courseCode: true, siasCourseCode: true, title: true },
    }),
    prismaClient.program.findMany({ select: { id: true, name: true } }),
    prismaClient.curriculumCourse.findMany({
      select: {
        id: true,
        courseId: true,
        curriculumId: true,
        yearLevel: true,
        semester: true,
        curriculum: { select: { programId: true } },
      },
    }),
  ]);

  const plan = buildAssignmentPlan({
    term,
    facultyRows,
    subjectRows,
    users,
    courses,
    programs,
    placements,
  });

  // A partially parsed response is as dangerous as an empty one: the rows it
  // dropped look stale and a full snapshot would delete them.
  if (apply && unrecognizedRows > 0 && !force) {
    throw new Error(
      `Refusing to apply: ${unrecognizedRows} subject-load row(s) did not match the expected shape. Inspect the capture, then rerun with force only if the omissions are intended.`,
    );
  }
  // A read failure must never look like "nobody teaches this term": a full
  // snapshot would then delete every SIAS row for the period.
  if (apply && !instructorCode && load.rows.length === 0) {
    throw new Error(
      "Refusing to apply an empty SIAS snapshot. No subject-load rows were returned, so existing term rows were left untouched.",
    );
  }
  if (apply && !instructorCode && plan.assignments.length === 0) {
    throw new Error(
      "Refusing to apply a snapshot with no matched assignments. Check the capture and mapping before clearing the term.",
    );
  }

  const stats = {
    facultyRows: facultyRows.length,
    subjectRows: load.rows.length,
    normalizedSubjectRows: subjectRows.length,
    unrecognizedRows,
    assignments: plan.assignments.length,
    created: 0,
    updated: 0,
    unchanged: 0,
    deleted: 0,
    unmatchedInstructors: plan.unmatchedInstructors.length,
    unmatchedSubjects: plan.unmatchedSubjects.length,
    ambiguousCurricula: plan.ambiguousCurricula.length,
    duplicateRows: plan.duplicateRows.length,
  };

  if (apply) {
    await persistPlan({
      prismaClient,
      plan,
      term,
      fullSnapshot: !instructorCode,
      stats,
    });
  }

  return {
    mode: apply ? "apply" : "dry-run",
    term,
    department,
    level,
    instructorCode: instructorCode || null,
    allInstructors,
    stats,
    unmatchedInstructors: plan.unmatchedInstructors,
    unmatchedSubjects: plan.unmatchedSubjects,
    ambiguousCurricula: plan.ambiguousCurricula,
    duplicateRows: plan.duplicateRows,
    responseShape: {
      faculties: firstObject(rawFaculties),
      subjectLoad: firstObject(load.raw[0]),
    },
  };
}

module.exports = {
  runSiasSync,
  loadSubjectRows,
  persistPlan,
  rowsOf,
  mapLimit,
};
