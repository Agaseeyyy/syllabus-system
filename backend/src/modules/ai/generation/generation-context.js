"use strict";

// Fetches the course/syllabus context a generation needs: the course row,
// the active template, the effective course description, and the selected
// program outcomes. DB access only — no prompt or LLM concerns.

const { prisma, Prisma } = require("../../../shared/lib/db");
const { AppError } = require("../../../shared/utils/AppError");

async function doesCourseExist(courseId) {
  return await prisma.courses.findUnique({
    where: { id: courseId },
    select: { title: true, courseCode: true },
  });
}

async function getCourseContext({ courseId, courseDescription, yearLevel, selectedPO }) {
  const course = await doesCourseExist(courseId);

  // Only templates with a parsed structure can drive generation. A
  // structure-less upload (failed/extract-never-ran template) must not be
  // silently picked and crash generation later with a confusing schema error.
  const template = await prisma.template.findFirst({
    where: { status: "active", structure: { not: null } },
    select: { structure: true, lockedFields: true },
  });

  return {
    course,
    template,
    yearLevel,
    programs: [],
    effectiveCourseDescription: courseDescription,
    effectiveSelectedPO: selectedPO,
  };
}

async function getSyllabusContext(syllabusId) {
  const syllabus = await prisma.syllabus.findUnique({
    where: { id: syllabusId },
    select: {
      yearLevel: true,
      selectedProgramOutcomes: true,
      contents: true,
      courseId: true,
      curriculumId: true,
      courses: { select: { title: true, courseCode: true } },
      template: { select: { structure: true, lockedFields: true } },
    },
  });

  if (!syllabus) {
    throw new AppError("Syllabus not found", 404);
  }

  let courseDescription = "";
  let programs = [];

  if (syllabus.courseId) {
    // Description lives in the syllabus contents JSON under any of several
    // historical key spellings — read them all in one query.
    const [contentDescription] = await prisma.$queryRaw(
      Prisma.sql`
        SELECT
          contents->>'description' AS "description",
          contents->>'courseDescription' AS "courseDescription",
          contents->>'course_description' AS "course_description",
          contents->>'overview' AS "overview",
          contents->>'courseoverview' AS "courseoverview"
        FROM syllabus
        WHERE id = ${syllabusId}
      `,
    );

    courseDescription = [
      contentDescription?.description,
      contentDescription?.courseDescription,
      contentDescription?.course_description,
      contentDescription?.overview,
      contentDescription?.courseoverview,
    ].find((value) => typeof value === "string" && value.trim().length > 0) ?? "";
  }

  if (syllabus.curriculumId && syllabus.courseId) {
    const curriculumCourse = await prisma.curriculumCourse.findUnique({
      where: {
        curriculumId_courseId: {
          curriculumId: syllabus.curriculumId,
          courseId: syllabus.courseId,
        },
      },
      select: {
        courseDescription: true,
        curriculum: {
          select: {
            program: { select: { name: true } },
          },
        },
      },
    });

    if (!courseDescription) {
      courseDescription = curriculumCourse?.courseDescription ?? "";
    }
    programs = curriculumCourse?.curriculum?.program ? [curriculumCourse.curriculum.program] : [];
  }

  return {
    course: syllabus.courses,
    template: syllabus.template,
    yearLevel: syllabus.yearLevel,
    programs,
    contents: syllabus.contents,
    effectiveCourseDescription: courseDescription,
    effectiveSelectedPO: syllabus.selectedProgramOutcomes,
  };
}

module.exports = {
  getCourseContext,
  getSyllabusContext,
};
