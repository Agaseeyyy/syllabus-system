const syllabusService = require("./syllabus.service");
const reviewQueueService = require("./services/review-queue.service");
const { prisma } = require("../../shared/lib/db");
function sanitizeFilename(name){ return String(name).replace(/[^a-zA-Z0-9._-]/g,"_").slice(0,80) || "download"; }
const syllabusImportService = require("./services/syllabus-import.service");
const approvalService = require("./services/approval.service");
const finalizationService = require("./services/finalization.service");
const syllabusLockService = require("./services/syllabus-lock.service");
const publicSyllabusService = require("./services/public-syllabus.service");
const { notifySyllabusEvent } = require("../notifications");
const { CONTENT_TYPE_HEADER, PDF_MIME_TYPE } = require("../../shared/constants/http");
const { AppError } = require("../../shared/utils/AppError");

async function listSyllabus(req, res, next) {
  try {
    const syllabus = await syllabusService.listSyllabus({
      actor: req.user,
      courseId: req.query.courseId,
      programId: req.query.programId,
      academicYear: req.query.academicYear,
      includeArchived: req.query.includeArchived === "true",
      q: req.query.q,
      scope: req.query.scope,
      status: req.query.status,
      semester: req.query.semester,
      sort: req.query.sort,
      page: req.query.page,
      pageSize: req.query.pageSize,
    });
    res.json(syllabus);
  } catch (err) {
    next(err);
  }
}

