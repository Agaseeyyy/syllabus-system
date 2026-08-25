const { AppError } = require("../../shared/utils/AppError");
const aiService = require("./ai.service");
const jobStore = require("./jobStore");

function runJob(job) {
  jobStore.updateJob(job.id, { status: "running" });
  aiService
    .generateSyllabusSuggestion(job.params)
    .then((result) => {
      try {
        const r = result && result.suggestion ? result.suggestion : result;
        const lens = Object.fromEntries(Object.entries(r ?? {}).map(([k, v]) => [k, Array.isArray(v) ? 'arr:' + v.length : typeof v === 'string' ? 'str:' + v.length : typeof v]));
        console.log('[AI JOB DEBUG] ' + job.id + ' ' + JSON.stringify(lens).slice(0, 600));
      } catch (e) {}
      jobStore.updateJob(job.id, { status: "done", result });
    })
    .catch((error) => {
      console.log('[AI JOB FAILED] ' + job.id + ' ' + String(error?.message || '').slice(0, 300));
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
    console.log('[AI JOB] created ' + job.id + ' mode=' + (params.mode || 'full') + ' syllabusId=' + (params.syllabusId || ''));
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
