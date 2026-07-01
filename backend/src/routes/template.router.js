const { Router } = require("express");
const upload = require("../middlewares/file-uploads.middleware");
const templateController = require("../controllers/template.controller");
const uploadSingleTemplate = require("../middlewares/file-uploads.middleware");

const router = Router();

// AI analysis endpoint (must be before /:id routes)
router
  .route("/analyze")
  .post(uploadSingleTemplate, templateController.analyze);

router
  .route("/")
  .get(templateController.list)
  .post(uploadSingleTemplate, templateController.store);

router
  .route("/:id")
  .get(templateController.getTemplateById)
  .put(uploadSingleTemplate, templateController.store)
  .delete(templateController.destroy);

router.route("/:id/analyze").post(templateController.analyze);
router.route("/:id/compile").post(templateController.compile);

// Admin: configure which fields are locked + their initial stored values
router
  .route("/:id/structure")
  .get(templateController.getStructureAndLockedFields)
  .patch(templateController.configureStructure);

// Admin: update locked field values without touching the structure config
router
  .route("/:id/locked-fields")
  .get(templateController.getLockedFields)
  .patch(templateController.updateLockedFields);

// Admin: apply AI classification to template
router.route("/:id/apply-tags").post(templateController.applyTags);

// User: export a syllabus using the template
router.route("/:id/export").post(templateController.exportSyllabus);

// User: download the raw template DOCX
router.route("/:id/download").get(templateController.downloadTemplate);

module.exports = router;
