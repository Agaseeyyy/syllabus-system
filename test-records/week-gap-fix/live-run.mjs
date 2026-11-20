"use strict";
// §66 live matrix driver. Reads a fresh cookie jar written by refresh-login.mjs.
// Usage: node live-run.mjs <case-config.json>
import fs from "node:fs";

const BASE = "http://127.0.0.1:5000/api/v1";
const cookie = fs.readFileSync("/tmp/opencode/week-gap-fix/cookies.txt", "utf8").trim();
const cfg = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const headers = { "Content-Type": "application/json", Cookie: cookie };

function asString(v) {
  if (v === null || v === undefined) return "";
  return typeof v === "string" ? v : String(v);
}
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
  // Populate bound course metadata from the draft's course record.
  const course = cfg.course ?? {};
  const values = { course_title: course.title ?? "", course_code: course.courseCode ?? "", course_description: course.description ?? "",
    credit_units: course.units == null ? "" : String(course.units) };
  for (const variable of structure?.variables ?? []) {
    if (typeof out[variable.name] === "string" && !out[variable.name].trim() && variable.binding && values[variable.binding] !== undefined) {
      out[variable.name] = values[variable.binding];
    }
  }
  return out;
}

const draftRes = await fetch(`${BASE}/syllabus/${cfg.draftId}`, { headers: { Cookie: cookie } });
if (!draftRes.ok) throw new Error(`draft fetch ${draftRes.status}: ${(await draftRes.text()).slice(0, 300)}`);
const draft = await draftRes.json();
const structure = draft.template?.structure ?? { variables: [], loops: [] };
const currentContents = normalizeContents(draft.contents, structure);
const body = {
  syllabusId: draft.id,
  mode: cfg.mode,
  ...(cfg.includeKeys ? { includeKeys: cfg.includeKeys } : {}),
  currentContents,
  instruction: cfg.instruction ?? "",
  withBookLookup: cfg.withBookLookup ?? true,
  selectedBookIds: cfg.selectedBookIds ?? [],
  exclusiveBooks: cfg.exclusiveBooks ?? false,
  standardsRevision: draft.standardsRevision,
  requestId: `${cfg.caseId}-${Date.now()}`,
  baseUpdatedAt: draft.updatedAt,
  ...(cfg.contextSections ? { contextSections: cfg.contextSections } : {}),
};
fs.writeFileSync(`/tmp/opencode/week-gap-fix/${cfg.caseId}-payload.json`, JSON.stringify(body, null, 2));

const t0 = Date.now();
const submitRes = await fetch(`${BASE}/ai/generate-syllabus`, { method: "POST", headers, body: JSON.stringify(body) });
const submitJson = await submitRes.json();
fs.writeFileSync(`/tmp/opencode/week-gap-fix/${cfg.caseId}-submit.json`, JSON.stringify(submitJson, null, 2));
const jobId = submitJson.jobId ?? submitJson.id ?? submitJson.job?.id;
if (!jobId) throw new Error(`no jobId from submit: ${JSON.stringify(submitJson).slice(0, 500)}`);

let job = null;
const deadline = Date.now() + (cfg.maxWaitMs ?? 420000);
let pollCount = 0;
while (Date.now() < deadline) {
  const pollRes = await fetch(`${BASE}/ai/generate-syllabus/${jobId}`, { headers: { Cookie: cookie } });
  job = await pollRes.json();
  pollCount++;
  fs.writeFileSync(`/tmp/opencode/week-gap-fix/${cfg.caseId}-poll.json`, JSON.stringify(job, null, 2));
  if (["done", "failed", "cancelled", "canceled", "error"].includes(job.status)) break;
  await new Promise(resolve => setTimeout(resolve, 1500));
}
const durationMs = Date.now() - t0;
const groups = job?.proposal?.groups ?? [];
const summary = {
  caseId: cfg.caseId, jobId, terminal: job?.status ?? "timeout", durationMs, pollCount,
  mode: cfg.mode, includeKeys: cfg.includeKeys ?? null, instruction: cfg.instruction ?? "",
  selectedBookIds: cfg.selectedBookIds ?? [], flag: process.env.REFERENCE_WEEK_GAP_DISCOVERY ?? "unset(default true)",
  groupCount: groups.length,
  groupSections: groups.map(group => group.targetSection),
  groupsWithDiagnostics: groups.filter(group => group.metadata?.weekGapDiscovery).map(group => ({ section: group.targetSection, ...group.metadata.weekGapDiscovery })),
  weekMappings: groups.filter(group => group.metadata?.referenceMapping?.length).map(group => ({
    section: group.targetSection,
    rows: group.metadata.referenceMapping.map(mapping => ({ rowIndex: mapping.rowIndex, status: mapping.status,
      citationCount: mapping.renderedCitations?.length ?? 0, gaps: (mapping.gaps ?? []).map(gap => `${gap.status}:${gap.reason}`) })),
  })),
  error: job?.error ?? null, reasonCode: job?.reasonCode ?? null,
  eventCount: job?.events?.length ?? 0,
  weekGapEvents: (job?.events ?? []).filter(event => /week-gap|§66/i.test(event.message ?? "")).map(event => event.message),
};
fs.writeFileSync(`/tmp/opencode/week-gap-fix/${cfg.caseId}-summary.json`, JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
