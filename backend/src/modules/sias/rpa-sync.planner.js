"use strict";

// Pure planning for the RPA path. The assignment planner deliberately has no
// curriculum dependency; the placement planner only reads the program's
// curriculum list to seat an offered course for the active term.

const {
  normalizeCode,
  nameKey,
  firstLastKey,
  parseSection,
  assignmentKey,
  isLegacySubjectLoad,
  readLegacySubjectLoad,
  text,
} = require("./normalize");

function normalizeTitle(value) {
  const raw = text(value);
  return raw ? raw.toLowerCase().replace(/\s+/g, " ").trim() : "";
}

/**
 * Duplicate course codes are legal in this database. Match by the explicit
 * SIAS alias first, then by code, then by code + title when the code repeats.
 * Never guess between candidates: report them as ambiguous instead.
 */
function matchCourse({ code, title }, courses) {
  const key = normalizeCode(code);
  if (!key) return { reason: "invalid", candidates: [] };

  const alias = courses.filter((course) => normalizeCode(course.siasCourseCode) === key);
  if (alias.length === 1) return { course: alias[0], matchedBy: "siasCourseCode" };
  if (alias.length > 1) {
    return { reason: "ambiguous", candidates: alias.map((course) => course.id) };
  }

  const direct = courses.filter((course) => normalizeCode(course.courseCode) === key);
  if (direct.length === 1) return { course: direct[0], matchedBy: "courseCode" };
  if (direct.length > 1) {
    const titleKey = normalizeTitle(title);
    const titled = titleKey
      ? direct.filter((course) => normalizeTitle(course.title) === titleKey)
      : [];
    if (titled.length === 1) return { course: titled[0], matchedBy: "courseCode+title" };
    return { reason: "ambiguous", candidates: direct.map((course) => course.id) };
  }

  return { reason: "not_found", candidates: [] };
}

/**
 * SIAS has no /subjects/ endpoint. The normalized load's subjectCode,
 * subjectName and subjectUnits are the catalog for this run. Legacy raw
 * payloads are still accepted (capture/replay callers use them), but no
 * subjectDict lookup is needed for the RPA path. Dedupe by normalized code and
 * keep the largest unit value across lecture/lab components.
 */
function buildSubjectCatalog(input) {
  const rows = input.flatMap((item) =>
    isLegacySubjectLoad(item) ? readLegacySubjectLoad(item) : [item],
  );
  const byCode = new Map();
  for (const row of rows) {
    const code = text(row?.subject ?? row?.subjectCode);
    if (!code) continue;
    const key = normalizeCode(code);
    if (!key) continue;
    const title = text(row?.subjectTitle ?? row?.subjectName);
    const units = toNumber(row?.units ?? row?.subjectUnits);
    const current = byCode.get(key) ?? { code, title: title ?? null, units: null };
    if (units != null) {
      current.units = current.units == null ? units : Math.max(current.units, units);
    }
    if (!current.title && title) current.title = title;
    byCode.set(key, current);
  }
  return [...byCode.values()];
}

function toNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function contactHours(value) {
  const number = toNumber(value);
  return number !== null && number > 0 ? Math.round(number) : 0;
}

/**
 * The assignment schedule keeps the legacy `raw`/`room`/`component` keys while
 * carrying the section-specific detail the normalized load provides.
 */
function scheduleForRow(row) {
  const schedules = Array.isArray(row.classSchedules) ? row.classSchedules : [];
  const readable = schedules
    .map((entry) => {
      const time = [entry?.start, entry?.end].filter(Boolean).join("-");
      return [entry?.day, time].filter(Boolean).join(" ");
    })
    .filter(Boolean)
    .join("; ");
  const componentText = [...new Set(schedules.map((entry) => text(entry?.type)).filter(Boolean))];
  const rooms = [...new Set(schedules.map((entry) => text(entry?.room)).filter(Boolean))];
  return {
    raw: row.schedule ? String(row.schedule) : readable || null,
    room: text(row.room) || rooms.join(", ") || null,
    component: text(row.component) || componentText.join(", ") || null,
    classSchedules: schedules,
    lectureHours: toNumber(row.lectureHours),
    laboratoryHours: toNumber(row.laboratoryHours),
    lectureUnits: toNumber(row.lectureUnits),
    laboratoryUnits: toNumber(row.laboratoryUnits),
    loadUnits: toNumber(row.loadUnits),
    classDuration: row.classDuration ?? null,
    classSize: toNumber(row.classSize),
  };
}

