const curriculumService = require("./curriculum.service");

async function getCurriculumById(req, res, next) {
  try {
    const curriculum = await curriculumService.getCurriculumById(req.params.id, req.user);
    res.json(curriculum);
  } catch (err) {
    next(err);
  }
}

async function listPrograms(req, res, next) {
  try {
    const programs = await curriculumService.listPrograms(req.user);
    res.json(programs);
  } catch (err) {
    next(err);
  }
}

async function listCurricula(req, res, next) {
  try {
    const curricula = await curriculumService.listCurricula(req.user, req.query);
    res.json(curricula);
  } catch (err) {
    next(err);
  }
}

async function createCurriculum(req, res, next) {
  try {
    const curriculum = await curriculumService.createCurriculum(req.body, req.user);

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
      req.user,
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
    const curriculum = await curriculumService.deleteCurriculum(
      req.params.id,
      req.user,
    );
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
