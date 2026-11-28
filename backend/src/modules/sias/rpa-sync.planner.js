"use strict";

// Pure planning for the RPA path. Course and placement planners prepare the
// standing program-plan rows; the roster planner seats SIAS instructors on
// those placements. Neither planner keeps a term-scoped assignment.

const {
  normalizeCode,
  nameKey,
  firstLastKey,
  parseSection,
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
function matchCourse({ code, title, id }, courses) {
  // An explicit course id comes from an elective mapping: the chair already
  // chose the course, so never re-guess by code.
  if (id) {
    const exact = courses.find((course) => course.id === id);
    if (exact) return { course: exact, matchedBy: "electiveMapping" };
  }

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
 * Add-only roster links from the raw load. A row is linked only when it names a
 * known user, a known course, and a placement in the program of its section.
 * The caller owns the write: every link is a `connect`, so manual instructors
 * on the same placement survive.
 */
function planRosterLinks({ subjectRows, courses, users, programs, placements }) {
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
  const programById = new Map(
    programs.map((program) => [String(program.id).toUpperCase(), program]),
  );
  const placementByProgramCourse = new Map();
  for (const placement of placements) {
    const key = `${placement.programId}|${placement.courseId}`;
    if (!placementByProgramCourse.has(key)) placementByProgramCourse.set(key, placement);
  }

  const links = new Map();
  // Every SIAS name on a placement, including instructors with no app
  // account. History captions use this; the live roster still links only users.
  const instructorsByPlacement = new Map();
  const unmatchedInstructors = new Map();
  const unmatchedSubjects = new Map();
  let unrecognizedRows = 0;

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
    const isUnmatchedInstructor = !instructor.userId;
    if (isUnmatchedInstructor) {
      const key = normalizeCode(row.instructorCode) || nameKey(row.instructorName) || "unknown";
      unmatchedInstructors.set(key, {
        code: row.instructorCode ?? null,
        name: row.instructorName ?? null,
        reason: instructor.candidates?.length > 1 ? "ambiguous_name" : "not_mapped",
      });
    }

    const match = matchCourse(
      { code: row.subject, title: row.subjectTitle, id: row.mappedCourseId },
      courses,
    );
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
    const programId = section.programCode
      ? programById.get(section.programCode)?.id ?? null
      : null;
    // An unplaced course is left for the full sync to seat first.
    const placement = programId
      ? placementByProgramCourse.get(`${programId}|${match.course.id}`)
      : null;
    if (!placement) {
      const key = normalizeCode(row.subject);
      unmatchedSubjects.set(key, {
        code: row.subject,
        section: row.section ?? null,
        reason: "no_placement",
      });
      continue;
    }

    const assignmentKey =
      normalizeCode(row.instructorCode) ||
      nameKey(row.instructorName) ||
      "unknown";
    const assignments =
      instructorsByPlacement.get(placement.id) ?? new Map();
    if (!assignments.has(assignmentKey)) {
      assignments.set(assignmentKey, {
        userId: instructor.userId ?? null,
        name: row.instructorName ?? null,
        siasCode: row.instructorCode ?? null,
      });
    }
    instructorsByPlacement.set(placement.id, assignments);

    if (isUnmatchedInstructor) continue;

    const key = `${placement.id}|${instructor.userId}`;
    if (!links.has(key)) {
      links.set(key, { placementId: placement.id, userId: instructor.userId });
    }
  }

  return {
    links: [...links.values()],
    instructorsByPlacement: [...instructorsByPlacement.entries()].map(
      ([placementId, entries]) => ({
        placementId,
        instructors: [...entries.values()],
      }),
    ),
    unmatchedInstructors: [...unmatchedInstructors.values()],
    unmatchedSubjects: [...unmatchedSubjects.values()],
    unrecognizedRows,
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
 * Rewrite SIAS elective slots to the course the chair picked for the term.
 * The load names only the slot ("ELECT 1B"), so a mapping is the only way to
 * place the real course. Rows without a mapping are returned untouched.
 *
 * The rewrite covers placement and roster planning. The course catalog and
 * class components still see the original rows: the mapped course keeps its
 * own title, units, and hours instead of inheriting the slot's values.
 */
function applyElectiveMappings({ subjectRows, mappings, courses, programs }) {
  if (!Array.isArray(mappings) || mappings.length === 0) {
    return { rows: subjectRows, applied: 0, replacedPlacements: [] };
  }

  const programById = new Map(
    programs.map((program) => [String(program.id).toUpperCase(), program]),
  );
  const courseById = new Map(courses.map((course) => [course.id, course]));
  const mappingByKey = new Map();
  for (const mapping of mappings) {
    const course = courseById.get(mapping.courseId);
    if (!course) continue;
    mappingByKey.set(
      `${mapping.programId}|${normalizeCode(mapping.siasCode)}`,
      course,
    );
  }

  let applied = 0;
  const replaced = new Map();
  const rows = subjectRows.map((row) => {
    if (!row?.subject) return row;
    const section = parseSection(row.section);
    const program = programById.get(section.programCode ?? "");
    if (!program) return row;

    const course = mappingByKey.get(
      `${program.id}|${normalizeCode(row.subject)}`,
    );
    if (!course) return row;

    applied += 1;
    // A partial run keeps stale placements, but a mapped slot is explicit app
    // input: the generic course is stale even when another fetch failed.
    const slot = matchCourse(
      { code: row.subject, title: row.subjectTitle },
      courses,
    ).course;
    if (slot) {
      replaced.set(`${program.id}|${slot.id}`, {
        programId: program.id,
        courseId: slot.id,
      });
    }

    return {
      ...row,
      subject: course.courseCode,
      subjectTitle: course.title,
      units: course.units,
      mappedCourseId: course.id,
    };
  });

  return {
    rows,
    applied,
    replacedPlacements: [...replaced.values()],
  };
}

/**
 * Seat each offered course in its program plan. The program and year come from
 * the section code; the semester is the active term. One program has exactly
 * one plan, so there is nothing to guess between. Existing placements are
 * updated by the caller. Prerequisites, co-requisites, descriptions, and
 * instructor rosters are never written here.
 */
function planPlacements({ subjectRows, courses, programs, semester }) {
  const programById = new Map(
    programs.map((program) => [String(program.id).toUpperCase(), program]),
  );
  const groups = new Map();
  const skipped = [];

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
    const match = matchCourse(
      { code: row.subject, title: row.subjectTitle, id: row.mappedCourseId },
      courses,
    );
    if (!match.course) {
      skipped.push({
        code: row.subject,
        section: row.section ?? null,
        reason: `course_${match.reason ?? "not_found"}`,
      });
      continue;
    }
    const programId = program.id;
    const key = `${programId}|${match.course.id}`;
    const entry = groups.get(key) ?? {
      programId,
      courseId: match.course.id,
      yearLevel: new Set(),
    };
    entry.yearLevel.add(section.yearLevel);
    groups.set(key, entry);
  }

  return {
    placements: [...groups.values()].map((entry) => ({
      programId: entry.programId,
      courseId: entry.courseId,
      yearLevel: [...entry.yearLevel].sort((a, b) => a - b),
      semester,
    })),
    skipped,
  };
}

module.exports = {
  normalizeTitle,
  matchCourse,
  buildSubjectCatalog,
  planCourses,
  applyElectiveMappings,
  resolveInstructor,
  planRosterLinks,
  planClassComponents,
  planPlacements,
};
