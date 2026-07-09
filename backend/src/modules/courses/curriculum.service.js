const { AppError } = require("../../utils/app-error.utils");
const { prisma } = require("../../config/db");

async function createCurriculum({ name }) {
  if (!name || typeof name !== "string" || !name.trim()) {
    throw new AppError("Curriculum name is required", 400);
  }

  return prisma.curriculum.create({
    data: { name: name.trim() },
  });
}

async function listCurricula() {
  return prisma.curriculum.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      createdAt: true,
      updatedAt: true,
      _count: {
        select: { courses: true },
      },
    },
  });
}

async function updateCurriculum(id, { name }) {
  if (!name || typeof name !== "string" || !name.trim()) {
    throw new AppError("Curriculum name is required", 400);
  }

  const existing = await prisma.curriculum.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError(`Curriculum not found: ${id}`, 404);
  }

  return prisma.curriculum.update({
    where: { id },
    data: { name: name.trim() },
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
    throw new AppError(`Curriculum not found: ${id}`, 404);
  }

  return prisma.curriculum.delete({ where: { id } });
}

module.exports = {
  createCurriculum,
  listCurricula,
  updateCurriculum,
  deleteCurriculum,
};
