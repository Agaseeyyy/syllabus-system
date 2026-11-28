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

/** Slot matching ignores punctuation too: "ELECT-1B" and "ELECT 1B" agree. */
function slotKey(value) {
  return text(value).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

async function findSlotPlacement(client, { programId, siasCode }) {
  const key = slotKey(siasCode);
  if (!key) return null;

  // Only the program's current placements can be swapped. Matching inside the
  // program prevents a same-named slot in another program from being touched.
  const placements = await client.programCourse.findMany({
    where: { programId },
    select: {
      courseId: true,
      course: { select: { courseCode: true, siasCourseCode: true } },
    },
  });

  return (
    placements.find(
      ({ course }) =>
        slotKey(course.siasCourseCode) === key ||
        slotKey(course.courseCode) === key,
    ) ?? null
  );
}

/**
 * Mapping is the chair saying "this slot is this course now". Swap the generic
 * placement immediately so the course load, roster, and syllabus pickers use
 * the real course instead of waiting for the next sync. The sync still owns
 * the final reconciliation.
 */
async function promoteMappedPlacement(tx, { programId, siasCode, courseId }) {
  const slot = await findSlotPlacement(tx, { programId, siasCode });
  if (!slot || slot.courseId === courseId) return;

  const slotPlacement = await tx.programCourse.findUnique({
    where: { programId_courseId: { programId, courseId: slot.courseId } },
    select: {
      yearLevel: true,
      semester: true,
      courseDescription: true,
      prerequisites: true,
      corequisites: true,
      instructors: { select: { id: true } },
    },
  });
  if (!slotPlacement) return;

  const instructors = slotPlacement.instructors.map(({ id }) => ({ id }));
  await tx.programCourse.upsert({
    where: { programId_courseId: { programId, courseId } },
    update: {
      yearLevel: slotPlacement.yearLevel,
      semester: slotPlacement.semester,
      ...(instructors.length > 0 ? { instructors: { connect: instructors } } : {}),
    },
    create: {
      programId,
      courseId,
      yearLevel: slotPlacement.yearLevel,
      semester: slotPlacement.semester,
      courseDescription: slotPlacement.courseDescription,
      prerequisites: slotPlacement.prerequisites,
      corequisites: slotPlacement.corequisites,
      ...(instructors.length > 0 ? { instructors: { connect: instructors } } : {}),
    },
  });

  await tx.programCourse.delete({
    where: { programId_courseId: { programId, courseId: slot.courseId } },
  });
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

  // The mapped course belongs to the program catalog even before the next
  // sync places it. The placement swap makes the mapping effective now, so the
  // course load and syllabus creation list stop offering the generic slot.
  const mapping = await prisma.$transaction(async (tx) => {
    await tx.programCourseCatalog.createMany({
      data: [{ programId: id, courseId: course.id }],
      skipDuplicates: true,
    });

    const saved = await tx.electiveMapping.upsert({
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

    await promoteMappedPlacement(tx, {
      programId: id,
      siasCode: code,
      courseId: course.id,
    });

    return saved;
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
  saveElectiveMapping,
  currentTerm,
  canonicalCode,
};