async function getReviewQueue(req, res, next) {
  try {
    if (req.query.nextOf) {
      const nextId = await reviewQueueService.getReviewQueueNext(
        String(req.query.nextOf),
        req.user,
      );
      return res.json({ nextId });
    }

    const result = await reviewQueueService.getReviewQueue({
      status: req.query.status,
      page: Number(req.query.page) || 1,
      pageSize: Math.min(Number(req.query.pageSize) || 10, 100),
      query: req.query.q,
      faculty: req.query.faculty,
      program: req.query.program,
      sort: req.query.sort,
      actor: req.user,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function createDraft(req, res, next) {
  try {
    const sourceRepositoryId = req.query.sourceRepositoryId || req.body.sourceRepositoryId;
    if (sourceRepositoryId) {
      const syllabus = await syllabusService.createDraftFromRepository(
        {
          sourceRepositoryId,
          ...req.body,
        },
        { creatorId: req.user.id, actor: req.user }
      );
      return res.json({
        message: "Draft syllabus created from repository successfully",
        resources: syllabus,
      });
    }

    const syllabus = await syllabusService.createDraft(
      {
        ...req.body,
        creatorId: req.user.id,
      },
      { creatorId: req.user.id, actor: req.user }
    );

    res.json({
      message: "Draft syllabus created successfully",
      resources: syllabus,
    });
  } catch (err) {
    next(err);
  }
}

async function createRevisionDraft(req, res, next) {
  try {
    const sourceRepositoryId = req.params.id || req.query.sourceRepositoryId || req.body.sourceRepositoryId;
    const syllabus = await syllabusService.createDraftFromRepository(
      {
        sourceRepositoryId,
        ...req.body,
      },
      { creatorId: req.user.id, actor: req.user }
    );
    res.json({
      message: "Revision draft created successfully",
      resources: syllabus,
    });
  } catch (err) {
    next(err);
  }
}


async function updateDraft(req, res, next) {
  try {
    const { id } = req.params;

    // Granular field-level patch (used for auto-save & section saves)
    if (req.body.fieldKey !== undefined) {
      const { fieldKey, value } = req.body;

      syllabusLockService.verifyFieldLockForSave({
        syllabusId: id,
        fieldKey,
        userId: req.user.id,
      });

      const updated = await syllabusService.updateDraftField(id, {
        fieldKey,
        value,
        standardsRevision: req.body.standardsRevision,
      }, { user: req.user, userId: req.user.id });
      const savedValue = updated.contents?.[fieldKey];

      syllabusLockService.broadcastToSyllabus(id, "FIELD_SAVED", {
        fieldKey,
        value: savedValue,
        updatedBy: req.user.name,
        updatedAt: updated.updatedAt,
      });

      return res.json({
        message: "Field updated successfully",
        resources: { fieldKey, value: savedValue, updatedAt: updated.updatedAt },
      });
    }

    // Full syllabus save
    await syllabusLockService.verifyLockForSave({
      syllabusId: id,
      userId: req.user.id,
    });

    const syllabus = await syllabusService.updateDraft(id, {
      ...req.body,
      userId: req.user.id,
    }, { user: req.user });

    syllabusLockService.broadcastToSyllabus(id, "SYLLABUS_SAVED", {
      contents: syllabus.contents,
      updatedAt: syllabus.updatedAt,
      updatedBy: req.user.name,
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

async function acquireFieldLock(req, res, next) {
  try {
    const result = await syllabusLockService.acquireOrRenewFieldLock({
      syllabusId: req.params.id,
      fieldKey: req.body.fieldKey,
      userId: req.user.id,
      userName: req.user.name,
      role: req.user.role,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function releaseFieldLock(req, res, next) {
  try {
    const result = syllabusLockService.releaseFieldLock({
      syllabusId: req.params.id,
      fieldKey: req.body.fieldKey,
      userId: req.user.id,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function acquireLock(req, res, next) {
  try {
    const result = await syllabusLockService.acquireOrRenewLock({
      syllabusId: req.params.id,
      userId: req.user.id,
      userName: req.user.name,
      role: req.user.role,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function releaseLock(req, res, next) {
  try {
    const result = await syllabusLockService.releaseLock({
      syllabusId: req.params.id,
      userId: req.user.id,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function subscribeSse(req, res, next) {
  try {
    await syllabusLockService.subscribeSse(req, res);
  } catch (err) {
    next(err);
  }
}

async function togglePublicShare(req, res, next) {
  try {
    const result = await publicSyllabusService.togglePublicShare({
      syllabusId: req.params.id,
      isPublic: req.body.isPublic,
      userId: req.user.id,
    });
    res.json({
      message: result.isPublic ? "Syllabus shared publicly" : "Public link disabled",
      resources: result,
    });
  } catch (err) {
    next(err);
  }
}

async function getPublicSyllabus(req, res, next) {
  try {
    const syllabus = await publicSyllabusService.getPublicSyllabus(req.params.token);
    res.json({ resources: syllabus });
  } catch (err) {
    next(err);
  }
}

async function getPublicSyllabusPdf(req, res, next) {
  try {
    const { buffer, filename } = await publicSyllabusService.getPublicSyllabusPdfBuffer(req.params.token);
    res.setHeader(CONTENT_TYPE_HEADER, PDF_MIME_TYPE);
    const _safe = sanitizeFilename(filename); res.setHeader("Content-Disposition", `inline; filename="${_safe}"; filename*=UTF-8''${encodeURIComponent(_safe)}`);
    res.end(buffer);
  } catch (err) {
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
    let contents = req.body?.contents;
    if (!contents || typeof contents !== "object") {
      const syllabus = await prisma.syllabus.findUnique({
        where: { id: req.params.id },
        select: { contents: true },
      });
      contents = syllabus?.contents ?? {};
    }

    const { buffer, filename } =
      await syllabusService.generateSyllabusPdfPreview(
        req.params.id,
        contents,
        req.user,
        // JSON body: forwarded as-is; the export funnel accepts only a real
        // boolean true, so anything else renders clean.
        { annotations: req.body?.annotations },
      );

    res.setHeader(CONTENT_TYPE_HEADER, PDF_MIME_TYPE);
    const _safe = sanitizeFilename(filename); res.setHeader("Content-Disposition", `inline; filename="${_safe}"; filename*=UTF-8''${encodeURIComponent(_safe)}`);
    res.end(buffer);
  } catch (err) {
    next(err);
  }
}

async function deleteSyllabus(req, res, next) {
  try {
    const deleted = await syllabusService.deleteSyllabus({ ids: req.body, userId: req.user.id });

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

    notifySyllabusEvent({
      type: "SYLLABUS_SUBMITTED",
      syllabusId: req.params.id,
      actorId: req.user.id,
    });

    // The status transaction is already committed, so nothing derived from the
    // contents may fail this response: a coverage error drops the advisory
    // warning and the instructor still gets the successful submit.
    let annotationCoverage = null;
    try {
      annotationCoverage = approvalService.readAnnotationCoverage(syllabus);
    } catch (err) {
      console.error("Annotation coverage unavailable after submit:", err);
    }

    res.json({
      message: "Syllabus submitted for review successfully",
      resources: syllabus,
      // Non-blocking: the instructor may dismiss this and keep the submission.
      ...(annotationCoverage ? { annotationCoverage } : {}),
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

    notifySyllabusEvent({
      type: "SYLLABUS_APPROVED",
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

    notifySyllabusEvent({
      type: "SYLLABUS_REVISION_REQUESTED",
      syllabusId: req.params.id,
      actorId: req.user.id,
      note: req.body.notes,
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

async function checkSyllabus(req, res, next) {
  try {
    const syllabus = await finalizationService.markChecked({
      syllabusId: req.params.id,
      actorId: req.user.id,
    });

    res.json({
      message: "Syllabus checked successfully",
      resources: syllabus,
    });
  } catch (err) {
    next(err);
  }
}

async function returnForRevision(req, res, next) {
  try {
    const syllabus = await finalizationService.returnForRevision({
      syllabusId: req.params.id,
      actorId: req.user.id,
      note: req.body.note,
    });

    notifySyllabusEvent({
      type: "SYLLABUS_RETURNED",
      syllabusId: req.params.id,
      actorId: req.user.id,
      note: req.body.note,
    });

    res.json({
      message: "Syllabus returned for revision",
      resources: syllabus,
    });
  } catch (err) {
    next(err);
  }
}

async function importSyllabusDraft(req, res, next) {
  try {
    if (req.query.async === "true") {
      if (!req.file) throw new AppError("A file upload is required.", 400);
      const { startImportJob } = require("./services/syllabus-import-jobs");
      const job = startImportJob({
        file: req.file,
        body: req.body,
        user: req.user,
      });
      return res.status(202).json(job);
    }

    if (req.query.analyzeOnly === "true") {
      const analysis = await syllabusImportService.analyzeImportedFile({
        file: req.file,
        body: req.body,
        user: req.user,
      });
      return res.json({ ok: true, resources: analysis });
    }

    const syllabus = await syllabusImportService.importAndCreateDraft({
      file: req.file,
      body: req.body,
      user: req.user,
    });
    res.json({
      ok: true,
      message: "Syllabus draft created from imported file",
      resources: syllabus,
    });
  } catch (err) {
    next(err);
  }
}

async function importSyllabusJob(req, res, next) {
  try {
    const { getImportJob } = require("./services/syllabus-import-jobs");
    const job = getImportJob(req.params.jobId, req.user);
    return res
      .status(job.status === "done" || job.status === "failed" ? 200 : 202)
      .json(job);
  } catch (err) {
    next(err);
  }
}

async function importSyllabusCommit(req, res, next) {
  try {
    const syllabus = await syllabusImportService.createImportedDraftFromContents({
      ...req.body,
      user: req.user,
    });
    res.json({
      message: "Syllabus imported successfully",
      resources: syllabus,
    });
  } catch (err) {
    next(err);
  }
}

async function importPreviewPdf(req, res, next) {
  try {
    const { buffer, filename } = await syllabusImportService.previewImportedContentsPdf({
      templateId: req.body?.templateId,
      contents: req.body?.contents,
      courseId: req.body?.courseId,
      programId: req.body?.programId,
      selectedProgramOutcomeIds: req.body?.selectedProgramOutcomeIds,
      choiceSelections: req.body?.choiceSelections,
      standardsRevision: req.body?.standardsRevision,
      user: req.user,
    });
    res.setHeader(CONTENT_TYPE_HEADER, PDF_MIME_TYPE);
    const _safe = sanitizeFilename(filename); res.setHeader("Content-Disposition", `inline; filename="${_safe}"; filename*=UTF-8''${encodeURIComponent(_safe)}`);
    res.end(buffer);
  } catch (err) {
    next(err);
  }
}

const importSyllabus = importSyllabusDraft;

async function applyAiUpdate(req, res, next) {
  try {
    const { id, proposalId } = req.params;
    // The client selects saved groups/cells, never replacement values.
    // Contents, actor and baselines come from the durable server proposal.
    const { AiUpdateApplyRequestSchema } = require("@syllabus-system/shared");
    const { groupIds, rejectedGroupIds, fieldDecisions, operationDecisions } = AiUpdateApplyRequestSchema.parse(req.body || {});
    const { applyAiUpdate: applyService } = require("./services/ai-update-apply.service");
    const result = await applyService({
      syllabusId: id,
      proposalId,
      groupIds,
      rejectedGroupIds,
      fieldDecisions,
      operationDecisions,
      user: req.user,
    });
    return res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

// Persist the instructor's "exclude" answer to a partial-fulfillment question
// (handoff §39). Apply is untouched: the proposal already leaves the book out.
async function resolveAiUpdateClarification(req, res, next) {
  try {
    const { id, proposalId } = req.params;
    const option = req.body?.option ?? req.body?.resolvedOption ?? "exclude";
    // §151 — per-week answers name their exact target so other weeks stay
    // answerable (and a different week can never inherit this override).
    const rawTarget = req.body?.target;
    const target = rawTarget && typeof rawTarget === "object" && Number.isInteger(rawTarget.rowIndex) &&
      rawTarget.rowIndex >= 0 && Array.isArray(rawTarget.bookIds) && rawTarget.bookIds.length &&
      rawTarget.bookIds.every(bookId => typeof bookId === "string" && bookId.trim())
      ? { rowIndex: rawTarget.rowIndex, bookIds: [...new Set(rawTarget.bookIds.map(bookId => bookId.trim()))],
        ...(typeof rawTarget.week === "string" ? { week: rawTarget.week.slice(0, 80) } : {}) }
      : null;
    const { ClarificationOptionSchema } = require("@syllabus-system/shared");
    const parsed = ClarificationOptionSchema.safeParse(option);
    if (!parsed.success) {
      const { AppError } = require("../../shared/utils/AppError");
      const error = new AppError(`Unknown clarification option "${String(option)}".`, 400);
      error.data = { reasonCode: "UNKNOWN_CLARIFICATION_OPTION", option };
      throw error;
    }
    const { resolveAiUpdateClarification: resolveService } = require("./services/ai-update-apply.service");
    const result = await resolveService({ syllabusId: id, proposalId, user: req.user, option: parsed.data, target });
    return res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

// Review recovery: a finished generation's PROPOSED proposal must stay
// reviewable after a reload. The job that created it is gone, so review state
// is rehydrated from the durable proposals instead of in-flight session state.
async function listPendingAiUpdates(req, res, next) {
  try {
    const { id } = req.params;
    const { prisma } = require("../../shared/lib/db");
    // §54 FIX #4: filter by the apply-path expiry rule so stale PROPOSED rows
    // are never offered (they would 410 on click). Fetch a bounded window,
    // filter, then keep the latest five — client shape and limit unchanged.
    const { unexpiredProposals } = require("../ai/generation/proposal-service");
    const records = await prisma.syllabusAiUpdate.findMany({
      where: { syllabusId: id, status: "PROPOSED" },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return res.status(200).json({ proposals: unexpiredProposals(records).slice(0, 5) });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listSyllabus,
  getReviewQueue,
  createDraft,
  createRevisionDraft,
  updateDraft,
  applyAiUpdate,
  resolveAiUpdateClarification,
  listPendingAiUpdates,
  findSyllabusById,
  previewPdf,
  deleteSyllabus,
  submitSyllabus,
  approveSyllabus,
  requestRevision,
  resolveRevisions,
  listComments,
  checkSyllabus,
  returnForRevision,
  importSyllabusCommit,
  importSyllabusJob,
  importPreviewPdf,
  importSyllabus,
  acquireLock,
  releaseLock,
  acquireFieldLock,
  releaseFieldLock,
  subscribeSse,
  togglePublicShare,
  getPublicSyllabus,
  getPublicSyllabusPdf,
};
