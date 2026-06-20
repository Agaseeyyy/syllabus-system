const { Router } = require("express");
const syllabusController = require("../controllers/syllabus.controller");

const router = Router();

router
  .route("/")
  .get(syllabusController.listSyllabus)
  .post(syllabusController.createDraft)
  .delete(syllabusController.deleteSyllabus);

router
  .route("/:id")
  .patch(syllabusController.updateDraft)
  .get(syllabusController.findSyllabusById);

router.route("/:id/preview-pdf").post(syllabusController.previewPdf);

module.exports = router;
