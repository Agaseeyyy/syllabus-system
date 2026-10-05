const curriculumService = require("./curriculum.service");
const {
  notifyApprovalPending,
  notifyApprovalDecided,
} = require("../notifications");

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

    // Fire-and-forget: an instructor's curriculum awaits a chair's review. The
    // dispatcher resolves the program from the curriculum itself and never
    // throws into this request.
    if (curriculum.status === "PENDING") {
      notifyApprovalPending({
        kind: "curriculum",
        actorUserId: req.user.id,
        entityLabel: curriculum.name,
        curriculumId: curriculum.id,
        entityId: curriculum.id,
      });
    }

    res.status(201).json({
      message: "Curriculum created successfully",
      resource: curriculum,
    });
  } catch (err) {
    next(err);
  }
}

async function approveCurriculum(req, res, next) {
  try {
    const result = await curriculumService.approveCurriculum({
      curriculumId: req.params.id,
    });

    // Only the request that actually flipped the row notifies the creator, so
    // two chairs approving at once cannot deliver the news twice.
    if (result.approved) {
      notifyApprovalDecided({
        kind: "curriculum",
        actorUserId: req.user.id,
        creatorUserId: result.curriculum.createdById,
        entityLabel: result.curriculum.name,
        entityId: result.curriculum.id,
      });
    }

    res.json({
      message: "Curriculum approved successfully",
      resource: result.curriculum,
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
  approveCurriculum,
  deleteCurriculum,
};
