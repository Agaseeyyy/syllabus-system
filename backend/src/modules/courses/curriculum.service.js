const { AppError } = require("../../shared/utils/AppError");
const { prisma } = require("../../shared/lib/db");
const {
  getUserProgramScope,
  curriculumScopeFilter,
  programScopeFilter,
  assertCanWriteProgram,
} = require("../../shared/lib/program-scope");

function normalizeCurriculumCourses(courses) {
  if (!Array.isArray(courses)) return [];

  return courses.map((entry, index) => {
    if (!entry.courseId) {
      throw new AppError(`courses[${index}].courseId is required.`, 400);
    }
    if (!entry.semester) {
      throw new AppError(`courses[${index}].semester is required.`, 400);
    }

    const yearLevel = Array.isArray(entry.yearLevel)
      ? entry.yearLevel
      : entry.yearLevel !== undefined && entry.yearLevel !== null
        ? [Number(entry.yearLevel)]
        : [];

    if (yearLevel.length === 0) {
      throw new AppError(
        `courses[${index}].yearLevel must include at least one value.`,
        400,
      );
    }

    return {
      courseId: entry.courseId,
      yearLevel: yearLevel.map((n) => Number(n)),
      semester: String(entry.semester),
      courseDescription: entry.courseDescription || null,
      prerequisites: entry.prerequisites || null,
      corequisites: entry.corequisites || null,
    };
  });
}

async function createCurriculum({ name, programId, courses }, actor) {
  if (!name || typeof name !== "string" || !name.trim()) {
    throw new AppError("Curriculum name is required.", 400);
  }
  if (!programId) {
    throw new AppError("programId is required.", 400);
  }
  await assertCanWriteProgram({ actor, programId });

  const normalizedCourses = normalizeCurriculumCourses(courses);

  return prisma.$transaction(async (tx) => {
    const curriculum = await tx.curriculum.create({
      data: { name: name.trim(), programId },
    });

    if (normalizedCourses.length > 0) {
      await tx.curriculumCourse.createMany({
        data: normalizedCourses.map((entry) => ({
          curriculumId: curriculum.id,
          courseId: entry.courseId,
          yearLevel: entry.yearLevel,
          semester: entry.semester,
          courseDescription: entry.courseDescription,
          prerequisites: entry.prerequisites,
          corequisites: entry.corequisites,
        })),
      });
    }

    return curriculum;
  });
}

async function listCurricula(actor) {
  // A curriculum belongs to exactly one program, so an unscoped list shows a
  // Program Chair or dean staff every program's structure. Their review,
  // faculty and syllabus screens are all program-scoped; this is the one list
  // that was not, and the courses UI builds its placement picker from it.
  // An unassigned reviewer sees nothing, matching every other scoped list.
  const where = curriculumScopeFilter(await getUserProgramScope(actor)) || {};

  return prisma.curriculum.findMany({
    where,
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      programId: true,
      program: { select: { id: true, name: true } },
      createdAt: true,
      updatedAt: true,
      _count: {
        select: { courses: true },
      },
    },
  });
}

async function getCurriculumById(id, actor) {
  // Same reach as the list, so opening a curriculum by id cannot recover a row
  // the caller's own list already hides. A curriculum outside the caller's
  // program reads as missing rather than forbidden, which keeps the endpoint
  // from confirming that another program has one.
  const where = {
    id,
    ...(curriculumScopeFilter(await getUserProgramScope(actor)) || {}),
  };
  const existing = await prisma.curriculum.findFirst({
    where,
    select: {
      id: true,
      name: true,
      programId: true,
      program: { select: { id: true, name: true } },
      courses: {
        select: {
          id: true,
          courseId: true,
          yearLevel: true,
          semester: true,
          courseDescription: true,
          prerequisites: true,
          corequisites: true,
        },
      },
    },
  });

  if (!existing) {
    throw new AppError(`Curriculum not found: ${id}.`, 404);
  }

  return existing;
}

async function updateCurriculum(id, { name, programId, courses }, actor) {
  if (!name || typeof name !== "string" || !name.trim()) {
    throw new AppError("Curriculum name is required.", 400);
  }
  if (!programId) {
    throw new AppError("programId is required.", 400);
  }

  const existing = await prisma.curriculum.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError(`Curriculum not found: ${id}.`, 404);
  }

  // Both ends: the row being edited has to belong to the caller's program, and
  // so does the one it is being attached to. Checking only the submitted
  // programId would let a chair rewrite another program's curriculum by posting
  // their own id with its identifier, or hand a curriculum away.
  await assertCanWriteProgram({ actor, programId: existing.programId });
  await assertCanWriteProgram({ actor, programId });

  const normalizedCourses = normalizeCurriculumCourses(courses);

  return prisma.$transaction(async (tx) => {
    await tx.curriculumCourse.deleteMany({ where: { curriculumId: id } });

    if (normalizedCourses.length > 0) {
      await tx.curriculumCourse.createMany({
        data: normalizedCourses.map((entry) => ({
          curriculumId: id,
          courseId: entry.courseId,
          yearLevel: entry.yearLevel,
          semester: entry.semester,
          courseDescription: entry.courseDescription,
          prerequisites: entry.prerequisites,
          corequisites: entry.corequisites,
        })),
      });
    }

    return tx.curriculum.update({
      where: { id },
      data: { name: name.trim(), programId },
    });
  });
}

async function deleteCurriculum(id, actor) {
  const existing = await prisma.curriculum.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError(`Curriculum not found: ${id}.`, 404);
  }
  await assertCanWriteProgram({ actor, programId: existing.programId });

  const joinCount = await prisma.curriculumCourse.count({
    where: { curriculumId: id },
  });

  if (joinCount > 0) {
    throw new AppError(
      "Cannot delete a curriculum with assigned courses. Remove the courses from this curriculum first.",
      409,
    );
  }

  return prisma.curriculum.delete({ where: { id } });
}

async function listPrograms(actor) {
  // Feeds the same page's program select, so it has to offer exactly the
  // programs the caller may create a curriculum for.
  const where = programScopeFilter(await getUserProgramScope(actor)) || {};

  return prisma.program.findMany({
    where,
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

module.exports = {
  listPrograms,
  createCurriculum,
  listCurricula,
  getCurriculumById,
  updateCurriculum,
  deleteCurriculum,
};
