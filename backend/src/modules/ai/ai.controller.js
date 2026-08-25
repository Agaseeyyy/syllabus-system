const { AppError } = require("../../shared/utils/AppError");
const aiService = require("./ai.service");
const jobStore = require("./jobStore");

function runJob(job) {
  jobStore.updateJob(job.id, { status: "running" });
  aiService
    .generateSyllabusSuggestion(job.params)
    .then((result) => {
      jobStore.updateJob(job.id, { status: "done", result });
    })
    .catch((error) => {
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
