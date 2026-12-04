"use strict";

const COURSE_BINDINGS = new Set([
  "course_title",
  "course_code",
  "course_description",
  "credit_units",
  "semester",
  "academic_year",
  "year_level",
  "degree_program",
]);

function isEmpty(value) {
  if (value === undefined || value === null) return true;
  if (typeof value !== "string") return false;
  return (
    value
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;|&#160;/gi, " ")
      .trim() === ""
  );
}

function metadataFor(syllabus, course, programCourse) {
  return {
    course_title: course?.title ?? "",
    course_code: course?.courseCode ?? "",
    course_description: programCourse?.courseDescription ?? "",
    credit_units: course?.units == null ? "" : String(course.units),
    semester: syllabus.semester ?? "",
    academic_year: syllabus.academicYear ?? "",
    year_level: syllabus.yearLevel == null ? "" : String(syllabus.yearLevel),
    degree_program: syllabus.program?.name ?? "",
  };
}

/**
 * Freeze bound course metadata fields into Syllabus.contents when empty.
 * Never overwrites existing non-empty values.
 */
async function freezeCourseMetadata(tx, syllabusId) {
  const syllabus = await tx.syllabus.findUnique({
    where: { id: syllabusId },
    select: {
      id: true,
      contents: true,
      academicYear: true,
      semester: true,
      yearLevel: true,
      courseId: true,
      programId: true,
      courses: {
        select: {
          title: true,
          courseCode: true,
          units: true,
        },
      },
      program: { select: { name: true } },
      template: { select: { structure: true } },
    },
  });
  if (!syllabus) return null;

  const programCourse = syllabus.programId
    ? await tx.programCourse.findFirst({
        where: { programId: syllabus.programId, courseId: syllabus.courseId },
        select: { courseDescription: true },
      })
    : null;

  const variables = Array.isArray(syllabus.template?.structure?.variables)
    ? syllabus.template.structure.variables
    : [];
  const metadata = metadataFor(syllabus, syllabus.courses, programCourse);
  const contents = { ...(syllabus.contents ?? {}) };
  let changed = false;

  for (const variable of variables) {
    if (!variable?.name || !COURSE_BINDINGS.has(variable.binding)) continue;
    if (!isEmpty(contents[variable.name])) continue;
    if (isEmpty(metadata[variable.binding])) continue;
    contents[variable.name] = metadata[variable.binding];
    changed = true;
  }

  if (!changed) return syllabus;
  return tx.syllabus.update({ where: { id: syllabusId }, data: { contents } });
}

module.exports = { freezeCourseMetadata, COURSE_BINDINGS };
