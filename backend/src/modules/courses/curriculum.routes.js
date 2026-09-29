const { Router } = require("express");
const {
  listCurricula,
  listPrograms,
  getCurriculumById,
  createCurriculum,
  updateCurriculum,
  deleteCurriculum,
} = require("./curriculum.controller");
const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");

const router = Router();

// Dean's office (STAFF) does not maintain curriculum records; ADMIN bypasses requireRole.
router
  .route("/")
  .get(requireRole(ROLES.PC, ROLES.INSTRUCTOR), listCurricula)
  .post(requireRole(ROLES.PC), createCurriculum);

// Still open to STAFF — the dean's Faculty page reads the program list to scope its roster.
router
  .route("/programs")
  .get(requireRole(ROLES.STAFF, ROLES.PC, ROLES.INSTRUCTOR), listPrograms);

router
  .route("/:id")
  .get(requireRole(ROLES.PC, ROLES.INSTRUCTOR), getCurriculumById)
  .put(requireRole(ROLES.PC), updateCurriculum)
  .delete(requireRole(ROLES.PC), deleteCurriculum);

module.exports = router;
