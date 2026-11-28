"use strict";

const { AppError } = require("../../shared/utils/AppError");
const { prisma } = require("../../shared/lib/db");
const { assertCanWriteProgram } = require("../../shared/lib/program-scope");

// Settings store "1st Semester", not the SIAS period code. The mapping is
// term-scoped, so it uses the same code the sync writes to the snapshot.
const SEMESTER_CODE = {
  "1st Semester": "1",
  "2nd Semester": "2",
  Summer: "3",
};

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

function currentTerm(settings) {
  const match = /^(\d{4})-(\d{4})$/.exec(text(settings?.academicYear));
  const semesterCode = SEMESTER_CODE[text(settings?.semester)];
  if (!match || !semesterCode) return null;

  return {
    periodCode: `${match[1].slice(2)}-${semesterCode}`,
    academicYear: `${match[1]}-${match[2]}`,
    semester: text(settings.semester),
  };
}

async function getCurrentTerm(prismaClient = prisma) {
  const settings = await prismaClient.systemSettings.findUnique({
    where: { id: "default" },
    select: { academicYear: true, semester: true },
  });
  const term = currentTerm(settings);
  if (!term) {
    throw new AppError(
      "Set the active academic year and semester in Settings before mapping electives.",
      400,
    );
  }
  return term;
}

/** "elect 1b " and "ELECT 1B" are the same slot. */
function canonicalCode(value) {
  return text(value).replace(/\s+/g, " ").toUpperCase();
}

async function assertProgram(programId, actor) {
  const id = text(programId);
  if (!id) throw new AppError("Program is required.", 400);
  await assertCanWriteProgram({ actor, programId: id });
  return id;
}

/**
 * The term's mappings. A slot disappears from the program plan once a sync
 * places the mapped course, so the dialog reads this list even when no generic
 * elective remains in the plan.
 */
async function listElectiveMappings(programId, actor) {
  const id = await assertProgram(programId, actor);
  const term = await getCurrentTerm();

  const mappings = await prisma.electiveMapping.findMany({
    where: { programId: id, periodCode: term.periodCode },
    orderBy: { siasCode: "asc" },
    select: {
      siasCode: true,
      courseId: true,
      course: { select: { courseCode: true, title: true } },
    },
  });

  return {
    ...term,
    mappings: mappings.map((mapping) => ({
      siasCode: mapping.siasCode,
      courseId: mapping.courseId,
      courseCode: mapping.course.courseCode,
      title: mapping.course.title,
    })),
  };
}

/**
 * Every catalog course, for the mapping picker. The PC course list is scoped
 * to courses placed in the program, so a course that lost its placement (for
 * example a manual one removed by a sync) would otherwise be unselectable —
 * exactly the course the chair needs to map a slot to.
 */
async function listElectiveCourseOptions(programId, actor) {
  await assertProgram(programId, actor);

  return prisma.courses.findMany({
    select: { id: true, courseCode: true, title: true, siasCourseCode: true },
    orderBy: { courseCode: "asc" },
  });
}

/**
 * Upsert one slot for the current term. A null courseId removes the mapping,
 * which makes the next sync place the generic elective again.
 */
async function saveElectiveMapping({ programId, siasCode, courseId }, actor) {
  const id = await assertProgram(programId, actor);
  const term = await getCurrentTerm();
  const code = canonicalCode(siasCode);
  if (!code) throw new AppError("Elective code is required.", 400);

  if (!text(courseId)) {
    const removed = await prisma.electiveMapping.deleteMany({
      where: { programId: id, periodCode: term.periodCode, siasCode: code },
    });
    return { ...term, removed: removed.count, mapping: null };
  }

  const course = await prisma.courses.findUnique({
    where: { id: text(courseId) },
    select: { id: true, courseCode: true, title: true },
  });
  if (!course) throw new AppError("Course not found.", 404);

  const mapping = await prisma.electiveMapping.upsert({
    where: {
      programId_periodCode_siasCode: {
        programId: id,
        periodCode: term.periodCode,
        siasCode: code,
      },
    },
    update: { courseId: course.id },
    create: {
      programId: id,
      periodCode: term.periodCode,
      siasCode: code,
      courseId: course.id,
    },
    select: { siasCode: true, courseId: true },
  });

  return {
    ...term,
    mapping: {
      ...mapping,
      courseCode: course.courseCode,
      title: course.title,
    },
  };
}

module.exports = {
  listElectiveMappings,
  listElectiveCourseOptions,
  saveElectiveMapping,
  currentTerm,
  canonicalCode,
};
