const { AppError } = require("../../shared/utils/AppError");
const aiService = require("./ai.service");
const jobStore = require("./jobStore");

function runJob(job) {
  const controller = new AbortController();
  // The guard bounds wall-clock burn for one instructed request. A request the
  // router splits across two engines does that work twice over — the operations
  // phase plans and verifies, then the bulk phase generates — so its ceiling
  // scales with the phases instead of failing a request that is proceeding
  // normally. Measured: a split fill-plus-append needed 481s and was cut off at
  // 480s with both phases still making progress.
  const deadlineMinutes = 12;
  const deadline = job.params.instruction?.trim() ? setTimeout(() => {
    const error = new Error(`This editing request exceeded ${deadlineMinutes} minutes. No late proposal will be applied. Try fewer operations.`);
    error.reasonCode = "DEADLINE_EXCEEDED";
    controller.abort(error);
    jobStore.addJobEvent(job.id, "failed", error.message);
    jobStore.updateJob(job.id, { status: "failed", error: error.message, reasonCode: error.reasonCode });
  }, deadlineMinutes * 60 * 1000) : null;
  jobStore.updateJob(job.id, { status: "running" });
  aiService
    .generateSyllabusSuggestion({
      ...job.params,
      signal: controller.signal,
      onProgress: (progress) => jobStore.updateJob(job.id, { progress }),
      // Record pipeline decisions for the AI status panel.
      // Users view guard rejections, grounding gaps, and repairs in a persistent history.
      onEvent: (type, message) => !controller.signal.aborted && jobStore.addJobEvent(job.id, type, message),
      // Deliver completed sections early so users can review content during generation.
      onPartial: (partial) => jobStore.updateJob(job.id, { partialResult: partial }),
    })
    .then((result) => {
      controller.signal.throwIfAborted();
      // result is a parsed object. res.json escapes strings through JSON.stringify.
      jobStore.addJobEvent(job.id, "done", "Draft completed.");
      jobStore.updateJob(job.id, { status: "done", result, standardsRevision: job.params.standardsRevision });
    })
    .catch((error) => {
      if (job.status === "failed") return;
      jobStore.addJobEvent(job.id, "failed", error?.message || "Generation failed.");
      jobStore.updateJob(job.id, {
        status: "failed",
        error: error?.message || "Generation failed. Please try again.",
        reasonCode: error?.reasonCode ?? "GENERATION_FAILED",
        requiresClarification: Boolean(error?.requiresClarification),
        clarificationPrompt: error?.requiresClarification ? error.message : null,
      });
    }).finally(() => clearTimeout(deadline));
}

async function generateSyllabusSuggestion(req, res, next) {
  try {
    const params = { ...(req.body ?? {}) };
    delete params.deps;
    params.actorId = req.user?.id;
    // The client echo of the draft version is checked, not trusted and not
    // silently overwritten: a submitted baseline that no longer matches the row
    // means the client is generating against content the database has already
    // moved past, and the proposal would race the save.
    const submittedBase = params.baseUpdatedAt;
    if (typeof submittedBase !== "undefined" && submittedBase !== null && typeof submittedBase !== "string") {
      return next(new AppError("baseUpdatedAt must be an ISO timestamp string.", 400));
    }
    if (typeof params.requestId !== "string" || !params.requestId.trim()) {
      delete params.requestId;
    }
    if (params.syllabusId) {
      const { prisma } = require("../../shared/lib/db");
      const syllabus = await prisma.syllabus.findUnique({ where: { id: params.syllabusId } });
      if (!syllabus) throw new AppError("Syllabus not found.", 404);
      if (syllabus.archived || !["DRAFT", "REVISION"].includes(syllabus.status)) throw new AppError("AI generation is available only for editable drafts.", 400);
      await require("../settings").creationContext({ courseId: syllabus.courseId, curriculumId: syllabus.curriculumId, actor: req.user, templateId: syllabus.templateId });
      const context = await require("./generation/generation-context").getSyllabusContext(params.syllabusId, { contents: params.currentContents });
      if (params.standardsRevision && params.standardsRevision !== context.standardsRevision) {
        throw new AppError("Program standards changed. Refresh the draft before generating suggestions.", 409);
      }
      params.standardsRevision = context.standardsRevision;
      if (context.standardsRevision) params.currentContents = context.contents;
      const canonicalBase = new Date(syllabus.updatedAt);
      if (typeof submittedBase === "string" && submittedBase.trim() !== "") {
        const clientBase = new Date(submittedBase);
        if (Number.isNaN(clientBase.getTime())) {
          throw new AppError("baseUpdatedAt is not a valid timestamp.", 400);
        }
        if (clientBase.getTime() !== canonicalBase.getTime()) {
          throw new AppError(
            "The draft changed since this request was prepared. Reload it before generating an update.",
            409,
          );
        }
      }
      params.baseUpdatedAt = canonicalBase.toISOString();
    }

    if (!params.syllabusId && !params.courseId) {
      return next(new AppError("syllabusId or courseId is required.", 400));
    }

    const job = jobStore.createJob(params);
    runJob(job);

    res.status(202).json({ jobId: job.id, status: "pending", standardsRevision: params.standardsRevision });
  } catch (error) {
    console.error(error);
    return next(error);
  }
}

async function getSyllabusSuggestionJob(req, res, next) {
  try {
    const job = jobStore.getJob(req.params.jobId);
    if (!job) {
      return res.status(404).json({ status: "failed", error: "Job not found or expired." });
    }
    const view = jobStore.publicView(job);
    // Use res.json to serialize the response object safely.
    // Do not construct JSON with template literals or string concatenation.
    return res
      .status(job.status === "done" || job.status === "failed" ? 200 : 202)
      .json(view);
  } catch (error) {
    console.error(error);
    return next(error);
  }
}

module.exports = {
  generateSyllabusSuggestion,
  getSyllabusSuggestionJob,
};
