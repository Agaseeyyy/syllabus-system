const { AppError } = require("../../shared/utils/AppError");
const aiService = require("./ai.service");
const jobStore = require("./jobStore");
// §54 FIX #5: surface the real grounding reason on the generic no-op terminal.
const { withGroundingReasons } = require("./generation/failure-reasons");

/**
 * `include_anyway` is an instructor override, not a general bypass. The new
 * generation may lift the evidence gate ONLY for books that are named by the
 * answered `unsupported_selection` clarification on the CURRENT pending
 * proposal of this very draft and instructor. Anything else is a structured
 * 4xx and starts no job (handoff §49, anti-smuggling property).
 */
async function validateOverrideEvidenceForBooks({ syllabusId, actorId, requested }) {
  if (requested === undefined || requested === null) return [];
  const refuse = (message, data) => {
    const error = new AppError(message, 400);
    error.data = { reasonCode: "OVERRIDE_OUT_OF_SCOPE", ...data };
    throw error;
  };
  if (!Array.isArray(requested) || !requested.every(id => typeof id === "string" && id.trim())) {
    refuse("overrideEvidenceForBookIds must be an array of book ids.");
  }
  const ids = [...new Set(requested.map(id => id.trim()).filter(Boolean))];
  const clarification = await require("./generation/proposal-service")
    .getPendingClarificationForSyllabus({ syllabusId, actorId });
  if (!clarification || clarification.resolved !== true || clarification.resolvedOption !== "include_anyway" ||
      !clarification.options.includes("include_anyway")) {
    refuse("This draft has no pending clarification answered with include_anyway; the evidence override cannot be used.", {
      syllabusId,
    });
  }
  const allowed = new Set(clarification.bookIds);
  const outside = ids.filter(id => !allowed.has(id));
  if (outside.length) {
    refuse(`The evidence override names ${outside.length} book(s) that were not flagged by the answered clarification: ${outside.join(", ")}.`, {
      syllabusId, proposalId: clarification.proposalId, outsideBookIds: outside, flaggedBookIds: clarification.bookIds,
    });
  }
  if (!ids.length) refuse("The evidence override names no books.");
  return ids;
}

