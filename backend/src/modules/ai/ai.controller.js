const { AppError } = require("../../shared/utils/AppError");
const aiService = require("./ai.service");
const jobStore = require("./jobStore");

function runJob(job) {
  jobStore.updateJob(job.id, { status: "running" });
  aiService
    .generateSyllabusSuggestion({
      ...job.params,
      onProgress: (progress) => jobStore.updateJob(job.id, { progress }),
      // Pipeline decision history → AI panel: guard rejections, grounding
      // gaps, repairs, alignment, dedupes. Users see WHAT happened and WHY
      // as a timeline instead of a vanishing toast.
      onEvent: (type, message) => jobStore.addJobEvent(job.id, type, message),
      // Final-on-delivery sections ship mid-run so users can review while
      // the grounded half still generates.
      onPartial: (partial) => jobStore.updateJob(job.id, { partialResult: partial }),
    })
    .then((result) => {
      // result is a parsed object (from parseAndValidate → JSON.parse), not a
      // pre-stringified JSON string. Storing the object lets res.json handle
      // escaping via JSON.stringify.
      jobStore.addJobEvent(job.id, "done", "Draft completed.");
      jobStore.updateJob(job.id, { status: "done", result });
    })
    .catch((error) => {
      jobStore.addJobEvent(job.id, "failed", error?.message || "Generation failed.");
      jobStore.updateJob(job.id, {
        status: "failed",
        error: error?.message || "Generation failed. Please try again.",
      });
    });
}

async function generateSyllabusSuggestion(req, res, next) {
  try {
    const params = req.body ?? {};

    if (!params.syllabusId && !params.courseId) {
      return next(new AppError("syllabusId or courseId is required", 400));
    }

    const job = jobStore.createJob(params);
    runJob(job);

    res.status(202).json({ jobId: job.id, status: "pending" });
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
    // Use res.json (JSON.stringify) — it escapes \n as \\n and all control
    // chars. Never build JSON via template literals or string concatenation,
    // which leaks literal newlines and breaks JSON.parse with "Bad control character".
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