/**
 * Decide which courses this run creates, updates, or leaves alone. Only title
 * and units are ever written; courseCode, placements, requisites, class
 * components, and syllabi are untouched.
 */
function planCourses({ catalog, courses, overwriteManualCourses = false, syncedAt = new Date() }) {
  const coursesToCreate = [];
  const updatesById = new Map();
  const ambiguousCourses = [];
  let coursesSkippedManual = 0;
  let coursesUnchanged = 0;

  for (const subject of catalog) {
    const match = matchCourse(subject, courses);
    if (match.reason === "ambiguous") {
      ambiguousCourses.push({
        code: subject.code,
        title: subject.title ?? null,
        candidates: match.candidates,
      });
      continue;
    }
    if (match.reason === "not_found" || match.reason === "invalid") {
      if (match.reason === "invalid") continue;
      coursesToCreate.push({
        courseCode: subject.code,
        title: subject.title || subject.code,
        units: subject.units ?? 0,
        siasCourseCode: subject.code,
        manualOverride: false,
        siasSyncedAt: syncedAt,
      });
      continue;
    }

    const course = match.course;
    const title = subject.title || course.title;
    const units = subject.units ?? course.units;
    const changed =
      normalizeTitle(course.title) !== normalizeTitle(title) ||
      Number(course.units) !== Number(units);

    if (course.manualOverride && !overwriteManualCourses) {
      coursesSkippedManual += 1;
      continue;
    }
    // A forced overwrite adopts the remote values and resumes SIAS
    // management, even when title and units happen to be identical.
    if ((course.manualOverride && overwriteManualCourses) || changed) {
      updatesById.set(course.id, {
        id: course.id,
        title,
        units: Number(units),
        manualOverride: false,
        siasSyncedAt: syncedAt,
      });
    } else {
      coursesUnchanged += 1;
    }
  }

  return {
    coursesToCreate,
    courseUpdates: [...updatesById.values()],
    ambiguousCourses,
    coursesSkippedManual,
    coursesUnchanged,
  };
}

function resolveInstructor(row, { usersByCode, usersByName, usersByFirstLast }) {
  // 1. Saved SIAS instructor code, only when exactly one user carries it.
  const byCode = usersByCode.get(normalizeCode(row.instructorCode)) ?? [];
  if (byCode.length === 1) return { userId: byCode[0].id, matchedBy: "siasInstructorCode" };
  // 2. Unique normalized full name. Ambiguous names are reported, never guessed.
  const nameCandidates = usersByName.get(nameKey(row.instructorName)) ?? [];
  if (nameCandidates.length === 1) return { userId: nameCandidates[0].id, matchedBy: "name" };
  if (nameCandidates.length > 1) {
    return {
      userId: null,
      matchedBy: null,
      candidates: nameCandidates.map((user) => user.id),
    };
  }
  // 3. Google accounts often omit the middle name. Fall back to first+last
  //    only when the full-name lookup found nothing and exactly one user fits.
  const looseCandidates = usersByFirstLast.get(firstLastKey(row.instructorName)) ?? [];
  if (looseCandidates.length === 1) {
    return { userId: looseCandidates[0].id, matchedBy: "firstNameLastName" };
  }
  return {
    userId: null,
    matchedBy: null,
    candidates: looseCandidates.map((user) => user.id),
  };
}

/**
 * Term assignments from the raw load. Program and year come from the section
 * string; curriculumId stays null and no placement is consulted.
 */
