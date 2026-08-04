const syllabusService = require("./syllabus.service");
const approvalService = require("./services/approval.service");
const finalizationService = require("./services/finalization.service");
const { CONTENT_TYPE_HEADER, PDF_MIME_TYPE } = require("../../constants/http");

async function listSyllabus(req, res, next) {
  try {
    const syllabus = await syllabusService.listSyllabus({
      userId: req.user.id,
      role: req.user.role,
      courseId: req.query.courseId,
      curriculumId: req.query.curriculumId,
      academicYear: req.query.academicYear,
    });
    res.json(syllabus);
  } catch (err) {
    next(err);
  }
}

async function createDraft(req, res, next) {
  try {
    const syllabus = await syllabusService.createDraft({
      ...req.body,
      creatorId: req.user.id,
    });

    res.json({
      message: "Draft syllabus created successfully",
      resources: syllabus,
    });
  } catch (err) {
    next(err);
  }
}

async function updateDraft(req, res, next) {
  try {
    const syllabus = await syllabusService.updateDraft(req.params.id, {
      ...req.body,
      userId: req.user.id,
    });

    res.json({
      message: "Draft syllabus updated successfully",
      resources: syllabus,
    });
  } catch (err) {
    console.error(err);
    next(err);
  }
}

async function findSyllabusById(req, res, next) {
  try {
    const syllabus = await syllabusService.findSyllabusById(
      req.params.id,
      req.user,
    );

    res.json(syllabus);
  } catch (err) {
    next(err);
  }
}

async function previewPdf(req, res, next) {
  try {
    const { buffer, filename } =
      await syllabusService.generateSyllabusPdfPreview(
        req.params.id,
        req.body.contents,
        req.user,
      );

    res.setHeader(CONTENT_TYPE_HEADER, PDF_MIME_TYPE);
    res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
    res.end(buffer);
  } catch (err) {
    next(err);
  }
}

async function deleteSyllabus(req, res, next) {
  try {
    const deleted = await syllabusService.deleteSyllabus({ ids: req.body });

    res.json({
      message: "Syllabus deleted successfully",
      resources: deleted,
    });
  } catch (err) {
    next(err);
  }
}

async function submitSyllabus(req, res, next) {
  try {
    const syllabus = await approvalService.submitForReview({
      syllabusId: req.params.id,
      actorId: req.user.id,
    });

    res.json({
      message: "Syllabus submitted for review successfully",
      resources: syllabus,
    });
  } catch (err) {
    next(err);
  }
}

async function approveSyllabus(req, res, next) {
  try {
    const syllabus = await approvalService.approveSyllabus({
      syllabusId: req.params.id,
      actorId: req.user.id,
      note: req.body.note,
    });

    res.json({
      message: "Syllabus approved successfully",
      resources: syllabus,
    });
  } catch (err) {
    next(err);
  }
}

async function requestRevision(req, res, next) {
  try {
    const syllabus = await approvalService.requestRevision({
      syllabusId: req.params.id,
      actorId: req.user.id,
      notes: req.body.notes,
    });

    res.json({
      message: "Revision request submitted successfully",
      resources: syllabus,
    });
  } catch (err) {
    next(err);
  }
}

async function resolveRevisions(req, res, next) {
  try {
    const resolution = await approvalService.resolveRevisions({
      syllabusId: req.params.id,
      activityLogId: req.body.activityLogId,
      actorId: req.user.id,
    });

    res.json({
      message: "Revisions resolved successfully",
      resources: resolution,
    });
  } catch (err) {
    next(err);
  }
}

async function listComments(req, res, next) {
  try {
    const comments = await approvalService.listComments({
      syllabusId: req.params.id,
      actor: req.user,
    });

    res.json({
      message: "Comments retrieved successfully",
      resources: comments,
    });
  } catch (err) {
    next(err);
  }
}

async function finalizeSyllabus(req, res, next) {
  try {
    const syllabus = await finalizationService.finalize({
      syllabusId: req.params.id,
      actorId: req.user.id,
    });

    res.json({
      message: "Syllabus finalized successfully",
      resources: syllabus,
    });
  } catch (err) {
    next(err);
  }
}

async function releaseSyllabus(req, res, next) {
  try {
    const syllabus = await finalizationService.release({
      syllabusId: req.params.id,
      actorId: req.user.id,
    });

    res.json({
      message: "Syllabus released successfully",
      resources: syllabus,
    });
  } catch (err) {
    next(err);
  }
}

async function returnSyllabus(req, res, next) {
  try {
    const syllabus = await finalizationService.returnToQueue({
      syllabusId: req.params.id,
      actorId: req.user.id,
      note: req.body.note,
    });

    res.json({
      message: "Syllabus returned to queue successfully",
      resources: syllabus,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listSyllabus,
  createDraft,
  updateDraft,
  findSyllabusById,
  previewPdf,
  deleteSyllabus,
  submitSyllabus,
  approveSyllabus,
  requestRevision,
  resolveRevisions,
  listComments,
  finalizeSyllabus,
  releaseSyllabus,
  returnSyllabus,
};
