const { Router } = require("express");
const templateController = require("./template.controller");
const uploadSingleTemplate = require("../../shared/middlewares/upload");
const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");

const router = Router();

// List (any authenticated role)
router
  .route("/")
  .get(requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC), templateController.list)
  .post(uploadSingleTemplate, requireRole(ROLES.STAFF, ROLES.PC), templateController.store);

// Single template operations
router
  .route("/:id")
  .get(requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC), templateController.getTemplateById)
  .put(uploadSingleTemplate, requireRole(ROLES.STAFF, ROLES.PC), templateController.store)
  .delete(requireRole(ROLES.STAFF, ROLES.PC), templateController.destroy);

// AI analysis and compile endpoints
router
  .route("/analyze")
  .post(
    uploadSingleTemplate,
    requireRole(ROLES.STAFF, ROLES.PC),
    templateController.analyze,
  );
router
  .route("/:id/analyze")
  .post(requireRole(ROLES.STAFF, ROLES.PC), templateController.analyze);
router
  .route("/:id/compile")
  .post(requireRole(ROLES.STAFF, ROLES.PC), templateController.compile);

// Structure (STAFF and PC writes; STAFF/INSTRUCTOR/PC reads)
router
  .route("/:id/structure")
  .get(
    requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC),
    templateController.getStructureAndLockedFields,
  )
  .patch(requireRole(ROLES.STAFF, ROLES.PC), templateController.configureStructure);

// Default font (Dean Staff, Instructor, Program Chair)
router
  .route("/:id/font")
  .get(
    requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC),
    templateController.getTemplateFont,
  );

// Locked fields
router
  .route("/:id/locked-fields")
  .get(
    requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC),
    templateController.getLockedFields,
  )
  .patch(requireRole(ROLES.STAFF), templateController.updateLockedFields);

// Tags
router
  .route("/:id/apply-tags")
  .post(requireRole(ROLES.STAFF), templateController.applyTags);

// Preview (Dean Staff, Instructor, Program Chair)
router
  .route("/:id/preview")
  .get(
    requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC),
    templateController.previewTemplate,
  )
  .post(
    requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC),
    templateController.previewTemplate,
  );

// Sample preview (fills tags with locked defaults + sample text)
router
  .route("/:id/preview-sample")
  .post(
    requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC),
    templateController.previewSample,
  );

// Export (Dean Staff, Program Chair)
router
  .route("/:id/export")
  .post(
    requireRole(ROLES.STAFF, ROLES.PC),
    templateController.exportSyllabus,
  );

// Download
router
  .route("/:id/download")
  .get(
    requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC),
    templateController.downloadTemplate,
  );

module.exports = router;
