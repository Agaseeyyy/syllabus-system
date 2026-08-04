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

router
  .route("/:id/submit")
  .post(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF), syllabusController.submitSyllabus);
router
  .route("/:id/approve")
  .post(requireRole(ROLES.PC), syllabusController.approveSyllabus);
router
  .route("/:id/request-revision")
  .post(requireRole(ROLES.PC, ROLES.STAFF), syllabusController.requestRevision);
router
  .route("/:id/resolve-revisions")
  .post(requireRole(ROLES.INSTRUCTOR, ROLES.PC), syllabusController.resolveRevisions);
router
  .route("/:id/comments")
  .get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF), syllabusController.listComments);
router
  .route("/:id/finalize")
  .post(requireRole(ROLES.STAFF), syllabusController.finalizeSyllabus);
router
  .route("/:id/release")
  .post(requireRole(ROLES.STAFF), syllabusController.releaseSyllabus);
router
  .route("/:id/return")
  .post(requireRole(ROLES.STAFF), syllabusController.returnSyllabus);

module.exports = router;
