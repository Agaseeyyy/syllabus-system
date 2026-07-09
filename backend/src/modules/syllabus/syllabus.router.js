const { Router } = require("express");
const syllabusController = require("./syllabus.controller");
const requireRole = require("../../middlewares/requireRole");
const { ROLES } = require("../../constants/roles");

const router = Router();

router
  .route("/")
  .get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF), syllabusController.listSyllabus)
  .post(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF), syllabusController.createDraft)
  .delete(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF), syllabusController.deleteSyllabus);

router
  .route("/:id")
  .patch(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF), syllabusController.updateDraft)
  .get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF), syllabusController.findSyllabusById);

router.route("/:id/preview-pdf").post(syllabusController.previewPdf);

module.exports = router;
