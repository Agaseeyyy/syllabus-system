const { Router } = require("express");
const templateController = require("./template.controller");
const uploadSingleTemplate = require("../../middlewares/file-uploads.middleware");
const requireRole = require("../../middlewares/requireRole");
const { ROLES } = require("../../constants/roles");

const router = Router();

// List (any authenticated role)
router
  .route("/")
  .get(requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC), templateController.list)
  .post(uploadSingleTemplate, requireRole(ROLES.STAFF), templateController.store);

// Single template operations
router
  .route("/:id")
  .get(requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC), templateController.getTemplateById)
  .put(uploadSingleTemplate, requireRole(ROLES.STAFF), templateController.store)
  .delete(requireRole(ROLES.STAFF), templateController.destroy);

// AI analysis and compile endpoints
router.route("/analyze").post(uploadSingleTemplate, templateController.analyze);
router.route("/:id/analyze").post(templateController.analyze);
router.route("/:id/compile").post(templateController.compile);

// Structure (admin only)
router
  .route("/:id/structure")
  .get(templateController.getStructureAndLockedFields)
  .patch(requireRole(ROLES.STAFF), templateController.configureStructure);

// Locked fields
router
  .route("/:id/locked-fields")
  .get(templateController.getLockedFields)
  .patch(requireRole(ROLES.STAFF), templateController.updateLockedFields);

// Tags
router.route("/:id/apply-tags").post(requireRole(ROLES.STAFF), templateController.applyTags);

// Export
router.route("/:id/export").post(templateController.exportSyllabus);

// Download
router.route("/:id/download").get(templateController.downloadTemplate);

module.exports = router;
