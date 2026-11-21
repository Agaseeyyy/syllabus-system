"use strict";
// §76 — LIVE verification driver, TEST FIXTURE ONLY.
// Usage: node live-run.mjs <caseId> <bookId,bookId,...> [instruction]
// No proposal apply, no user-draft write, no ai_config change. Cookie jar is a
// runtime artifact in /tmp and is never committed.
import fs from "node:fs";

const OUT = process.env.OUT_DIR || "/tmp/opencode/evidence-slot-fix/live";
const BASE = "http://127.0.0.1:5000/api/v1";
const BACKEND_LOG = process.env.BACKEND_LOG || "/tmp/opencode/evidence-slot-fix/backend.log";
const DRAFT_ID = "title_gate_fix_ita315_week67";
const cookie = fs.readFileSync(process.env.COOKIE_JAR || "/tmp/opencode/evidence-slot-fix/cookies.txt", "utf8").trim();
const caseId = process.argv[2] || "L1";
const selectedBookIds = (process.argv[3] || "").split(",").map(s => s.trim()).filter(Boolean);
const instruction = process.argv[4] || "add reference citation for week 6-7 in the learning plan";
const headers = { "Content-Type": "application/json", Cookie: cookie };
fs.mkdirSync(OUT, { recursive: true });

function asString(value) {
  if (value === null || value === undefined) return "";
  return typeof value === "string" ? value : String(value);
}
function normalizeContents(contents, structure) {
  const out = {};
  for (const variable of structure?.variables ?? []) out[variable.name] = asString(contents?.[variable.name]);
  for (const loop of structure?.loops ?? []) {
    const names = (loop.fields ?? []).map(field => field.name);
    const care = names.includes("show_care_week");
    out[loop.name] = (Array.isArray(contents?.[loop.name]) ? contents[loop.name] : []).map(row => {
      const record = row && typeof row === "object" ? row : {};
      const normalized = Object.fromEntries(names.map(name => [name, asString(record[name])]));
      for (const [key, value] of Object.entries(record)) if (key.startsWith("_") && typeof value === "string") normalized[key] = value;
      if (care) normalized.row_type = record.row_type === "care_week" ? "care_week" : "normal";
      if (Array.isArray(record.children)) normalized.children = record.children;
      return normalized;
    });
  }
  for (const [key, value] of Object.entries(contents ?? {})) if (key.startsWith("_")) out[key] = value;
  return out;
}
function weekRow(rows) {
  if (!Array.isArray(rows)) return null;
  return rows.find(row => row && String(row.time_frame || "").replace(/\s+/g, "").includes("6-7")) || null;
}

let logOffset = 0;
try { logOffset = fs.statSync(BACKEND_LOG).size; } catch {}

const draftRes = await fetch(`${BASE}/syllabus/${DRAFT_ID}`, { headers });
if (!draftRes.ok) throw new Error(`draft fetch ${draftRes.status}: ${(await draftRes.text()).slice(0, 300)}`);
const draft = await draftRes.json();
const structure = draft.template?.structure ?? { variables: [], loops: [] };
const currentContents = normalizeContents(draft.contents, structure);
const beforeRow = weekRow(currentContents.learning_plan);
const beforeReferences = beforeRow ? (beforeRow.references ?? "") : "<NO WEEK 6-7 ROW>";

const body = {
  syllabusId: draft.id,
  mode: "full",
  currentContents,
  instruction,
  withBookLookup: true,
  selectedBookIds,
  exclusiveBooks: true,
  standardsRevision: draft.standardsRevision,
  requestId: `${caseId}-week67slot-${Date.now()}`,
  baseUpdatedAt: draft.updatedAt,
};
fs.writeFileSync(`${OUT}/${caseId}-payload.json`, JSON.stringify(body, null, 2));

const t0 = Date.now();
const submitRes = await fetch(`${BASE}/ai/generate-syllabus`, { method: "POST", headers, body: JSON.stringify(body) });
const submitJson = await submitRes.json();
fs.writeFileSync(`${OUT}/${caseId}-submit.json`, JSON.stringify(submitJson, null, 2));
const jobId = submitJson.jobId ?? submitJson.id ?? submitJson.job?.id;
if (!jobId) throw new Error(`no jobId from submit (${submitRes.status}): ${JSON.stringify(submitJson).slice(0, 600)}`);

