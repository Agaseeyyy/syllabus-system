const { Router } = require("express");
const repositoryController = require("./repository.controller");
const requireRole = require("../../shared/lib/middlewares/requireRole");
const { ROLES } = require("../../shared/lib/constants/roles");

const router = Router();

// List and archive — readable by all
router
  .route("/")
  .get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF), repositoryController.list)
  .patch(requireRole(ROLES.STAFF, ROLES.PC), repositoryController.addToArchive);

router
  .route("/:id")
  .get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF), repositoryController.findById)
  .delete(requireRole(ROLES.STAFF, ROLES.PC), repositoryController.destroy);

router.route("/:id/preview").get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF), repositoryController.preview);

router.route("/:id/export").get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF), repositoryController.exportRepository);

module.exports = router;
