"use strict";

const { randomUUID } = require("node:crypto");
const { AppError } = require("../../../shared/utils/AppError");
const { initialImportProgress } = require("../import/import-progress");

// Process-local import jobs, matching the AI generation job contract: POST
// returns a job id immediately, the client polls for real stage progress.
// Jobs do not survive a process restart and are retained for 30 minutes.
const jobs = new Map();
const retentionMs = 30 * 60 * 1000;

function cleanup() {
  for (const [id, job] of jobs) {
    if (job.finishedAt && Date.now() - job.finishedAt > retentionMs) jobs.delete(id);
  }
}

function view(job) {
  return {
    jobId: job.id,
    status: job.status,
    progress: job.progress,
    timing: {
      createdAt: job.createdAt,
      // Pending jobs have not started; the client falls back to createdAt.
      startedAt: job.startedAt ?? null,
      updatedAt: job.updatedAt,
      serverNow: Date.now(),
      steps: job.stepTimings.map((step) => ({ ...step })),
    },
    ...(job.status === "done" ? { result: { ok: true, resources: job.result } } : {}),
    ...(job.status === "failed" ? { error: job.error } : {}),
  };
}

function startStep(job, current, at) {
  if (!current) return;
  job.currentStep = current;
  job.stepTimings.push({ name: current, startedAt: at, endedAt: null, ms: 0 });
}

function finishStep(job, at) {
  const open = job.stepTimings[job.stepTimings.length - 1];
  if (!open || open.endedAt !== null) return;
  open.endedAt = at;
  open.ms = Math.max(0, at - open.startedAt);
}

function recordProgress(job, progress) {
  const at = Date.now();
  if (progress.current !== job.currentStep) {
    finishStep(job, at);
    startStep(job, progress.current, at);
  }
  job.progress = progress;
  job.updatedAt = at;
}

async function run(job) {
  job.status = "running";
  job.startedAt = Date.now();
  job.updatedAt = job.startedAt;
  startStep(job, job.progress?.current ?? null, job.startedAt);
  try {
    const service = require("./syllabus-import.service");
    job.result = await service.importAndCreateDraft({
      file: job.file,
      body: job.body,
      user: job.user,
      onProgress: (progress) => recordProgress(job, progress),
    });
    job.status = "done";
  } catch (error) {
    console.error(`[syllabus-import] job=${job.id}`, error);
    // Client errors are actionable, and the import module marks deterministic
    // 502s (mapping output too large/unreadable) with expose=true so their real
    // message reaches the dialog instead of being masked.
    const exposed = error?.status && (error.status < 500 || error.expose === true);
    job.error = exposed ? error.message : "Import failed. Please try again.";
    job.status = "failed";
  } finally {
    job.finishedAt = Date.now();
    job.updatedAt = job.finishedAt;
    finishStep(job, job.finishedAt);
    delete job.file;
    delete job.body;
    delete job.user;
  }
}

function startImportJob({ file, body, user }) {
  cleanup();
  if (!file) throw new AppError("A file upload is required.", 400);
  const job = {
    id: randomUUID(),
    ownerId: user.id,
    file,
    body: { ...(body ?? {}) },
    user,
    status: "pending",
    progress: initialImportProgress(),
    result: null,
    error: null,
    createdAt: Date.now(),
    startedAt: null,
    updatedAt: Date.now(),
    finishedAt: null,
    currentStep: null,
    stepTimings: [],
  };
  jobs.set(job.id, job);
  // Let the 202 response flush before the parser starts.
  setImmediate(() => { void run(job); });
  return view(job);
}

function getImportJob(id, user) {
  cleanup();
  const job = jobs.get(id);
  if (!job || job.ownerId !== user.id) {
    throw new AppError("Import job not found or expired. Start the import again.", 404);
  }
  return view(job);
}

module.exports = { startImportJob, getImportJob };
