"use strict";

// Seat courses in program plans and rewrite elective slots.

const { normalizeCode, parseSection } = require("../normalize");
const { matchCourse } = require("./course-plan");

// Rewrite a SIAS elective slot to the chair's mapped course for placement and
// roster planning. Catalog and class components keep the original rows.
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

// Seat each offered course in its program plan. Program and year come from the
// section code. The semester is the active term.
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
  applyElectiveMappings,
  planPlacements,
};
