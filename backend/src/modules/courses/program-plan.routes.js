const { Router } = require("express");
const {
  listProgramPlans,
  listPrograms,
  getProgramPlan,
  updateProgramPlan,
  getElectiveMappings,
  getElectiveCourseOptions,
  putElectiveMapping,
} = require("./program-plan.controller");
const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");

const router = Router();

// A program plan is the chair's own program document: instructors never write
// it. The one instructor read is the syllabus picker, so GET is open to
// INSTRUCTOR but its list narrows to programs that placed them. Dean's office
// (STAFF) reads the program list for its roster; ADMIN bypasses requireRole.
router
  .route("/")
  .get(requireRole(ROLES.PC, ROLES.INSTRUCTOR), listProgramPlans);

// Still open to STAFF — the dean's Faculty page reads the program list to scope its roster.
router
  .route("/programs")
  .get(requireRole(ROLES.STAFF, ROLES.PC), listPrograms);

router
  .route("/:id/elective-courses")
  .get(requireRole(ROLES.PC), getElectiveCourseOptions);

router
  .route("/:id/electives")
  .get(requireRole(ROLES.PC), getElectiveMappings)
  .put(requireRole(ROLES.PC), putElectiveMapping);

router
  .route("/:id")
  .get(requireRole(ROLES.PC), getProgramPlan)
  .put(requireRole(ROLES.PC), updateProgramPlan);

module.exports = router;
