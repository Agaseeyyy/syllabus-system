"use strict";

const {
  normalizeCode,
  nameKey,
  assignmentKey,
} = require("./normalize");
const { normalizeSemester } = require("../../shared/utils/academic-term");

function uniqueBy(items, keyOf) {
  const seen = new Set();
  return items.filter((item) => {
    const key = keyOf(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function buildLookups({ users, courses, programs, placements }) {
  const userBySiasCode = new Map();
  const usersByName = new Map();
  for (const user of users) {
    if (user.siasInstructorCode) {
      userBySiasCode.set(normalizeCode(user.siasInstructorCode), user);
    }
    const name = nameKey(user.name);
    if (name) {
      const bucket = usersByName.get(name) ?? [];
      bucket.push(user);
      usersByName.set(name, bucket);
    }
  }

  const courseByCode = new Map();
  const courseBySiasCode = new Map();
  for (const course of courses) {
    const code = normalizeCode(course.courseCode);
    if (code) {
      const bucket = courseByCode.get(code) ?? [];
      bucket.push(course);
      courseByCode.set(code, bucket);
    }
    const siasCode = normalizeCode(course.siasCourseCode);
    if (siasCode) {
      const bucket = courseBySiasCode.get(siasCode) ?? [];
      bucket.push(course);
      courseBySiasCode.set(siasCode, bucket);
    }
  }

  const programById = new Map(programs.map((program) => [program.id.toUpperCase(), program]));
  const placementsByCourse = new Map();
  for (const placement of placements) {
    const bucket = placementsByCourse.get(placement.courseId) ?? [];
    bucket.push(placement);
    placementsByCourse.set(placement.courseId, bucket);
  }

  return {
    userBySiasCode,
    usersByName,
    courseByCode,
    courseBySiasCode,
    programById,
    placementsByCourse,
  };
}

function resolveByName(name, lookups) {
  const key = nameKey(name);
  if (!key) return { user: null, matchedBy: null, candidates: [] };
  const candidates = lookups.usersByName.get(key) ?? [];
  if (candidates.length === 1) {
    return { user: candidates[0], matchedBy: "name", candidates };
  }
  return { user: null, matchedBy: null, candidates };
}

/**
 * Derive the SIAS instructor codes for a program from the SIAS faculty list.
 *
 * A saved `User.siasInstructorCode` always wins. Users without one are matched
 * by order-insensitive name, and only when both the faculty name and the app
 * name are unique. Everything else is returned as unmapped for the report; the
 * import never guesses.
 */
function resolveProgramInstructorCodes({ programUsers, facultyRows }) {
  const facultyByName = new Map();
  for (const faculty of facultyRows) {
    const key = nameKey(faculty.name);
    if (!key) continue;
    const bucket = facultyByName.get(key) ?? [];
    bucket.push(faculty);
    facultyByName.set(key, bucket);
  }

  const usersByName = new Map();
  for (const user of programUsers) {
    if (user.siasInstructorCode) continue;
    const key = nameKey(user.name);
    if (!key) continue;
    const bucket = usersByName.get(key) ?? [];
    bucket.push(user);
    usersByName.set(key, bucket);
  }

  const codes = [];
  const seen = new Set();
  const unmapped = [];

  for (const user of programUsers) {
    const saved = user.siasInstructorCode?.trim();
    if (saved) {
      const normalized = normalizeCode(saved);
      if (!seen.has(normalized)) {
        seen.add(normalized);
        codes.push(saved);
      }
      continue;
    }

    const key = nameKey(user.name);
    const faculty = key ? facultyByName.get(key) ?? [] : [];
    if (faculty.length === 0) {
      unmapped.push({ name: user.name, reason: "not_found" });
      continue;
    }
    if (faculty.length > 1) {
      unmapped.push({ name: user.name, reason: "ambiguous_name" });
      continue;
    }
    if ((usersByName.get(key) ?? []).length > 1) {
      unmapped.push({ name: user.name, reason: "ambiguous_user" });
      continue;
    }

    const code = faculty[0].code;
    const normalized = normalizeCode(code);
    if (seen.has(normalized)) {
      unmapped.push({ name: user.name, reason: "duplicate_code" });
      continue;
    }
    seen.add(normalized);
    codes.push(code);
  }

  return { codes, unmapped };
}

function resolveInstructor(row, lookups, facultyByName) {
  const code = normalizeCode(row.instructorCode);
  if (code) {
    const byCode = lookups.userBySiasCode.get(code);
    if (byCode) return { user: byCode, matchedBy: "code" };

    // A code is not a name. Only the faculty list can authorize this fallback,
    // otherwise "AZZLER" could accidentally match a person named Azzler.
    const faculty = facultyByName.get(code);
    if (faculty?.name) {
      const match = resolveByName(faculty.name, lookups);
      if (match.user) return match;
      if (match.candidates.length > 1) return match;
    }
  }

  // Some subject-load shapes return the instructor's name without a code.
  // Match it only when exactly one app user has that name.
  if (row.instructorName) return resolveByName(row.instructorName, lookups);
  return { user: null, matchedBy: null, candidates: [] };
}

function resolveCourse(row, lookups) {
  const code = normalizeCode(row.subjectCode);
  const direct = lookups.courseByCode.get(code) ?? [];
  if (direct.length === 1) return { course: direct[0], matchedBy: "courseCode" };
  if (direct.length > 1) return { course: null, reason: "ambiguous", candidates: direct };

  const alias = lookups.courseBySiasCode.get(code) ?? [];
  if (alias.length === 1) return { course: alias[0], matchedBy: "siasCourseCode" };
  if (alias.length > 1) return { course: null, reason: "ambiguous", candidates: alias };

  return { course: null, reason: "not_found", candidates: [] };
}

function resolveCurriculum({ courseId, programId, yearLevel, term, lookups }) {
  if (!programId) return { curriculumId: null, reason: "no_program" };
  const candidates = (lookups.placementsByCourse.get(courseId) ?? []).filter(
    (placement) =>
      placement.curriculum?.programId === programId &&
      // Legacy placements store "1st"/"2nd"; the term reader normalizes both.
      normalizeSemester(placement.semester) === normalizeSemester(term.semester) &&
      (yearLevel === null || (placement.yearLevel ?? []).includes(yearLevel)),
  );
  if (candidates.length === 1) {
    return { curriculumId: candidates[0].curriculumId, reason: null };
  }
  if (candidates.length > 1) {
    return { curriculumId: null, reason: "ambiguous_curriculum", candidates };
  }
  return { curriculumId: null, reason: "no_placement" };
}

function mergeSchedule(current, incoming) {
  if (incoming === undefined || incoming === null) return current ?? null;
  if (current === undefined || current === null) return incoming;
  const toArray = (value) => (Array.isArray(value) ? value : [value]);
  return [...toArray(current), ...toArray(incoming)];
}

/**
 * Pure planning step: no database writes and no network. The sync service
 * supplies normalized rows and the app's current catalog, then persists the
 * result.
 */
function buildAssignmentPlan({
  term,
  facultyRows,
  subjectRows,
  users,
  courses,
  programs,
  placements,
}) {
  const lookups = buildLookups({ users, courses, programs, placements });
  const facultyByName = new Map(
    facultyRows.map((faculty) => [normalizeCode(faculty.code), faculty]),
  );

  const assignments = new Map();
  const unmatchedInstructors = new Map();
  const unmatchedSubjects = new Map();
  const ambiguousCurricula = new Map();
  const duplicateRows = [];

  for (const row of subjectRows) {
    const instructor = resolveInstructor(row, lookups, facultyByName);
    if (!instructor.user) {
      const key =
        normalizeCode(row.instructorCode) ||
        nameKey(row.instructorName) ||
        "unknown";
      unmatchedInstructors.set(key, {
        code: row.instructorCode,
        name:
          facultyByName.get(normalizeCode(row.instructorCode))?.name ??
          row.instructorName ??
          null,
        reason:
          instructor.candidates?.length > 1 ? "ambiguous_name" : "not_mapped",
      });
      continue;
    }

    const course = resolveCourse(row, lookups);
    if (!course.course) {
      const key = row.normalizedSubjectCode || row.subjectCode;
      unmatchedSubjects.set(key, {
        code: row.subjectCode,
        section: row.section,
        reason: course.reason,
      });
      continue;
    }

    const program = row.programCode
      ? lookups.programById.get(row.programCode) ?? null
      : null;
    const curriculum = resolveCurriculum({
      courseId: course.course.id,
      programId: program?.id ?? null,
      yearLevel: row.yearLevel,
      term,
      lookups,
    });
    if (curriculum.reason === "ambiguous_curriculum") {
      ambiguousCurricula.set(
        `${course.course.id}|${program.id}|${row.yearLevel ?? "?"}`,
        {
          courseCode: course.course.courseCode,
          programId: program.id,
          yearLevel: row.yearLevel,
          candidates: curriculum.candidates.map((placement) => placement.curriculumId),
        },
      );
    }

    const sectionKey = row.sectionKey || "default";
    const key = assignmentKey({
      courseId: course.course.id,
      instructorId: instructor.user.id,
      term,
      sectionKey,
    });
    const existing = assignments.get(key);
    if (existing) {
      duplicateRows.push({
        courseCode: course.course.courseCode,
        instructorCode: row.instructorCode,
        section: row.section,
      });
      existing.schedule = mergeSchedule(existing.schedule, row.schedule);
      continue;
    }

    assignments.set(key, {
      courseId: course.course.id,
      instructorId: instructor.user.id,
      curriculumId: curriculum.curriculumId,
      programId: program?.id ?? null,
      yearLevel: row.yearLevel ?? null,
      academicYear: term.academicYear,
      semester: term.semester,
      periodCode: term.periodCode,
      source: "SIAS",
      section: row.section ?? null,
      classCode: row.classCode ?? null,
      sectionKey,
      schedule: row.schedule ?? null,
      matchedBy: {
        instructor: instructor.matchedBy,
        course: course.matchedBy,
      },
    });
  }

  return {
    assignments: [...assignments.values()],
    unmatchedInstructors: [...unmatchedInstructors.values()],
    unmatchedSubjects: [...unmatchedSubjects.values()],
    ambiguousCurricula: [...ambiguousCurricula.values()],
    duplicateRows: uniqueBy(
      duplicateRows,
      (row) => `${row.courseCode}|${row.instructorCode}|${row.section}`,
    ),
  };
}

module.exports = {
  buildAssignmentPlan,
  buildLookups,
  resolveInstructor,
  resolveCourse,
  resolveCurriculum,
  resolveProgramInstructorCodes,
  mergeSchedule,
};
