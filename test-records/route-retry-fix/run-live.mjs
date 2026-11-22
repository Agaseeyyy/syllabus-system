"use strict";
// §80 live verification — TEST FIXTURES ONLY. No apply endpoint, no source/DB
// writes beyond proposal generation. At most 6 submissions in this batch.
// Usage: node run-live.mjs <R1|R2|R3|R4|R5|R6>
import fs from "node:fs";
import path from "node:path";
import { refresh, api, write, now, OUT } from "./lib.mjs";

const SPECS = {
  R1: { path: "M8", fixture: "fixture-clone.json", mode: "segment", includeKeys: ["learning_plan"],
    instruction: "Regenerate the Learning Plan.", selectedBookIds: [], exclusiveBooks: false },
  R2: { path: "M8", fixture: "fixture-clone.json", mode: "segment", includeKeys: ["learning_plan"],
    instruction: "Regenerate the Learning Plan.", selectedBookIds: [], exclusiveBooks: false },
  R3: { path: "M8", fixture: "fixture-clone.json", mode: "segment", includeKeys: ["learning_plan"],
    instruction: "Regenerate the Learning Plan.", selectedBookIds: [], exclusiveBooks: false },
  R4: { path: "M7", fixture: "fixture-clone.json", mode: "segment", includeKeys: ["course_outcomes"],
    instruction: "Improve the academic tone without changing the meaning.", selectedBookIds: [], exclusiveBooks: false },
  R5: { path: "M7", fixture: "fixture-clone.json", mode: "segment", includeKeys: ["course_outcomes"],
    instruction: "Improve the academic tone without changing the meaning.", selectedBookIds: [], exclusiveBooks: false },
  R5b: { path: "M7", fixture: "fixture-clone.json", mode: "segment", includeKeys: ["course_outcomes"],
    instruction: "Improve the academic tone without changing the meaning.", selectedBookIds: [], exclusiveBooks: false },
  R6: { path: "REGRESSION", fixture: "fixture-clone.json", mode: "segment", includeKeys: ["learning_plan"],
    instruction: "add reference citation for week 6-7 in the learning plan.",
    selectedBookIds: ["cmu1poagp0c6lf18kcsys135p"], exclusiveBooks: true },
};
const label = process.argv[2];
const spec = SPECS[label];
if (!spec) { console.error("usage: node run-live.mjs R1|R2|R3|R4|R5|R6"); process.exit(2); }

const fixture = JSON.parse(fs.readFileSync(path.join(OUT, spec.fixture), "utf8"));
const structure = fixture.template.structure;
function toStringValue(v) { return v == null ? "" : typeof v === "string" ? v : String(v); }
function normalizeDraftContents(contents) {
  const normalized = {};
  for (const variable of structure.variables ?? []) normalized[variable.name] = toStringValue(contents[variable.name]);
  for (const loop of structure.loops ?? []) {
    const allFields = loop.fields ?? [];
    if (!allFields.length) continue;
    const names = allFields.map(f => f.name);
    normalized[loop.name] = (Array.isArray(contents[loop.name]) ? contents[loop.name] : []).map(row => {
      const record = row && typeof row === "object" && !Array.isArray(row) ? row : {};
      const out = Object.fromEntries(names.map(name => [name, toStringValue(record[name])]));
      for (const key of Object.keys(record)) if (key.startsWith("_") && typeof record[key] === "string") out[key] = record[key];
      if (Array.isArray(record.children)) out.children = record.children;
      return out;
    });
  }
  for (const [key, value] of Object.entries(contents ?? {})) if (key.startsWith("_")) normalized[key] = value;
  return normalized;
}
const currentContents = normalizeDraftContents(fixture.contents);
const contextSections = spec.mode === "segment"
  ? Object.fromEntries(Object.entries(currentContents).filter(([key]) => !spec.includeKeys.includes(key))) : undefined;
