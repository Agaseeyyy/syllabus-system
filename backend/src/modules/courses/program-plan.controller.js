const programPlanService = require("./program-plan.service");
const electiveMappingService = require("./elective-mapping.service");

async function getProgramPlan(req, res, next) {
  try {
    res.json(await programPlanService.getProgramPlan(req.params.id, req.user));
  } catch (err) {
    next(err);
  }
}

async function listPrograms(req, res, next) {
  try {
    res.json(await programPlanService.listPrograms(req.user));
  } catch (err) {
    next(err);
  }
}

async function listProgramPlans(req, res, next) {
  try {
    res.json(await programPlanService.listProgramPlans(req.user, req.query));
  } catch (err) {
    next(err);
  }
}

async function updateProgramPlan(req, res, next) {
  try {
    const program = await programPlanService.updateProgramPlan(
      req.params.id,
      req.body,
      req.user,
    );
    res.json({
      message: "Program plan updated successfully",
      resource: program,
    });
  } catch (err) {
    next(err);
  }
}

async function getElectiveMappings(req, res, next) {
  try {
    res.json(
      await electiveMappingService.listElectiveMappings(
        req.params.id,
        req.user,
      ),
    );
  } catch (err) {
    next(err);
  }
}

async function getElectiveCourseOptions(req, res, next) {
  try {
    const courses = await electiveMappingService.listElectiveCourseOptions(
      req.params.id,
      req.user,
    );
    res.json({ courses });
  } catch (err) {
    next(err);
  }
}

async function putElectiveMapping(req, res, next) {
  try {
    const resource = await electiveMappingService.saveElectiveMapping(
      {
        programId: req.params.id,
        siasCode: req.body?.siasCode,
        courseId: req.body?.courseId,
      },
      req.user,
    );
    res.json({ message: "Elective mapping saved", resource });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listProgramPlans,
  listPrograms,
  getProgramPlan,
  updateProgramPlan,
  getElectiveMappings,
  getElectiveCourseOptions,
  putElectiveMapping,
};
