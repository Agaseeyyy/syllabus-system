"use strict";

const { prisma } = require("../../shared/lib/db");
const { SiasClient } = require("./client");
const {
  parsePeriod,
  unwrapRows,
  firstObject,
  readFacultyRow,
  isLegacySubjectLoad,
  readLegacySubjectLoad,
  readLegacySubjects,
  readSubjectLoadRow,
  assignmentKey,
  normalizeCode,
  nameKey,
  text,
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
const CLASS_KEYS = [
  "data",
  "classList",
  "class_list",
  "classes",
  "rows",
  "items",
  "results",
];

function firstObjectPayload(payload) {
  if (!payload || typeof payload !== "object") return {};
  if (Array.isArray(payload)) return payload[0] ?? {};
  for (const key of ["data", "account", "user", "rows", "items", "results"]) {
    if (payload[key] && typeof payload[key] === "object") {
      return firstObjectPayload(payload[key]);
    }
  }
  return payload;
}

function readAccountCode(payload) {
  const row = firstObjectPayload(payload);
  return text(
    row?.username ??
      row?.Username ??
      row?.Code ??
      row?.code ??
      row?.instructorCode ??
      row?.employeeId,
  );
}

function readAccountName(payload) {
  const row = firstObjectPayload(payload);
  return text(
    row?.Name ?? row?.name ?? row?.fullName ?? row?.full_name ?? row?.facultyName,
  );
}

function rowsOf(payload, keys) {
  return unwrapRows(payload, keys).filter((row) => row && typeof row === "object");
}

function subjectRowsOf(payload, keys) {
  if (isLegacySubjectLoad(payload)) return readLegacySubjectLoad(payload);
  return rowsOf(payload, keys);
}

// The normalized /subject-load/ response drops the dictionaries that
// --create-courses needs, and its field names do not match the row reader.
// Prefer /subject-load/raw; a capture-backed client only exposes the plain
// method and keeps working.
function fetchSubjectLoad(client, args) {
  if (typeof client.getSubjectLoadRaw === "function") {
    return client.getSubjectLoadRaw(args);
  }
  return client.getSubjectLoad(args);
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
  instructorCodes,
  allInstructors,
  facultyRows,
  onRaw,
}) {
  if (instructorCode) {
    const payload = await fetchSubjectLoad(client, {
      period,
      level,
      department,
      instructor: instructorCode,
    });
    onRaw?.(`subject-load.${instructorCode}`, payload);
    return {
      raw: [payload],
      rows: subjectRowsOf(payload, LOAD_KEYS),
      queriedInstructors: 1,
    };
  }

  if (instructorCodes?.length) {
    const codes = [
      ...new Set(
        instructorCodes.map((code) => String(code).trim()).filter(Boolean),
      ),
    ];
    // One stale code must not abort the whole batch, but it must not vanish
    // either: the report carries the failure and apply is blocked.
    const results = await mapLimit(codes, 3, async (code) => {
      try {
        const payload = await fetchSubjectLoad(client, {
          period,
          level,
          department,
          instructor: code,
        });
        onRaw?.(`subject-load.${code}`, payload);
        return { code, payload };
      } catch (error) {
        return { code, error };
      }
    });
    const payloads = results
      .filter((result) => result.payload)
      .map((result) => result.payload);
    return {
      raw: payloads,
      rows: payloads.flatMap((payload) => subjectRowsOf(payload, LOAD_KEYS)),
      queriedInstructors: codes.length,
      failures: results
        .filter((result) => result.error)
        .map((result) => ({
          code: result.code,
          reason: result.error instanceof Error
            ? result.error.message
            : String(result.error),
        })),
    };
  }

  if (!allInstructors) {
    const payload = await fetchSubjectLoad(client, { period, level, department });
    onRaw?.("subject-load", payload);
    return {
      raw: [payload],
      rows: subjectRowsOf(payload, LOAD_KEYS),
      queriedInstructors: 1,
    };
  }

  const codes = [...new Set(facultyRows.map((row) => row.code).filter(Boolean))];
  const payloads = await mapLimit(codes, 3, async (code) => {
    const payload = await fetchSubjectLoad(client, {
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
    rows: payloads.flatMap((payload) => subjectRowsOf(payload, LOAD_KEYS)),
    queriedInstructors: codes.length,
  };
}

async function loadSelfRows({ client, period, onRaw }) {
  const account = await client.getAccountInfo();
  onRaw?.("user-account", account);
  const code = readAccountCode(account);
  if (!code) {
    throw new Error(
      "SIAS did not return the signed-in account's username. Use --discover to inspect the response.",
    );
  }
  const name = readAccountName(account);
  const payload = await client.getClassList({ period, students: false });
  onRaw?.("class-list", payload);
  return {
    raw: [account, payload],
    code,
    queriedInstructors: 1,
    rows: rowsOf(payload, CLASS_KEYS).map((row) => ({
      // The class-list endpoint is scoped to the caller; some shapes omit the
      // instructor field, so stamp the account identity rather than dropping them.
      ...row,
      instructor: row.instructor ?? code,
      instructorName: row.instructorName ?? name,
    })),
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

async function persistPlan({
  prismaClient,
  plan,
  term,
  fullSnapshot,
  stats,
  actorId = null,
}) {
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
        ...(actorId ? { actorId } : {}),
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
  self = false,
  instructorCode = null,
  instructorCodes = null,
  facultyDepartment = null,
  allInstructors = false,
  createCourses = false,
  actorId = null,
  programId = null,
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
  // The term table is gone. Previews stay readable for capture triage, but
  // applying this legacy plan would write to a model that no longer exists.
  if (apply && !prismaClient.teachingAssignment) {
    throw new Error(
      "The legacy term-assignment apply path was removed with TeachingAssignment. Use the Courses-page SIAS sync instead.",
    );
  }
  if (instructorCode && allInstructors) {
    throw new Error("Choose either one instructor or allInstructors, not both.");
  }
  if (instructorCode && instructorCodes?.length) {
    throw new Error(
      "Choose either one instructor or a list of instructor codes, not both.",
    );
  }
  if (self && (instructorCode || allInstructors || instructorCodes?.length)) {
    throw new Error("--self syncs the signed-in account; do not also name instructors.");
  }

  const sias = client || SiasClient.fromEnv();
  logger.info?.(`[sias] reading period ${term.periodCode} (${term.academicYear} ${term.semester})`);

  // The faculty list is an admin endpoint. A Program Chair's own class list
  // does not need it, so self mode must not fail on its 403.
  let rawFaculties = null;
  let facultyRows = [];
  if (!self) {
    rawFaculties = await sias.getFaculties();
    onRaw?.("faculties", rawFaculties);
    facultyRows = rowsOf(rawFaculties, FACULTY_KEYS)
      .map(readFacultyRow)
      .filter(Boolean);
  }

  // The SIAS load endpoint is per instructor. Take the code list from the
  // department's faculty rows instead of asking anyone to type codes.
  let effectiveCodes = instructorCodes;
  if (
    facultyDepartment &&
    !self &&
    !instructorCode &&
    !instructorCodes?.length &&
    !allInstructors
  ) {
    const wanted = facultyDepartment.trim().toUpperCase();
    const departmentCodes = facultyRows
      .filter((row) => (row.departmentCode ?? "").toUpperCase() === wanted)
      .map((row) => row.code);
    if (departmentCodes.length === 0) {
      throw new Error(
        `No SIAS faculty found in department ${facultyDepartment}. Check SIAS_DEPARTMENT.`,
      );
    }

    // Some real faculty rows have no department (the account used for the
    // service is one). Add those only when a saved code or a unique name says
    // they belong to this program. Never guess between duplicates.
    const extras = [];
    const users = await prismaClient.user.findMany({
      where: programId ? { programId } : {},
      select: { name: true, siasInstructorCode: true },
    });
    const emptyDepartment = new Map();
    for (const faculty of facultyRows) {
      if (faculty.departmentCode) continue;
      const key = nameKey(faculty.name);
      if (!key) continue;
      const bucket = emptyDepartment.get(key) ?? [];
      bucket.push(faculty);
      emptyDepartment.set(key, bucket);
    }
    for (const user of users) {
      const saved = user.siasInstructorCode?.trim();
      if (saved) {
        extras.push(saved);
        continue;
      }
      const key = nameKey(user.name);
      const match = key ? emptyDepartment.get(key) ?? [] : [];
      if (match.length === 1) extras.push(match[0].code);
    }

    effectiveCodes = [
      ...new Set(
        [...departmentCodes, ...extras]
          .map((code) => String(code).trim())
          .filter(Boolean),
      ),
    ];
  }

  const load = self
    ? await loadSelfRows({ client: sias, period: term.periodCode, onRaw })
    : await loadSubjectRows({
        client: sias,
        period: term.periodCode,
        level,
        department,
        instructorCode,
        instructorCodes: effectiveCodes,
        allInstructors,
        facultyRows,
        onRaw,
      });
  const effectiveInstructorCode = self ? load.code : instructorCode;
  const normalizedSubjectRows = load.rows.map(readSubjectLoadRow).filter(Boolean);
  const unrecognizedRows = load.rows.length - normalizedSubjectRows.length;
  // A Program Chair owns one program. Drop rows for other programs before
  // planning so the import cannot write outside that scope.
  const subjectRows = programId
    ? normalizedSubjectRows.filter(
        (row) => row.programCode === programId.toUpperCase(),
      )
    : normalizedSubjectRows;
  const scopedOutRows = normalizedSubjectRows.length - subjectRows.length;

  if (programId) {
    const scopedInstructorCodes = new Set(
      subjectRows.map((row) => row.normalizedInstructorCode),
    );
    facultyRows = facultyRows.filter((row) =>
      scopedInstructorCodes.has(normalizeCode(row.code)),
    );
  }

  // The legacy payload carries the department's subject dictionary alongside
  // the load. When course creation is enabled, that dictionary seeds the
  // catalog instead of requiring a separate import.
  const scopedSubjectCodes = new Set(
    subjectRows.map((row) => row.normalizedSubjectCode),
  );
  const payloadCourses = createCourses
    ? [
        ...new Map(
          load.raw
            .flatMap((payload) => readLegacySubjects(payload))
            .filter(
              (row) =>
                !programId || scopedSubjectCodes.has(normalizeCode(row.code)),
            )
            .map((row) => [normalizeCode(row.code), row]),
        ).values(),
      ]
    : [];

  const [users, coursesFromDb, programs, placements] = await Promise.all([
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

  // A partially parsed response is as dangerous as an empty one: the rows it
  // dropped look stale and a full snapshot would delete them.
  if (apply && unrecognizedRows > 0 && !force) {
    throw new Error(
      `Refusing to apply: ${unrecognizedRows} subject-load row(s) did not match the expected shape. Inspect the capture, then rerun with force only if the omissions are intended.`,
    );
  }
  // A failed instructor fetch means the snapshot is incomplete. Never write a
  // partial plan; the report names the codes to fix.
  if (apply && load.failures?.length) {
    const codes = load.failures.map((failure) => failure.code).join(", ");
    throw new Error(
      `Refusing to apply: ${load.failures.length} instructor fetch(es) failed (${codes}). Fix the SIAS codes, then preview again.`,
    );
  }
  // A read failure must never look like "nobody teaches this term": a full
  // snapshot would then delete every SIAS row for the period.
  if (apply && !effectiveInstructorCode && load.rows.length === 0) {
    throw new Error(
      "Refusing to apply an empty SIAS snapshot. No subject-load rows were returned, so existing term rows were left untouched.",
    );
  }

  let courses = coursesFromDb;
  let coursesToCreate = [];
  if (createCourses) {
    const known = new Set();
    for (const course of courses) {
      known.add(normalizeCode(course.courseCode));
      if (course.siasCourseCode) known.add(normalizeCode(course.siasCourseCode));
    }
    coursesToCreate = payloadCourses.filter(
      (row) => !known.has(normalizeCode(row.code)),
    );
    if (apply && coursesToCreate.length > 0) {
      await prismaClient.courses.createMany({
        data: coursesToCreate.map((row) => ({
          courseCode: row.code,
          title: row.title ?? row.code,
          units: row.units ?? 0,
        })),
      });
      courses = await prismaClient.courses.findMany({
        select: { id: true, courseCode: true, siasCourseCode: true, title: true },
      });
    }
  }

  const plan = buildAssignmentPlan({
    term,
    facultyRows,
    subjectRows,
    users,
    courses,
    programs,
    placements,
  });

  if (apply && !effectiveInstructorCode && plan.assignments.length === 0) {
    throw new Error(
      "Refusing to apply a snapshot with no matched assignments. Check the capture and mapping before clearing the term.",
    );
  }

  const courseCodeById = new Map(
    courses.map((course) => [course.id, course.courseCode]),
  );
  const placementGaps = [
    ...new Map(
      plan.assignments
        .filter((assignment) => !assignment.curriculumId)
        .map((assignment) => [
          `${assignment.courseId}|${assignment.programId ?? ""}|${assignment.yearLevel ?? ""}`,
          {
            courseCode: courseCodeById.get(assignment.courseId) ?? null,
            programId: assignment.programId,
            yearLevel: assignment.yearLevel,
            section: assignment.section,
            classCode: assignment.classCode,
            reason: assignment.programId ? "no_placement" : "no_program",
          },
        ]),
    ).values(),
  ].sort((left, right) =>
    String(left.courseCode ?? "").localeCompare(String(right.courseCode ?? "")),
  );

  const stats = {
    facultyRows: facultyRows.length,
    queriedInstructors: load.queriedInstructors ?? 0,
    subjectRows: load.rows.length,
    normalizedSubjectRows: subjectRows.length,
    unrecognizedRows,
    scopedOutRows,
    programId: programId || null,
    coursesInPayload: payloadCourses.length,
    coursesToCreate: coursesToCreate.length,
    coursesCreated: apply ? coursesToCreate.length : 0,
    assignments: plan.assignments.length,
    created: 0,
    updated: 0,
    unchanged: 0,
    deleted: 0,
    unmatchedInstructors: plan.unmatchedInstructors.length,
    failedInstructors: load.failures?.length ?? 0,
    unmatchedSubjects: plan.unmatchedSubjects.length,
    ambiguousCurricula: plan.ambiguousCurricula.length,
    placementGaps: placementGaps.length,
    duplicateRows: plan.duplicateRows.length,
  };

  // A program-scoped or code-list run is partial: it must never delete rows it
  // did not query. Only an unscoped department snapshot owns the term.
  const fullSnapshot = Boolean(
    !effectiveInstructorCode && !programId && !instructorCodes?.length,
  );

  if (apply) {
    await persistPlan({
      prismaClient,
      plan,
      term,
      fullSnapshot,
      stats,
      actorId,
    });
  }

  return {
    mode: apply ? "apply" : "dry-run",
    term,
    department,
    level,
    programId: programId || null,
    self,
    instructorCode: effectiveInstructorCode || null,
    allInstructors,
    stats,
    unmatchedInstructors: plan.unmatchedInstructors,
    failedInstructors: load.failures ?? [],
    unmatchedSubjects: plan.unmatchedSubjects,
    ambiguousCurricula: plan.ambiguousCurricula,
    placementGaps,
    duplicateRows: plan.duplicateRows,
    responseShape: {
      faculties: firstObject(rawFaculties),
      subjectLoad: firstObject(load.raw.at(-1)),
    },
  };
}

module.exports = {
  runSiasSync,
  loadSubjectRows,
  loadSelfRows,
  persistPlan,
  rowsOf,
  mapLimit,
  readAccountCode,
};