function planAssignments({
  term,
  subjectRows,
  courses,
  users,
  programs,
  syncedAt = new Date(),
}) {
  const usersByCode = new Map();
  const usersByName = new Map();
  const usersByFirstLast = new Map();
  for (const user of users) {
    const key = normalizeCode(user.siasInstructorCode);
    if (key) {
      const bucket = usersByCode.get(key) ?? [];
      bucket.push(user);
      usersByCode.set(key, bucket);
    }
    const name = nameKey(user.name);
    if (name) {
      const bucket = usersByName.get(name) ?? [];
      bucket.push(user);
      usersByName.set(name, bucket);
    }
    const loose = firstLastKey(user.name);
    if (loose) {
      const bucket = usersByFirstLast.get(loose) ?? [];
      bucket.push(user);
      usersByFirstLast.set(loose, bucket);
    }
  }
  const programById = new Map(programs.map((program) => [program.id.toUpperCase(), program]));

  const assignments = new Map();
  const unmatchedInstructors = new Map();
  const unmatchedSubjects = new Map();
  let unrecognizedRows = 0;
  let duplicateRows = 0;

  for (const rawRow of subjectRows) {
    // The legacy row reader names this field `instructor`; accept both shapes
    // so the RPA path can reuse the raw load without a second parser.
    const row = { ...rawRow, instructorCode: rawRow.instructorCode ?? rawRow.instructor };
    if (!row.subject) {
      unrecognizedRows += 1;
      continue;
    }

    const instructor = resolveInstructor(row, {
      usersByCode,
      usersByName,
      usersByFirstLast,
    });
    if (!instructor.userId) {
      const key = normalizeCode(row.instructorCode) || nameKey(row.instructorName) || "unknown";
      unmatchedInstructors.set(key, {
        code: row.instructorCode ?? null,
        name: row.instructorName ?? null,
        reason: instructor.candidates?.length > 1 ? "ambiguous_name" : "not_mapped",
      });
      continue;
    }

    const match = matchCourse({ code: row.subject, title: row.subjectTitle }, courses);
    if (!match.course) {
      const key = normalizeCode(row.subject);
      unmatchedSubjects.set(key, {
        code: row.subject,
        section: row.section ?? null,
        reason: match.reason,
      });
      continue;
    }

    const section = parseSection(row.section);
    const program = section.programCode ? programById.get(section.programCode) ?? null : null;
    // The legacy raw reader calls list[row][0] `class`; other shapes already
    // supply `classCode`. Both must produce the same identity and stored value.
    const classCode = row.classCode ?? row.class ?? null;
    const sectionKey = normalizeCode(classCode || row.section) || "default";
    const key = assignmentKey({
      courseId: match.course.id,
      instructorId: instructor.userId,
      term,
      sectionKey,
    });
    const schedule = scheduleForRow(row);
    const existing = assignments.get(key);
    if (existing) {
      duplicateRows += 1;
      existing.schedule = Array.isArray(existing.schedule)
        ? [...existing.schedule, schedule]
        : [existing.schedule, schedule];
      continue;
    }

    assignments.set(key, {
      courseId: match.course.id,
      instructorId: instructor.userId,
      curriculumId: null,
      programId: program?.id ?? null,
      yearLevel: section.yearLevel ?? null,
      academicYear: term.academicYear,
      semester: term.semester,
      periodCode: term.periodCode,
      source: "SIAS",
      section: row.section ?? null,
      classCode,
      sectionKey,
      schedule,
      syncedAt,
      matchedBy: { instructor: instructor.matchedBy, course: match.matchedBy },
    });
  }

  return {
    assignments: [...assignments.values()],
    unmatchedInstructors: [...unmatchedInstructors.values()],
    unmatchedSubjects: [...unmatchedSubjects.values()],
    unrecognizedRows,
    duplicateRows,
  };
}

/**
 * Class components use contact hours, never units. A course is written only
 * when every section in this run agrees on its LEC/LAB hours; conflicting
 * sections are reported and left untouched.
 */
