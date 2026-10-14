"use strict";

// In-memory store for asynchronous syllabus-generation jobs.
//
// The server accepts a generation request immediately with status 202 and runs it in the background.
// Clients poll GET /generate-syllabus/:jobId until the job finishes.
// This non-blocking request design lets the queue absorb request bursts without gateway timeouts.
//
// Memory state note: jobs stay in process memory like other AI module state.
// Jobs do not survive process restarts.
// The server reports missing polled jobs as failed so the client can retry.
// This approach is safe for single-instance deployments.

const crypto = require("crypto");

const jobs = new Map(); // jobId -> job

const TTL_MS = Number(process.env.AI_JOB_TTL_MS) || 30 * 60 * 1000; // 30 min

// Event ring buffer records pipeline actions and reasons for the AI status panel.
// Users see guard rejections, grounding checks, and repairs in a persistent history.
// A maximum cap prevents unbounded memory growth.
const MAX_EVENTS_PER_JOB = 50;

function createJob(params) {
  const id = crypto.randomBytes(12).toString("hex");
  const job = {
    id,
    status: "pending", // pending | running | done | failed
    params,
    result: null,
    error: null,
    retryable: false,
    resetAt: null,
    // Chunk-level progress for full-mode runs, e.g.
    // { steps: ["metadata","outcomes",...], done: ["metadata"], current: "outcomes", total: 4 }
    progress: null,
    // Pipeline decision events, newest last:
    // { at, type, message } — types: guard_rejected | chunk_done |
    // grounding_gap | repaired | aligned | deduped | failed
    events: [],
    // Final-on-delivery sections shipped mid-run so users can review while
    // the grounded half (plan + references) still generates. Replaced by
    // the full result on completion.
    partialResult: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  jobs.set(id, job);
  return job;
}

/**
 * Append a pipeline event to a job's history (cap: last MAX_EVENTS_PER_JOB).
 * @param {string} jobId - target job
 * @param {string} type - machine-readable event type
 * @param {string} message - human-readable line for the AI panel
 * @returns {boolean} whether the event was recorded
 */
function addJobEvent(jobId, type, message) {
  const job = jobs.get(jobId);
  if (!job) return false;
  job.events.push({ at: new Date().toISOString(), type, message: String(message).slice(0, 300) });
  if (job.events.length > MAX_EVENTS_PER_JOB) {
    job.events = job.events.slice(-MAX_EVENTS_PER_JOB);
  }
  job.updatedAt = Date.now();
  return true;
}

function getJob(id) {
  const job = jobs.get(id);
  if (!job) return null;
  // Expire stale jobs so memory can't grow unbounded.
  if (job.status !== "done" && job.status !== "failed" && Date.now() - job.createdAt > TTL_MS) {
    job.status = "failed";
    job.error = "Generation timed out. Please try again.";
    job.updatedAt = Date.now();
  }
  return job;
}

function updateJob(id, patch) {
  const job = jobs.get(id);
  if (!job) return null;
  if (["done", "failed"].includes(job.status)) return job;
  // Store objects, not pre-stringified JSON. If a caller accidentally passes
  // a JSON string containing literal control chars, parse it so the object is
  // stored — res.json's JSON.stringify will then correctly escape \n as \\n.
  const safePatch = { ...patch };
  if (typeof safePatch.result === "string") {
    const t = safePatch.result.trim();
    if ((t.startsWith("{") && t.endsWith("}")) || (t.startsWith("[") && t.endsWith("]"))) {
      try {
        safePatch.result = JSON.parse(t);
      } catch (_) {
        // leave as string — res.json will escape control chars via JSON.stringify
      }
    }
  }
  Object.assign(job, safePatch, { updatedAt: Date.now() });
  return job;
}

function publicView(job) {
  if (!job) return null;
  for (const group of job.result?.proposal?.groups ?? []) {
    if (group.authorization?.mode !== "document_operations" || group.metadata?.operations?.every(operation => operation.location)) continue;
    group.metadata = { ...group.metadata, operations: require("./generation/operation-executor").operationReviewMetadata(group, job.params.currentContents[group.targetSection]) };
  }
  // Return plain object for res.json; Express will JSON.stringify it, which
  // escapes \n, \r, \t and other control chars as \\n etc. — never build JSON
  // via string concatenation/template literals.
  return {
    id: job.id,
    status: job.status,
    standardsRevision: job.standardsRevision ?? job.params?.standardsRevision,
    result: job.status === "done" ? job.result : undefined,
    proposal: job.status === "done" ? (job.result?.proposal ?? undefined) : undefined,
    contractVersion: job.status === "done" ? (job.result?.contractVersion ?? 2) : 2,
    progress: job.progress ?? undefined,
    events: job.events ?? undefined,
    partialResult: job.status === "running" ? (job.partialResult ?? undefined) : undefined,
    error: job.status === "failed" ? job.error : undefined,
    reasonCode: job.status === "failed" ? job.reasonCode : undefined,
    requiresClarification: job.status === "failed" ? Boolean(job.requiresClarification) : undefined,
    clarificationPrompt: job.status === "failed" ? job.clarificationPrompt ?? null : undefined,
    retryable: job.status === "failed" ? Boolean(job.retryable) : undefined,
    resetAt: job.status === "failed" ? job.resetAt : undefined,
  };
}

module.exports = { createJob, getJob, updateJob, addJobEvent, publicView };
