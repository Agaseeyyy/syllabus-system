const { Router } = require("express");
const {
  listCurricula,
  listPrograms,
  getCurriculumById,
  createCurriculum,
  updateCurriculum,
  deleteCurriculum,
  approveCurriculum,
} = require("./curriculum.controller");
const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");

const router = Router();

// Dean's office (STAFF) does not maintain curriculum records; ADMIN bypasses requireRole.
router
  .route("/")
  .get(requireRole(ROLES.PC, ROLES.INSTRUCTOR), listCurricula)
  .post(requireRole(ROLES.PC, ROLES.INSTRUCTOR), createCurriculum);

// Still open to STAFF — the dean's Faculty page reads the program list to scope its roster.
router
  .route("/programs")
  .get(requireRole(ROLES.STAFF, ROLES.PC, ROLES.INSTRUCTOR), listPrograms);

router
  .route("/:id")
  .get(requireRole(ROLES.PC, ROLES.INSTRUCTOR), getCurriculumById)
  .put(requireRole(ROLES.PC, ROLES.INSTRUCTOR), updateCurriculum)
  // Delete stays PC/admin, matching course delete. An instructor reaches it
  // only to withdraw their own pending curriculum; the service gates the rest.
  .delete(requireRole(ROLES.PC, ROLES.INSTRUCTOR), deleteCurriculum);

// Approval is the chair's decision alone; ADMIN bypasses requireRole.
router.post("/:id/approve", requireRole(ROLES.PC), approveCurriculum);

module.exports = router;
