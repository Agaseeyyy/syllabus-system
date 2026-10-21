const { Router } = require("express");
const settingsController = require("./settings.controller");
const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");

const router = Router();
const standards = require("./standards.controller");
const readers = requireRole(ROLES.ADMIN, ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC);

router.get("/programs", readers, standards.listPrograms);
router.route("/programs/:programId/syllabus")
  .get(readers, standards.getProgramSettings)
  .patch(requireRole(ROLES.ADMIN, ROLES.STAFF, ROLES.PC), standards.updateProgramSettings);
router.route("/choice-catalogs")
  .get(readers, standards.listChoiceCatalogs)
  .post(requireRole(ROLES.ADMIN, ROLES.STAFF, ROLES.PC), standards.saveChoiceCatalog);
router.patch("/choice-catalogs/:id", requireRole(ROLES.ADMIN, ROLES.STAFF, ROLES.PC), standards.saveChoiceCatalog);
router.route("/course-outcomes")
  .get(requireRole(ROLES.ADMIN, ROLES.STAFF, ROLES.PC), standards.listCourseOutcomeCatalogs)
  .put(requireRole(ROLES.PC), standards.saveCourseOutcomeCatalog);

router
  .route("/")
  .get(requireRole(ROLES.ADMIN, ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC), settingsController.getSettings)
  .patch(requireRole(ROLES.ADMIN, ROLES.STAFF), settingsController.updateSettings);

module.exports = router;
