const { Router } = require("express");
const upload = require("../middlewares/file-uploads.middleware");
const templateController = require("../controllers/template.controller");
const uploadSingleTemplate = require("../middlewares/file-uploads.middleware");

const router = Router();

router
  .route("/")
  .get(templateController.list)
  .post(uploadSingleTemplate, templateController.store);

router
  .route("/:id")
  .get(templateController.getTemplateById)
  .put(uploadSingleTemplate, templateController.store)
  .delete(templateController.destroy);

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

// User: export a syllabus using the template
router.route("/:id/export").post(templateController.exportSyllabus);

module.exports = router;
