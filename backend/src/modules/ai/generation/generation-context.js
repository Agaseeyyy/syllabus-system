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

async function getSyllabusContext(syllabusId, options = {}) {
  const syllabus = await prisma.syllabus.findUnique({
    where: { id: syllabusId },
    select: {
      status: true, archived: true, academicYear: true, semester: true,
      standardsSnapshot: true, choiceSelections: true,
      yearLevel: true,
      selectedProgramOutcomes: true,
      contents: true,
      courseId: true,
      curriculumId: true,
      courses: { select: { title: true, courseCode: true, units: true, classes: true } },
      template: { select: { id: true, structure: true, lockedFields: true } },
    },
  });

  if (!syllabus) {
    throw new AppError("Syllabus not found", 404);
  }

  let courseDescription = "";
  let programs = [];
  let placementMetadata = null;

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
        courseDescription: true, prerequisites: true, corequisites: true, instructors: true,
        curriculum: {
          select: {
            program: { select: { name: true } },
          },
        },
      },
    });

    placementMetadata = curriculumCourse;
    if (!courseDescription) {
      courseDescription = curriculumCourse?.courseDescription ?? "";
    }
    programs = curriculumCourse?.curriculum?.program ? [curriculumCourse.curriculum.program] : [];
  }

  const standards = require("../../settings");
  let effectiveContents = { ...syllabus.contents, ...options.contents };
  let effectiveOutcomes = syllabus.selectedProgramOutcomes;
  let standardsRevision = syllabus.standardsSnapshot?.revision ?? null;
  if (standards.hasManagedFields(syllabus.template.structure)) {
    if (!syllabus.archived && ["DRAFT", "REVISION"].includes(syllabus.status)) {
      const context = await standards.creationContext({ courseId: syllabus.courseId, curriculumId: syllabus.curriculumId, templateId: syllabus.template.id, academicYear: syllabus.academicYear, semester: syllabus.semester });
      const resolved = standards.resolveStandardFields({
        contents: effectiveContents, structure: syllabus.template.structure, context, rowNamespace: syllabusId,
        selectedIds: syllabus.standardsSnapshot?.selectedProgramOutcomeIds ?? [],
        choiceSelections: syllabus.choiceSelections ?? {}, previousSnapshot: syllabus.standardsSnapshot,
        courseMetadata: { course: syllabus.courses, curriculum: { ...placementMetadata, program: programs[0] }, academicYear: syllabus.academicYear, semester: syllabus.semester },
      });
      if (resolved.snapshot.readiness.length) throw new AppError(resolved.snapshot.readiness.join(" "), 400);
      effectiveContents = resolved.contents;
      effectiveOutcomes = resolved.selectedProgramOutcomes;
      standardsRevision = context.revision;
      syllabus.template.lockedFields = { ...syllabus.template.lockedFields, ...resolved.snapshot.managedValues };
    } else if (syllabus.standardsSnapshot) {
      effectiveContents = standards.applySnapshot(effectiveContents, syllabus.template.structure, syllabus.standardsSnapshot);
      effectiveOutcomes = syllabus.standardsSnapshot.selectedProgramOutcomes;
      syllabus.template.lockedFields = { ...syllabus.template.lockedFields, ...syllabus.standardsSnapshot.managedValues };
    }
  }

  const { resolveTopicSdgs, getCourseSdgIds } = require("../../sdg");
  effectiveContents = resolveTopicSdgs(effectiveContents, syllabus.template.structure,
    getCourseSdgIds(syllabus.template.structure, syllabus.choiceSelections, effectiveContents), syllabusId).contents;
  const descriptionField = syllabus.template.structure.variables?.find(field => field.binding === "course_description");
  if (descriptionField && typeof effectiveContents[descriptionField.name] === "string") {
    courseDescription = effectiveContents[descriptionField.name];
  }
  return {
    course: syllabus.courses,
    template: syllabus.template,
    yearLevel: syllabus.yearLevel,
    programs,
    contents: effectiveContents,
    standardsRevision,
    effectiveCourseDescription: courseDescription,
    effectiveSelectedPO: effectiveOutcomes,
  };
}

module.exports = {
  getCourseContext,
  getSyllabusContext,
};
