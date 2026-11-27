const programPlanService = require("./program-plan.service");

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

module.exports = {
  listProgramPlans,
  listPrograms,
  getProgramPlan,
  updateProgramPlan,
};
