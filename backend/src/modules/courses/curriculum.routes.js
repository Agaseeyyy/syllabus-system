const { Router } = require("express");
const {
  listCurricula,
  listPrograms,
  getCurriculumById,
  createCurriculum,
  updateCurriculum,
  deleteCurriculum,
} = require("./curriculum.controller");
const requireRole = require("../../shared/lib/middlewares/requireRole");
const { ROLES } = require("../../shared/lib/constants/roles");

const router = Router();

router
  .route("/")
  .get(requireRole(ROLES.STAFF, ROLES.PC, ROLES.INSTRUCTOR), listCurricula)
  .post(requireRole(ROLES.STAFF, ROLES.PC), createCurriculum);

router
  .route("/programs")
  .get(requireRole(ROLES.STAFF, ROLES.PC, ROLES.INSTRUCTOR), listPrograms);

router
  .route("/:id")
  .get(requireRole(ROLES.STAFF, ROLES.PC, ROLES.INSTRUCTOR), getCurriculumById)
  .put(requireRole(ROLES.STAFF, ROLES.PC), updateCurriculum)
  .delete(requireRole(ROLES.STAFF, ROLES.PC), deleteCurriculum);

module.exports = router;