function planClassComponents({ subjectRows, courses, overwriteManualCourses = false }) {
  const grouped = new Map();
  const skipped = new Set();
  for (const row of subjectRows) {
    if (!row?.subject) continue;
    const match = matchCourse({ code: row.subject, title: row.subjectTitle }, courses);
    if (!match.course) continue;
    const course = match.course;
    if (course.manualOverride && !overwriteManualCourses) {
      skipped.add(course.id);
      continue;
    }
    const entry = grouped.get(course.id) ?? { course, pairs: new Set() };
    entry.pairs.add(
      `${contactHours(row.lectureHours)}|${contactHours(row.laboratoryHours)}`,
    );
    grouped.set(course.id, entry);
  }

  const writes = [];
  const conflicts = [];
  for (const { course, pairs } of grouped.values()) {
    if (skipped.has(course.id)) continue;
    if (pairs.size > 1) {
      conflicts.push({ courseId: course.id, courseCode: course.courseCode, hours: [...pairs] });
      continue;
    }
    const [lecture, laboratory] = [...pairs][0].split("|").map(Number);
    const components = [];
    if (lecture > 0) components.push({ type: "LECTURE", hours: lecture });
    if (laboratory > 0) components.push({ type: "LAB", hours: laboratory });
    if (components.length > 0) writes.push({ courseId: course.id, components });
  }

  return { writes, conflicts, skippedManual: skipped.size };
}

/**
 * Seat each offered course in its program's primary curriculum. The program
 * and year come from the section code; the semester is the active term.
 * Primary means the curriculum with the most courses; a tie is reported, not
 * guessed. Existing placements are updated by the caller. Prerequisites,
 * co-requisites, descriptions, and instructor rosters are never written here.
 */
function planPlacements({ subjectRows, courses, programs, semester }) {
  const programById = new Map(
    programs.map((program) => [String(program.id).toUpperCase(), program]),
  );
  const curriculaByProgram = new Map();
  for (const program of programs) {
    const curricula = [...(program.curricula ?? [])].sort(
      (a, b) => (b._count?.courses ?? 0) - (a._count?.courses ?? 0),
    );
    curriculaByProgram.set(String(program.id).toUpperCase(), curricula);
  }

  const groups = new Map();
  const skipped = [];
  const ambiguous = new Map();

  for (const row of subjectRows) {
    if (!row?.subject) continue;
    const section = parseSection(row.section);
    if (!section.programCode || !section.yearLevel) {
      skipped.push({
        code: row.subject,
        section: row.section ?? null,
        reason: "no_program_or_year",
      });
      continue;
    }
    const program = programById.get(section.programCode);
    if (!program) {
      skipped.push({
        code: row.subject,
        section: row.section ?? null,
        reason: "unknown_program",
      });
      continue;
    }
    const curricula = curriculaByProgram.get(section.programCode) ?? [];
    if (curricula.length === 0) {
      skipped.push({
        code: row.subject,
        section: row.section ?? null,
        reason: "no_curriculum",
      });
      continue;
    }
    if (
      curricula.length > 1 &&
      (curricula[0]._count?.courses ?? 0) === (curricula[1]._count?.courses ?? 0)
    ) {
      ambiguous.set(program.id, {
        programId: program.id,
        candidates: curricula.map((curriculum) => curriculum.id),
      });
      continue;
    }
    const match = matchCourse({ code: row.subject, title: row.subjectTitle }, courses);
    if (!match.course) continue;
    const curriculum = curricula[0];
    const key = `${curriculum.id}|${match.course.id}`;
    const entry = groups.get(key) ?? {
      curriculumId: curriculum.id,
      courseId: match.course.id,
      yearLevel: new Set(),
    };
    entry.yearLevel.add(section.yearLevel);
    groups.set(key, entry);
  }

  return {
    placements: [...groups.values()].map((entry) => ({
      curriculumId: entry.curriculumId,
      courseId: entry.courseId,
      yearLevel: [...entry.yearLevel].sort((a, b) => a - b),
      semester,
    })),
    skipped,
    ambiguousCurricula: [...ambiguous.values()],
  };
}

module.exports = {
  normalizeTitle,
  matchCourse,
  buildSubjectCatalog,
  planCourses,
  resolveInstructor,
  planAssignments,
  planClassComponents,
  planPlacements,
};
