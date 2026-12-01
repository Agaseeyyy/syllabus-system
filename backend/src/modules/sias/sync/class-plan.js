"use strict";

// Write LEC/LAB contact hours when all sections agree.

const { matchCourse, toNumber } = require("./course-plan");

function contactHours(value) {
  const number = toNumber(value);
  return number !== null && number > 0 ? Math.round(number) : 0;
}

// Use contact hours, not units. Write a course only when all sections agree.
// Conflicts are reported and left untouched.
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

module.exports = { planClassComponents };
