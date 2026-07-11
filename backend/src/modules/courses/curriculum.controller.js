const curriculumService = require("./curriculum.service");
const { prisma } = require("../../config/db");

async function getCurriculumById(req, res, next) {
  try {
    const curriculum = await curriculumService.getCurriculumById(req.params.id);
    res.json(curriculum);
  } catch (err) {
    next(err);
  }
}

async function listPrograms(req, res, next) {
  try {
    const programs = await prisma.program.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
    res.json(programs);
  } catch (err) {
    next(err);
  }
}

async function listCurricula(req, res, next) {
  try {
    const curricula = await curriculumService.listCurricula();
    res.json(curricula);
  } catch (err) {
    next(err);
  }
}

async function createCurriculum(req, res, next) {
  try {
    const curriculum = await curriculumService.createCurriculum(req.body);
    res.status(201).json({
      message: "Curriculum created successfully",
      resource: curriculum,
    });
  } catch (err) {
    next(err);
  }
}

async function updateCurriculum(req, res, next) {
  try {
    const curriculum = await curriculumService.updateCurriculum(
      req.params.id,
      req.body,
    );
    res.json({
      message: "Curriculum updated successfully",
      resource: curriculum,
    });
  } catch (err) {
    next(err);
  }
}

async function deleteCurriculum(req, res, next) {
  try {
    const curriculum = await curriculumService.deleteCurriculum(req.params.id);
    res.json({
      message: "Curriculum deleted successfully",
      resource: curriculum,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listCurricula,
  listPrograms,
  getCurriculumById,
  createCurriculum,
  updateCurriculum,
  deleteCurriculum,
};
