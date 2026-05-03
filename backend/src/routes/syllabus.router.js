const { Router } = require("express");
const syllabusController = require("../controllers/syllabus.controller");

const router = Router();

router
  .route("/")
  .get(syllabusController.listSyllabus)
  .post(syllabusController.createDraft);

router
  .route("/:id")
  .put(syllabusController.updateDraft)
  .get(syllabusController.findSyllabusById)
  .delete(syllabusController.updateDraft); // TO DO: implement deleteDraft in controller and service

module.exports = router;
