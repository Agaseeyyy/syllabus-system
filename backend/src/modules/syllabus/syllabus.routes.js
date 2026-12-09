const { Router } = require("express");
const multer = require("multer");
const path = require("node:path");
const syllabusController = require("./syllabus.controller");
const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");
const { AppError } = require("../../shared/utils/AppError");

const importUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const ok = ext === ".docx" && file.mimetype !== "application/pdf";
    if (ok) cb(null, true);
    else cb(new AppError("Only .docx files are allowed.", 400), false);
  },
});

const router = Router();
router.post("/creation-sdg-suggestions", requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), async (req, res, next) => {
  try {
    const { Syllabus } = require("@syllabus-system/shared");
    const input = Syllabus.pick({ courseId: true, programId: true, courseDescription: true }).parse(req.body ?? {});
    res.json(await require("./services/sdg-suggestions.service").suggestCreationSdgs(input, req.user));
  } catch (error) { next(error); }
});
router.post("/:id/sdg-mapping", requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), async (req, res, next) => {
  try {
    const { Syllabus } = require("@syllabus-system/shared");
    const { contents } = Syllabus.pick({ contents: true }).parse(req.body ?? {});
    res.json(await require("./services/sdg-suggestions.service").mapSyllabusSdgs(req.params.id, req.user, contents));
  } catch (error) { next(error); }
});
router.post("/:id/annotations", requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), async (req, res, next) => {
  // Explicit author action: annotate the current draft with SDG/GAD/AI marks.
  try {
    const { Syllabus } = require("@syllabus-system/shared");
    const { contents } = Syllabus.pick({ contents: true }).parse(req.body ?? {});
    res.json(await require("./services/annotations.service").annotateSyllabusContents(req.params.id, req.user, contents));
  } catch (error) { next(error); }
});
router.post("/:id/sdg-suggestions", requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), async (req, res, next) => {
  try {
    const { Syllabus } = require("@syllabus-system/shared");
    const { contents } = Syllabus.pick({ contents: true }).parse(req.body ?? {});
    res.json(await require("./services/sdg-suggestions.service").suggestSyllabusSdgs(req.params.id, req.user, contents));
  } catch (error) { next(error); }
});
router.post("/:id/course-outcome-suggestions", requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), async (req, res, next) => {
  try {
    const { Syllabus } = require("@syllabus-system/shared");
    const { contents } = Syllabus.pick({ contents: true }).parse(req.body ?? {});
    res.json(await require("./services/course-outcome-suggestions.service")
      .suggestSyllabusCourseOutcomes(req.params.id, req.user, contents));
  } catch (error) { next(error); }
});
router.get("/creation-context", requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), async (req, res, next) => {
  try {
    const { creationContext } = require("./services/standards.service");
    res.json(await creationContext({ courseId: req.query.courseId, programId: req.query.programId, actor: req.user }));
  } catch (error) { next(error); }
});

// Revise-from-repository feature: explicit draft/revise endpoints (must be before /:id to avoid shadowing)
router.post("/draft/repository-jobs", requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), (req, res, next) => {
  try {
    const { startRepositoryRevision } = require("./services/repository-revision-jobs");
    if (typeof req.body?.sourceRepositoryId !== "string" || !req.body.sourceRepositoryId.trim()) throw new AppError("sourceRepositoryId is required.", 400);
    res.status(202).json(startRepositoryRevision(req.body, req.user));
  } catch (error) { next(error); }
});
router.get("/draft/repository-jobs/:jobId", requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), (req, res, next) => {
  try {
    const { getRepositoryRevision } = require("./services/repository-revision-jobs");
    res.json(getRepositoryRevision(req.params.jobId, req.user));
  } catch (error) { next(error); }
});
router
  .route("/draft")
  .post(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.createDraft);

router
  .route("/import")
  .post(
    requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN),
    importUpload.single("file"),
    syllabusController.importSyllabus,
  );

// Poll a real import job started with POST /import?async=true
router
  .route("/import/:jobId")
  .get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.importSyllabusJob);

// Commit must be declared BEFORE "/:id" so "commit" is not treated as an id
router
  .route("/import/commit")
  .post(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.importSyllabusCommit);

// Pre-commit PDF preview for the import review screen (JSON body, no multer)
router
  .route("/import/preview-pdf")
  .post(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.importPreviewPdf);

// Publicly shareable syllabus endpoints (no login required, rate limited)
const { publicRateLimiter } = require("./services/public-syllabus.service");
router.get("/public/:token/pdf", publicRateLimiter, syllabusController.getPublicSyllabusPdf);
router.get("/public/:token", publicRateLimiter, syllabusController.getPublicSyllabus);

// PC review queue: DB-side paginated + filtered list (must be before /:id)
router
  .route("/queue")
  .get(requireRole(ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.getReviewQueue);

router
  .route("/")
  .get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.listSyllabus)
  .post(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.createDraft)
  .delete(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.deleteSyllabus);

// Live SSE events stream for real-time lock and save updates
router
  .route("/:id/events")
  .get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.subscribeSse);

// Collaborative edit lock endpoints (document-level and field-level)
router
  .route("/:id/lock")
  .post(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.acquireLock)
  .delete(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.releaseLock);

router
  .route("/:id/field-lock")
  .post(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.acquireFieldLock)
  .delete(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.releaseFieldLock);

// Toggle public sharing for approved syllabi
router
  .route("/:id/public-share")
  .patch(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.togglePublicShare);

// AI updates apply endpoint
router
  .route("/:id/ai-updates/:proposalId/apply")
  .post(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.applyAiUpdate);

// Persist the instructor's "exclude" answer to a partial-fulfillment question
router
  .route("/:id/ai-updates/:proposalId/clarification")
  .patch(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.resolveAiUpdateClarification);

// Review recovery: list this draft's PROPOSED proposals (latest first)
router
  .route("/:id/ai-updates/pending")
  .get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.listPendingAiUpdates);

router
  .route("/:id")
  .patch(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.updateDraft)
  .get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.findSyllabusById);

router
  .route("/:id/preview-pdf")
  .get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.previewPdf)
  .post(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.previewPdf);

router
  .route("/:id/submit")
  .post(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.submitSyllabus);

router
  .route("/:id/approve")
  .post(requireRole(ROLES.PC, ROLES.STAFF), syllabusController.approveSyllabus);

router
  .route("/:id/request-revision")
  .post(requireRole(ROLES.PC, ROLES.STAFF), syllabusController.requestRevision);

router
  .route("/:id/resolve-revisions")
  .post(requireRole(ROLES.INSTRUCTOR, ROLES.PC), syllabusController.resolveRevisions);

router
  .route("/:id/comments")
  .get(requireRole(ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF, ROLES.ADMIN), syllabusController.listComments);

router
  .route("/:id/check")
  .post(requireRole(ROLES.STAFF), syllabusController.checkSyllabus);

router
  .route("/:id/return-for-revision")
  .post(requireRole(ROLES.STAFF), syllabusController.returnForRevision);

module.exports = router;