function runJob(job) {
  const controller = new AbortController();
  // Bound every job, including blank-instruction full generation. The ceiling
  // accommodates split editing phases without leaving finalization unbounded.
  const deadlineMinutes = 12;
  const deadline = setTimeout(() => {
    const error = new Error(`This generation request exceeded ${deadlineMinutes} minutes. No late proposal will be applied. Try fewer sections or operations.`);
    error.reasonCode = "DEADLINE_EXCEEDED";
    controller.abort(error);
    jobStore.addJobEvent(job.id, "failed", error.message);
    jobStore.updateJob(job.id, { status: "failed", error: error.message, reasonCode: error.reasonCode });
  }, deadlineMinutes * 60 * 1000);
  jobStore.updateJob(job.id, { status: "running" });

  // The single place a job reaches `done`. §145's content callback calls it as
  // soon as the content proposal is durable; the promise tail calls it on the
  // legacy one-proposal path. A duplicate call can never flip a finished job.
  const surfaceResult = async (result) => {
    if (job.status === "done" || job.status === "failed") return;
    controller.signal.throwIfAborted();
    // A retry for the same draft may have superseded this job while it kept
    // running. Its work still completes, but the proposal must not appear as
    // a second pending proposal the instructor never asked for (breadth §42).
    if (job.superseded && result?.proposal?.proposalId) {
      try {
        await require("./generation/proposal-service").demoteProposalToSuperseded(result.proposal.proposalId);
        job.demoted = true;
        result.proposal.status = "SUPERSEDED";
        jobStore.addJobEvent(job.id, "superseded", "Superseded by a newer generation for this draft; its proposal is not pending.");
      } catch (error) {
        // demotion is best-effort: never fail a job that finished its work.
        console.warn("[ai/controller] could not demote superseded proposal", error?.message);
      }
    }
    // result is a parsed object. res.json escapes strings through JSON.stringify.
    jobStore.addJobEvent(job.id, "done", "Draft completed.");
    jobStore.updateJob(job.id, { status: "done", result, standardsRevision: job.params.standardsRevision });
  };

  aiService
    .generateSyllabusSuggestion({
      ...job.params,
      signal: controller.signal,
      onProgress: (progress) => !controller.signal.aborted && jobStore.updateJob(job.id, { progress }),
      // Record pipeline decisions for the AI status panel.
      // Users view guard rejections, grounding gaps, and repairs in a persistent history.
      onEvent: (type, message) => {
        if (controller.signal.aborted) return;
        // §68 — instrumentation-only terminal summary. Keep the structured
        // week-gap payload on the job itself (not the 300-char event ring) so a
        // FAILED run still exposes staged vs judged even with no proposal. No
        // other event type and no disabled run is affected.
        if (type === "week_gap_diagnostics" && message && typeof message === "object") {
          jobStore.updateJob(job.id, { weekGapDiagnostics: message });
          return;
        }
        // §138 Phase 1 — structured phase timings update the additive job
        // `phases[]` contract and leave a short human-readable event in the
        // existing ring buffer. Legacy/new event types are untouched.
        if (type === "phase_timing" && message && typeof message === "object") {
          jobStore.updateJobPhase(job.id, { ...message, name: message.phase });
          jobStore.addJobEvent(job.id, "phase_timing",
            `phase=${message.phase} route=${message.route ?? ""} ms=${message.ms}${message.units == null ? "" : ` units=${message.units}`}`);
          return;
        }
        jobStore.addJobEvent(job.id, type, message);
      },
      // Deliver completed sections early so users can review content during generation.
      onPartial: (partial) => !controller.signal.aborted && jobStore.updateJob(job.id, { partialResult: partial }),
      // §145 — both hooks are inert when the flag is off (ai.service.js never
      // calls them), so the legacy job transition stays byte-identical.
      onContentProposal: async (result) => {
        if (result?.proposal?.proposalId) jobStore.markCitationsPending(job.id, result.proposal.proposalId);
        await surfaceResult(result);
      },
      onReferencesProposal: ({ status, proposal, error, reason } = {}) => {
        if (status === "ready" && proposal?.proposalId) jobStore.attachReferencesProposal(job.id, proposal);
        else jobStore.markCitationsFailed(job.id, reason ?? error?.message ?? "unknown");
      },
    })
    .then(async (result) => {
      await surfaceResult(result);
    })
    .catch((error) => {
      if (job.status === "done" || job.status === "failed") return;
      // §54 FIX #5: for the generic no-op, append the verbatim grounding/event
      // reasons already recorded on this job so the failed-alert explains WHY.
      // All other failures, and jobs with no reason events, stay byte-identical.
      const terminalMessage = withGroundingReasons(
        error?.message || "Generation failed. Please try again.",
        job.events,
      );
      jobStore.addJobEvent(job.id, "failed", terminalMessage);
      jobStore.updateJob(job.id, {
        status: "failed",
        error: terminalMessage,
        reasonCode: error?.reasonCode ?? "GENERATION_FAILED",
        requiresClarification: Boolean(error?.requiresClarification),
        clarificationPrompt: error?.requiresClarification ? terminalMessage : null,
        // PROMPT-ONLY terminal clarification descriptor (handoff §50). Plain
        // failures carry null here; only the two pre-proposal conflict guards
        // populate them. jobStore.publicView mirrors these into the poll JSON.
        clarificationKind: error?.clarificationKind ?? null,
        clarificationAction: error?.clarificationAction ?? null,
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

    // Scoped instructor override: validated BEFORE any job is created, against
    // the answered clarification on the current pending proposal of this draft.
    params.overrideEvidenceForBookIds = await validateOverrideEvidenceForBooks({
      syllabusId: params.syllabusId,
      actorId: params.actorId,
      requested: params.overrideEvidenceForBookIds,
    });

    if (!params.syllabusId && !params.courseId) {
      return next(new AppError("syllabusId or courseId is required.", 400));
    }

    // A new generation for a draft supersedes any still-running job for that
    // draft. Those jobs are NOT aborted — they finish server-side — but their
    // eventual proposal is demoted so a retry cannot leave an orphan PROPOSED.
    jobStore.supersedeRunningJobsForSyllabus(params.syllabusId);
    // Also cover the job that finished while the client was away (e.g. an
    // auth-expired poll): its result was never delivered to anyone.
    const orphanProposals = jobStore.unsurfacedProposalsForSyllabus(params.syllabusId);
    if (orphanProposals.length) {
      const proposalService = require("./generation/proposal-service");
      await Promise.all(orphanProposals.map(async ({ jobId, proposalId }) => {
        try {
          await proposalService.demoteProposalToSuperseded(proposalId);
          const orphanJob = jobStore.getJob(jobId);
          if (orphanJob?.result?.proposal?.proposalId === proposalId) orphanJob.result.proposal.status = "SUPERSEDED";
        } catch (error) {
          console.warn("[ai/controller] could not demote orphan proposal", error?.message);
        }
      }));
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
    // A poll that observes a finished result means the proposal was surfaced;
    // only undelivered results are eligible for orphan demotion on a retry.
    if (job.status === "done") jobStore.markJobDelivered(job.id);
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
  validateOverrideEvidenceForBooks,
};