let job = null;
let polls = 0;
const deadline = Date.now() + (Number(process.env.MAX_WAIT_MS) || 480000);
while (Date.now() < deadline) {
  polls++;
  const pollRes = await fetch(`${BASE}/ai/generate-syllabus/${jobId}`, { headers });
  job = await pollRes.json();
  fs.writeFileSync(`${OUT}/${caseId}-poll-latest.json`, JSON.stringify(job, null, 2));
  if (["done", "failed", "cancelled", "canceled", "error"].includes(job.status)) break;
  await new Promise(resolve => setTimeout(resolve, 1500));
}
const durationMs = Date.now() - t0;
fs.writeFileSync(`${OUT}/${caseId}-poll-final.json`, JSON.stringify(job, null, 2));

try {
  const buffer = fs.readFileSync(BACKEND_LOG);
  fs.writeFileSync(`${OUT}/${caseId}-backend.log`, buffer.subarray(logOffset).toString("utf8"));
} catch (error) {
  fs.writeFileSync(`${OUT}/${caseId}-backend.log`, `<<log unavailable: ${error.message}>>`);
}

const proposal = job?.proposal || job?.result?.proposal || {};
const groups = proposal.groups || [];
const group = groups[0] || {};
const afterRow = weekRow(job?.result?.suggestion?.learning_plan);
const afterReferences = afterRow ? (afterRow.references ?? "") : "<NO WEEK 6-7 ROW IN SUGGESTION>";

const summary = {
  caseId, jobId, requestId: body.requestId, terminal: job?.status ?? "timeout",
  reasonCode: job?.reasonCode ?? job?.result?.reasonCode ?? null,
  durationMs, polls, mode: body.mode, instruction, selectedBookIds, exclusiveBooks: body.exclusiveBooks,
  baseUpdatedAt: body.baseUpdatedAt, standardsRevision: body.standardsRevision,
  proposalId: proposal.proposalId || null, proposalStatus: proposal.status || null,
  clarification: proposal.clarification || null,
  requiresClarification: proposal.requiresClarification ?? null,
  clarificationPrompt: proposal.clarificationPrompt ?? null,
  groupCount: groups.length,
  group: {
    id: group.id, targetSection: group.targetSection, operation: group.operation,
    operations: group.metadata?.operations ?? [],
    referenceEvidence: group.metadata?.referenceEvidence ?? [],
    referenceMapping: group.metadata?.referenceMapping ?? [],
    referenceReview: group.metadata?.referenceReview ?? [],
    selectionSummary: group.metadata?.selectionSummary ?? [],
    clarification: group.metadata?.clarification ?? null,
  },
  week6to7: { time_frame: beforeRow?.time_frame ?? null, references_before: beforeReferences,
    references_after: afterReferences, changed: beforeReferences !== afterReferences },
  events: (job?.events || []).map(event => ({ type: event.type, message: event.message })),
  error: job?.error ?? null,
};
fs.writeFileSync(`${OUT}/${caseId}-summary.json`, JSON.stringify(summary, null, 2));

const clarification = summary.clarification || {};
console.log(JSON.stringify({
  caseId, jobId, terminal: summary.terminal, reasonCode: summary.reasonCode,
  proposalId: summary.proposalId, proposalStatus: summary.proposalStatus,
  clarification: clarification && { kind: clarification.kind, reason: clarification.reason,
    bookIds: clarification.bookIds, supportedBookIds: clarification.supportedBookIds,
    gateDiagnostics: clarification.gateDiagnostics },
  groupTargetSection: summary.group.targetSection,
  operations: summary.group.operations.length,
  referenceEvidence: (summary.group.referenceEvidence || []).map(entry => ({ bookId: entry.bookId, title: entry.title, sourceType: entry.sourceType, citation: entry.citation })),
  week6to7: summary.week6to7,
  events: summary.events.map(event => event.message).filter(Boolean),
  durationMs, polls,
}, null, 2));
