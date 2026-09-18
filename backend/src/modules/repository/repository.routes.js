const { Router } = require("express");
const repositoryController = require("./repository.controller");
const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");

const router = Router();

// List and archive — readable by all
router
  .route("/")
  .get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF), repositoryController.list)
  .patch(requireRole(ROLES.INSTRUCTOR, ROLES.STAFF, ROLES.PC), repositoryController.addToArchive);

router.route("/facets").get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF), repositoryController.facets);

// Only term changers need the preview count; narrower gate than the base GET.
router
  .route("/term-count")
  .get(requireRole(ROLES.ADMIN, ROLES.STAFF), repositoryController.termCount);

router
  .route("/:id")
  .get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF), repositoryController.findById)
  .delete(requireRole(ROLES.INSTRUCTOR, ROLES.STAFF, ROLES.PC), repositoryController.destroy);

router.route("/:id/preview").get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF), repositoryController.preview);

router.route("/:id/export").get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF), repositoryController.exportRepository);

module.exports = router;
