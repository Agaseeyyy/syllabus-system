const { randomUUID, createHash } = require("node:crypto");
const { AppError } = require("../../../shared/utils/AppError");

// Like copilot jobs, revision jobs are process-local. Keep only completed jobs
// for 30 minutes; never expire a running write and accidentally start it twice.
const jobs = new Map();
const pending = [];
const retentionMs = 30 * 60 * 1000;
let running = false;

async function drain() {
  if (running) return;
  running = true;
  try {
    while (pending.length) {
      const job = pending.shift();
      job.status = "running";
      try {
        job.result = await require("../syllabus.service").createDraftFromRepository(job.data, { creatorId: job.actor.id, actor: job.actor });
        job.status = "done";
      } catch (error) {
        console.error(`[repository-revision] job=${job.id} source=${job.data.sourceRepositoryId}`, error);
        job.status = "failed";
        job.error = error.status < 500 || error.expose === true ? error.message : "Repository revision creation failed. Please try again shortly.";
      }
      job.finishedAt = Date.now();
      // Only the owner and completed result are needed after delivery.
      delete job.actor;
      delete job.data;
    }
  } finally { running = false; }
}

function startRepositoryRevision(data, actor) {
  for (const [id, job] of jobs) if (job.finishedAt && Date.now() - job.finishedAt > retentionMs) jobs.delete(id);
  const key = createHash("sha256").update(JSON.stringify([actor.id, data])).digest("hex");
  const existing = [...jobs.values()].find(job => job.key === key && ["pending", "running"].includes(job.status));
  if (existing) return view(existing);
  if (pending.length >= 20) throw new AppError("Repository revisions are busy. Please try again shortly.", 429);
  const job = { id: randomUUID(), key, ownerId: actor.id, actor: structuredClone(actor), data: structuredClone(data), status: "pending" };
  jobs.set(job.id, job);
  pending.push(job);
  void drain();
  return view(job);
}

function view(job) {
  return { jobId: job.id, status: job.status,
    ...(job.status === "done" ? { resources: job.result } : {}),
    ...(job.status === "failed" ? { error: job.error } : {}) };
}

function getRepositoryRevision(id, actor) {
  const job = jobs.get(id);
  if (!job || job.ownerId !== actor.id || job.finishedAt && Date.now() - job.finishedAt > retentionMs) {
    throw new AppError("Revision job is unavailable. Check your drafts before starting another revision.", 404);
  }
  return view(job);
}

module.exports = { startRepositoryRevision, getRepositoryRevision };
