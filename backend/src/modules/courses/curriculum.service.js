const { AppError } = require("../../shared/utils/AppError");
const { prisma } = require("../../shared/lib/db");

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
    };
  });
}

async function createCurriculum({ name, programId, courses }) {
  if (!name || typeof name !== "string" || !name.trim()) {
    throw new AppError("Curriculum name is required.", 400);
  }
  if (!programId) {
    throw new AppError("programId is required.", 400);
  }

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
        })),
      });
    }

    return curriculum;
  });
}

async function listCurricula() {
  return prisma.curriculum.findMany({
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

async function getCurriculumById(id) {
  const existing = await prisma.curriculum.findUnique({
    where: { id },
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
        },
      },
    },
  });

  if (!existing) {
    throw new AppError(`Curriculum not found: ${id}.`, 404);
  }

  return existing;
}

async function updateCurriculum(id, { name, programId, courses }) {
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
        })),
      });
    }

    return tx.curriculum.update({
      where: { id },
      data: { name: name.trim(), programId },
    });
  });
}

async function deleteCurriculum(id) {
  const joinCount = await prisma.curriculumCourse.count({
    where: { curriculumId: id },
  });

  if (joinCount > 0) {
    throw new AppError(
      "Cannot delete a curriculum with assigned courses. Remove the courses from this curriculum first.",
      409,
    );
  }

  const existing = await prisma.curriculum.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError(`Curriculum not found: ${id}.`, 404);
  }

  return prisma.curriculum.delete({ where: { id } });
}

async function listPrograms() {
  return prisma.program.findMany({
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
