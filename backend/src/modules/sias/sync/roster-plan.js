"use strict";

// Add-only roster links and instructor matching.

const {
  normalizeCode,
  nameKey,
  firstLastKey,
  parseSection,
} = require("../normalize");
const { matchCourse } = require("./course-plan");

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

// Add-only roster links. Link only when the row names a known user, course,
// and placement. Manual instructors on the placement survive.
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
  // Every SIAS name on a placement, including instructors with no app account.
  // History captions use this. The live roster links only users.
  const instructorsByPlacement = new Map();
  const unmatchedInstructors = new Map();
  const unmatchedSubjects = new Map();
  let unrecognizedRows = 0;

  for (const rawRow of subjectRows) {
    // The legacy row reader names this field `instructor`. Accept both shapes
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

module.exports = { planRosterLinks };
