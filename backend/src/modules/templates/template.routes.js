const { Router } = require("express");
const templateController = require("./template.controller");
const uploadSingleTemplate = require("../../shared/middlewares/upload");
const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");

const router = Router();

// List (any authenticated role)
router
  .route("/")
  .get(requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC, ROLES.ADMIN), templateController.list)
  .post(uploadSingleTemplate, requireRole(ROLES.STAFF, ROLES.PC, ROLES.ADMIN), templateController.store);

// Single template operations
router
  .route("/:id")
  .get(requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC, ROLES.ADMIN), templateController.getTemplateById)
  .put(uploadSingleTemplate, requireRole(ROLES.STAFF, ROLES.PC, ROLES.ADMIN), templateController.store)
  .delete(requireRole(ROLES.STAFF, ROLES.PC, ROLES.ADMIN), templateController.destroy);

// AI analysis and compile endpoints
router
  .route("/analyze")
  .post(
    uploadSingleTemplate,
    requireRole(ROLES.STAFF, ROLES.PC, ROLES.ADMIN),
    templateController.analyze,
  );
router
  .route("/:id/analyze")
  .post(requireRole(ROLES.STAFF, ROLES.PC, ROLES.ADMIN), templateController.analyze);
router
  .route("/spot-classify")
  .post(requireRole(ROLES.STAFF, ROLES.PC, ROLES.ADMIN), templateController.spotClassify);
router
  .route("/:id/spot-classify")
  .post(requireRole(ROLES.STAFF, ROLES.PC, ROLES.ADMIN), templateController.spotClassify);
router
  .route("/:id/compile")
  .post(requireRole(ROLES.STAFF, ROLES.PC, ROLES.ADMIN), templateController.compile);

// Layout normalization report + auto-fix (OnlyOffice renderer contract)
router
  .route("/:id/layout-report")
  .get(requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC, ROLES.ADMIN), templateController.getLayoutReport);
router
  .route("/:id/fix-layout")
  .post(requireRole(ROLES.STAFF, ROLES.PC, ROLES.ADMIN), templateController.fixLayout);

// Structure (STAFF and PC writes; STAFF/INSTRUCTOR/PC reads)
router
  .route("/:id/structure")
  .get(
    requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC, ROLES.ADMIN),
    templateController.getStructureAndLockedFields,
  )
  .patch(requireRole(ROLES.STAFF, ROLES.PC, ROLES.ADMIN), templateController.configureStructure);

// Default font (Dean Staff, Instructor, Program Chair)
router
  .route("/:id/font")
  .get(
    requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC, ROLES.ADMIN),
    templateController.getTemplateFont,
  );

// Locked fields
router
  .route("/:id/locked-fields")
  .get(
    requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC, ROLES.ADMIN),
    templateController.getLockedFields,
  )
  .patch(requireRole(ROLES.STAFF), templateController.updateLockedFields);

// Preview (Dean Staff, Instructor, Program Chair)
router
  .route("/:id/preview")
  .get(
    requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC, ROLES.ADMIN),
    templateController.previewTemplate,
  )
  .post(
    requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC, ROLES.ADMIN),
    templateController.previewTemplate,
  );

// Sample preview (fills tags with locked defaults + sample text)
router
  .route("/:id/preview-sample")
  .post(
    requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC, ROLES.ADMIN),
    templateController.previewSample,
  );

// Export (Dean Staff, Program Chair)
router
  .route("/:id/export")
  .post(
    requireRole(ROLES.STAFF, ROLES.PC, ROLES.ADMIN),
    templateController.exportSyllabus,
  );

// Download
router
  .route("/:id/download")
  .get(
    requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC, ROLES.ADMIN),
    templateController.downloadTemplate,
  );

module.exports = router;