const body = {
  syllabusId: fixture.id, mode: spec.mode,
  ...(spec.mode === "segment" ? { includeKeys: spec.includeKeys } : {}),
  ...(contextSections ? { contextSections } : {}),
  currentContents, instruction: spec.instruction, withBookLookup: true,
  ...(spec.selectedBookIds.length ? { selectedBookIds: spec.selectedBookIds } : {}),
  exclusiveBooks: spec.exclusiveBooks,
  standardsRevision: fixture.standardsRevision ?? undefined,
  requestId: `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  baseUpdatedAt: new Date(fixture.updatedAt).toISOString(),
};
write(`${label}-payload.json`, body);
if (process.env.DRY === "1") {
  console.log(JSON.stringify({ label, path: spec.path, instruction: spec.instruction, requestId: body.requestId }));
  process.exit(0);
}

const t0 = Date.now();
let meta;
try {
  await refresh();
  const submit = await api("/ai/generate-syllabus", { method: "POST", body });
  write(`${label}-submit.json`, { status: submit.status, json: submit.json, text: submit.text });
  const jobId = submit.json?.jobId ?? null;
  if (!jobId) {
    meta = { label, path: spec.path, terminal: "submit_failed", submitStatus: submit.status, jobId: null,
      durationMs: Date.now() - t0, error: submit.text.slice(0, 1000), startedAt: new Date(t0).toISOString(), endedAt: now() };
    write(`${label}-meta.json`, meta);
    console.log(JSON.stringify({ ...meta, console: true }));
    process.exit(0);
  }
  await refresh();
  const pollLog = [];
  let job = null, poll = null;
  const deadline = Date.now() + 8 * 60 * 1000;
  while (Date.now() < deadline) {
    poll = await api(`/ai/generate-syllabus/${jobId}`);
    job = poll.json;
    pollLog.push({ at: now(), status: poll.status, jobStatus: job?.status ?? null, elapsedMs: Date.now() - t0 });
    write(`${label}-poll-latest.json`, job ?? { _text: poll.text });
    if (poll.status === 401 || poll.status === 403) await refresh();
    if (job && ["done", "failed", "cancelled", "canceled", "error"].includes(job.status)) break;
    await new Promise(r => setTimeout(r, 3000));
  }
  write(`${label}-poll.log`, pollLog.map(p => `${p.at} ${p.status} ${p.jobStatus} +${p.elapsedMs}ms`).join("\n"));
  write(`${label}-job.json`, job ?? { _timeout: true, _text: poll?.text });
  const proposal = job?.result?.proposal ?? job?.proposal ?? null;
  write(`${label}-proposal.json`, proposal ?? { _none: true });
  const events = (job?.events ?? []).map(e => ({ type: e.type, message: String(e.message ?? "").slice(0, 300) }));
  const routeEvents = events.filter(e => /operation_ready|plan|clarification|repair|failed/.test(e.type));
  const groups = (proposal?.groups ?? []).map(g => ({
    targetSection: g.targetSection, operation: g.operation,
    changesShape: Array.isArray(g.changes) ? `array(${g.changes.length})` : `object(${Object.keys(g.changes ?? {}).join(",")})`,
    operations: (g.changes?.values ?? []).length,
  }));
  meta = {
    label, path: spec.path, requestId: body.requestId, instruction: spec.instruction,
    submitStatus: submit.status, jobId,
    proposalId: proposal?.proposalId ?? proposal?.id ?? null, proposalStatus: proposal?.status ?? null,
    terminal: job?.status ?? "timeout",
    reasonCode: job?.reasonCode ?? job?.result?.reasonCode ?? null,
    requiresClarification: Boolean(job?.requiresClarification ?? job?.result?.requiresClarification),
    clarificationKind: job?.clarificationKind ?? job?.result?.clarificationKind ?? null,
    clarificationPrompt: job?.clarificationPrompt ?? job?.result?.clarificationPrompt ?? job?.error ?? null,
    durationMs: Date.now() - t0,
    route: groups.map(g => `${g.targetSection}:${g.operation}`),
    operationsCount: groups.reduce((n, g) => n + g.operations, 0),
    groups, routeEvents, eventCount: events.length,
    startedAt: new Date(t0).toISOString(), endedAt: now(),
    verbatimTerminal: JSON.stringify({ status: job?.status, reasonCode: job?.reasonCode ?? job?.result?.reasonCode,
      error: job?.error, clarificationPrompt: job?.clarificationPrompt ?? job?.result?.clarificationPrompt,
      groups: meta?.groups ?? groups }).slice(0, 3000),
  };
  meta.verbatimTerminal = JSON.stringify({ status: job?.status, reasonCode: job?.reasonCode ?? job?.result?.reasonCode,
    error: job?.error, clarificationPrompt: job?.clarificationPrompt ?? job?.result?.clarificationPrompt,
    groups }).slice(0, 3000);
  write(`${label}-meta.json`, meta);
  console.log(JSON.stringify({ label, jobId, proposalId: meta.proposalId, terminal: meta.terminal, reasonCode: meta.reasonCode,
    requiresClarification: meta.requiresClarification, route: meta.route, ops: meta.operationsCount, durationMs: meta.durationMs }));
} catch (error) {
  const fail = { label, path: spec.path, requestId: body.requestId, terminal: "harness_error",
    error: String(error?.stack ?? error?.message ?? error).slice(0, 2000), durationMs: Date.now() - t0,
    startedAt: new Date(t0).toISOString(), endedAt: now() };
  write(`${label}-meta.json`, fail);
  console.log(JSON.stringify({ ...fail, console: true }));
}
