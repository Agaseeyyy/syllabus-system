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
    // A newer submission for the same draft sets this on the superseded job.
    // The job is never aborted; only its eventual proposal is demoted so the
    // retry cannot surface a second user-visible proposal.
    superseded: false,
    // Flipped when a client actually polls a finished job. A proposal from a
    // job that completed but was never polled was never surfaced to anyone, so
    // a later submission for the same draft may demote it as an orphan.
    delivered: false,
    // Chunk-level progress for full-mode runs, e.g.
    // { steps: ["metadata","outcomes",...], done: ["metadata"], current: "outcomes", total: 4 }
    progress: null,
    // §138 Phase 1 — additive per-phase wall timings for the AI status panel.
    // [{ name, startedAt, ms, endedAt?, route?, units? }] in run order, upserted
    // by name. Absent-to-consumers as `undefined` in publicView, so the old
    // contract is unchanged for jobs that never emit a phase_timing event.
    phases: [],
    // §68 instrumentation-only terminal week-gap summary. Absent (null) unless
    // the §66 fallback actually ran, so disabled/FAILED-early runs are unchanged.
    weekGapDiagnostics: null,
    // Pipeline decision events, newest last:
    // { at, type, message } — types: guard_rejected | chunk_done |
    // grounding_gap | repaired | aligned | deduped | failed
    events: [],
    // Final-on-delivery sections shipped mid-run so users can review while
    // the grounded half (plan + references) still generates. Replaced by
    // the full result on completion.
    partialResult: null,
    // §145 — the content proposal can be surfaced before the deferred
    // references pass finishes. These additive fields keep the first job's
    // single-proposal contract intact while the second proposal lands.
    citationsPending: false,
    referencesProposal: null,
    citationsError: null,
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

/**
 * Upsert one additive phase timing into a job. Keyed by `name` (the
 * phase_timing `phase`), so repeated phases replace rather than duplicate.
 * Never throws for unknown jobs or malformed input — instrumentation only.
 * @returns {boolean} whether the phase was recorded
 */
function updateJobPhase(jobId, phase) {
  const job = jobs.get(jobId);
  if (!job || !phase || typeof phase !== "object") return false;
  const name = String(phase.name ?? phase.phase ?? "").trim();
  if (!name) return false;
  const entry = {
    name,
    startedAt: phase.startedAt ?? null,
    endedAt: phase.endedAt ?? null,
    ms: Math.max(0, Number(phase.ms) || 0),
    ...(phase.route == null ? {} : { route: phase.route }),
    ...(phase.units == null ? {} : { units: phase.units }),
  };
  const index = job.phases.findIndex(item => item.name === name);
  if (index >= 0) job.phases[index] = { ...job.phases[index], ...entry };
  else job.phases.push(entry);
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

/**
 * Mark jobs still running for a syllabus as superseded by a newer submission.
 * The jobs keep running server-side; their proposal is demoted when it lands.
 * @returns {string[]} ids of the jobs that were superseded
 */
function supersedeRunningJobsForSyllabus(syllabusId) {
  if (!syllabusId) return [];
  const superseded = [];
  for (const job of jobs.values()) {
    if (job.params?.syllabusId !== syllabusId) continue;
    if (!["pending", "running"].includes(job.status)) continue;
    job.superseded = true;
    job.updatedAt = Date.now();
    superseded.push(job.id);
  }
  return superseded;
}

/** Record that a client actually observed a finished job's result. */
function markJobDelivered(jobId) {
  const job = jobs.get(jobId);
  if (!job || job.status !== "done") return false;
  job.delivered = true;
  job.updatedAt = Date.now();
  return true;
}

/**
 * Completed jobs whose proposal was never polled by a client. A retry for the
 * same draft demotes these: the job finished, but nobody ever saw its proposal.
 * Jobs whose result WAS polled are left alone — that proposal is legitimate.
 */
function unsurfacedProposalsForSyllabus(syllabusId) {
  if (!syllabusId) return [];
  const found = [];
  for (const job of jobs.values()) {
    if (job.params?.syllabusId !== syllabusId || job.status !== "done" || job.delivered || job.demoted) continue;
    const proposalId = job.result?.proposal?.proposalId;
    if (!proposalId) continue;
    job.superseded = true;
    job.demoted = true;
    found.push({ jobId: job.id, proposalId });
  }
  return found;
}

/**
 * §145 — the content proposal was surfaced; a references proposal is still
 * being planned. Works on a `done` job without reopening its status.
 */
function markCitationsPending(jobId, contentProposalId = null) {
  const job = jobs.get(jobId);
  if (!job) return false;
  job.citationsPending = true;
  job.contentProposalId = contentProposalId;
  job.referencesProposal = null;
  job.citationsError = null;
  job.updatedAt = Date.now();
  return true;
}

/** Attach the second immutable proposal to the already-done job. */
function attachReferencesProposal(jobId, proposal) {
  const job = jobs.get(jobId);
  if (!job) return false;
  job.citationsPending = false;
  job.referencesProposal = proposal ?? null;
  job.citationsError = null;
  job.updatedAt = Date.now();
  return true;
}

/** Honest terminal for a failed references pass; content stays valid. */
function markCitationsFailed(jobId, reason = "unknown") {
  const job = jobs.get(jobId);
  if (!job) return false;
  job.citationsPending = false;
  job.citationsError = String(reason).slice(0, 300);
  job.updatedAt = Date.now();
  return true;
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
    // §138 — only present once at least one phase_timing event was emitted.
    phases: job.phases?.length ? job.phases : undefined,
    events: job.events ?? undefined,
    // §68 — structured week-gap detail, present for done AND failed runs.
    weekGapDiagnostics: job.weekGapDiagnostics ?? undefined,
    partialResult: job.status === "running" ? (job.partialResult ?? undefined) : undefined,
    // §145 — additive two-proposal contract; absent on every legacy job.
    citationsPending: job.citationsPending ? true : undefined,
    referencesProposal: job.referencesProposal ?? undefined,
    citationsError: job.citationsError ?? undefined,
    error: job.status === "failed" ? job.error : undefined,
    reasonCode: job.status === "failed" ? job.reasonCode : undefined,
    requiresClarification: job.status === "failed" ? Boolean(job.requiresClarification) : undefined,
    clarificationPrompt: job.status === "failed" ? job.clarificationPrompt ?? null : undefined,
    // PROMPT-ONLY clarification descriptor (handoff §50). Extra optional fields
    // on the terminal failure shape: null/absent = today's plain-text behavior.
    clarificationKind: job.status === "failed" ? job.clarificationKind ?? null : undefined,
    clarificationAction: job.status === "failed" ? job.clarificationAction ?? null : undefined,
    retryable: job.status === "failed" ? Boolean(job.retryable) : undefined,
    resetAt: job.status === "failed" ? job.resetAt : undefined,
  };
}

module.exports = { createJob, getJob, updateJob, addJobEvent, updateJobPhase, supersedeRunningJobsForSyllabus, markJobDelivered, unsurfacedProposalsForSyllabus, markCitationsPending, attachReferencesProposal, markCitationsFailed, publicView };
