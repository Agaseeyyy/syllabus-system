"use strict";
// §74 live driver — TEST fixture only. Usage: node live-run.mjs <case-config.json>
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const pg = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/pg");
const url = fs.readFileSync("/tmp/opencode/rerun-determinism/.dburl", "utf8").trim();
const COOKIE = fs.readFileSync("/tmp/opencode/title-gate-fix/cookies.txt", "utf8").trim();
const BASE = "http://127.0.0.1:5000/api/v1";
const TMP = "/tmp/opencode/bundle-reason-fix";
const RECORDS = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/test-records/bundle-reason-fix";
const cfg = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const headers = { "Content-Type": "application/json", Cookie: COOKIE, Accept: "application/json" };

const asString = v => v == null ? "" : typeof v === "string" ? v : String(v);
function normalizeContents(contents, structure) {
  const out = {};
  for (const variable of structure?.variables ?? []) out[variable.name] = asString(contents?.[variable.name]);
  for (const loop of structure?.loops ?? []) {
    const names = (loop.fields ?? []).map(f => f.name);
    const care = names.includes("show_care_week");
    out[loop.name] = (Array.isArray(contents?.[loop.name]) ? contents[loop.name] : []).map(row => {
      const record = row && typeof row === "object" ? row : {};
      const normalized = Object.fromEntries(names.map(n => [n, asString(record[n])]));
      for (const [k, v] of Object.entries(record)) if (k.startsWith("_") && typeof v === "string") normalized[k] = v;
      if (care) normalized.row_type = record.row_type === "care_week" ? "care_week" : "normal";
      if (Array.isArray(record.children)) normalized.children = record.children;
      return normalized;
    });
  }
  for (const [k, v] of Object.entries(contents ?? {})) if (k.startsWith("_")) out[k] = v;
  return out;
}

const before = await (async () => {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  const { rows } = await client.query("select \"updatedAt\", contents from syllabus where id=$1", [cfg.draftId]);
  await client.end();
  if (!rows[0]) throw new Error(`fixture not found: ${cfg.draftId}`);
  return rows[0];
})();

const draftRes = await fetch(`${BASE}/syllabus/${cfg.draftId}`, { headers });
if (!draftRes.ok) throw new Error(`draft fetch ${draftRes.status}: ${(await draftRes.text()).slice(0, 300)}`);
const draft = await draftRes.json();
const structure = draft.template?.structure ?? { variables: [], loops: [] };
const body = {
  syllabusId: draft.id,
  mode: cfg.mode ?? "full",
  ...(cfg.includeKeys ? { includeKeys: cfg.includeKeys } : {}),
  currentContents: normalizeContents(draft.contents, structure),
  instruction: cfg.instruction ?? "",
  withBookLookup: cfg.withBookLookup ?? true,
  selectedBookIds: cfg.selectedBookIds ?? [],
  exclusiveBooks: cfg.exclusiveBooks ?? false,
  standardsRevision: draft.standardsRevision,
  requestId: `${cfg.caseId}-bundle-reason-${Date.now()}`,
  baseUpdatedAt: draft.updatedAt,
};
fs.writeFileSync(`${TMP}/${cfg.caseId}-payload.json`, JSON.stringify(body, null, 2));

const t0 = Date.now();
const submitRes = await fetch(`${BASE}/ai/generate-syllabus`, { method: "POST", headers, body: JSON.stringify(body) });
const submitJson = await submitRes.json();
fs.writeFileSync(`${TMP}/${cfg.caseId}-submit.json`, JSON.stringify(submitJson, null, 2));
const jobId = submitJson.jobId ?? submitJson.id ?? submitJson.job?.id;
if (!jobId) throw new Error(`no jobId from submit: ${JSON.stringify(submitJson).slice(0, 800)}`);

let job = null;
let polls = 0;
while (Date.now() - t0 < (cfg.maxWaitMs ?? 300000)) {
  await new Promise(resolve => setTimeout(resolve, 1500));
  polls++;
  const pollRes = await fetch(`${BASE}/ai/generate-syllabus/${jobId}`, { headers });
  job = await pollRes.json();
  fs.writeFileSync(`${TMP}/${cfg.caseId}-poll.json`, JSON.stringify(job, null, 2));
  if (["done", "failed", "cancelled", "canceled", "error"].includes(job?.status)) break;
}
const groups = job?.proposal?.groups ?? [];
const mappings = groups.flatMap(group => (group.metadata?.referenceMapping ?? []).map(m => ({
  section: group.targetSection, rowIndex: m.rowIndex, status: m.status,
  sources: (m.sources ?? []).map(s => s.bookId), citations: m.renderedCitations,
  gaps: (m.gaps ?? []).map(g => `${g.status}:${g.reason}`),
  gateDiagnostics: group.metadata?.clarification?.gateDiagnostics ?? null,
})));
const question = job?.proposal?.clarification ?? groups.find(g => g.metadata?.clarification)?.metadata?.clarification ?? null;
const summary = {
  caseId: cfg.caseId, jobId, terminal: job?.status ?? "timeout", durationMs: Date.now() - t0, polls,
  mode: body.mode, includeKeys: body.includeKeys ?? null, instruction: body.instruction,
  selectedBookIds: body.selectedBookIds, exclusiveBooks: body.exclusiveBooks,
  proposalId: job?.proposal?.proposalId ?? null,
  groupSections: groups.map(g => g.targetSection), mappings,
  clarification: question ? { kind: question.kind, reason: question.reason, bookIds: question.bookIds,
    supportedBookIds: question.supportedBookIds, gateDiagnostics: question.gateDiagnostics ?? null } : null,
  reasonCode: job?.reasonCode ?? null, error: job?.error ?? null,
  events: (job?.events ?? []).map(e => `${e.type}: ${String(e.message).slice(0, 220)}`),
};
for (const dir of [TMP, RECORDS]) fs.writeFileSync(`${dir}/job-${cfg.caseId}.json`, JSON.stringify({ ...summary, fullBody: job }, null, 2));
fs.writeFileSync(`${RECORDS}/${cfg.caseId}-summary.json`, JSON.stringify(summary, null, 2));
const after = await (async () => {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  const { rows } = await client.query("select \"updatedAt\", contents from syllabus where id=$1", [cfg.draftId]);
  await client.end();
  return rows[0];
})();
const weekBefore = before.contents?.learning_plan?.[3] ?? {};
const weekAfter = after.contents?.learning_plan?.[3] ?? {};
const rowDiff = Object.keys({ ...weekBefore, ...weekAfter }).filter(k => JSON.stringify(weekBefore[k]) !== JSON.stringify(weekAfter[k]))
  .map(k => ({ field: k, before: String(weekBefore[k] ?? "").slice(0, 400), after: String(weekAfter[k] ?? "").slice(0, 400) }));
fs.writeFileSync(`${RECORDS}/${cfg.caseId}-row-diff.json`, JSON.stringify({
  fixture: cfg.draftId, updatedAtBefore: before.updatedAt, updatedAtAfter: after.updatedAt,
  weekRow: 3, weekFrame: weekAfter.time_frame, diff: rowDiff,
}, null, 2));
console.log(JSON.stringify({ ...summary, events: summary.events.slice(-10), rowDiff,
  updatedAtChanged: String(before.updatedAt) !== String(after.updatedAt) }, null, 2));
