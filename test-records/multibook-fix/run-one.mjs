"use strict";
// Multi-book partial-success live verification (§81). TEST-FIXTURES ONLY:
// no applies, no source or clone writes. One submission per invocation.
// Usage: node run-one.mjs <L1|L2|L3|L4>
import fs from "node:fs";
import path from "node:path";
import { refresh, api, write, now, OUT } from "./lib.mjs";

const OATES = "cmu1l8hb902zuf18kkqey5d7g";
const CASE_STUDIES = "cmu1poagp0c6lf18kcsys135p";
const REQS = "cmtsgcsbb008zcz8kjjm3tzml";
const INSTRUCTION = "add reference citation for week 6-7 in the learning plan.";

const SPECS = {
  L1: { selectedBookIds: [OATES, CASE_STUDIES, REQS], exclusiveBooks: true, expect: "2 citations + clarification for Requirements engineering" },
  L2: { selectedBookIds: [OATES, CASE_STUDIES], exclusiveBooks: true, expect: "2 citations, no clarification" },
  L3: { selectedBookIds: [REQS], exclusiveBooks: true, expect: "honest refusal/clarification, 0 ops" },
  L4: { selectedBookIds: [CASE_STUDIES], exclusiveBooks: true, expect: "verified citation" },
};

const label = process.argv[2];
if (!SPECS[label]) { console.error("usage: node run-one.mjs <L1|L2|L3|L4>"); process.exit(2); }
const spec = SPECS[label];
const fixture = JSON.parse(fs.readFileSync(path.join(OUT, "fixture-clone-draft.json"), "utf8"));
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
const includeKeys = ["learning_plan"];
const contextSections = Object.fromEntries(Object.entries(currentContents).filter(([key]) => !includeKeys.includes(key)));

const body = {
  syllabusId: fixture.id,
  mode: "segment",
  includeKeys,
  contextSections,
  currentContents,
  instruction: INSTRUCTION,
  withBookLookup: true,
  selectedBookIds: spec.selectedBookIds,
  exclusiveBooks: spec.exclusiveBooks,
  requestId: `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  baseUpdatedAt: new Date(fixture.updatedAt).toISOString(),
};
write(`${label}-payload.json`, body);

if (process.env.DRY === "1") {
  console.log(JSON.stringify({ dryRun: true, label, expect: spec.expect, books: spec.selectedBookIds, instruction: body.instruction }));
  process.exit(0);
}

function citedBooksFromEvidence(groups) {
  const seen = new Set();
  const out = [];
  for (const g of groups ?? []) {
    for (const ev of g?.metadata?.referenceEvidence ?? []) {
      const id = ev.bookId ?? ev.refId ?? ev.title;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({ bookId: ev.bookId ?? null, title: ev.title ?? null, sourceTags: ev.sourceTags ?? [],
        sourceType: ev.sourceType ?? null, year: ev.year ?? null,
        renderedCitation: ev.renderedCitation ?? ev.citation ?? null });
    }
  }
  return out;
}

function week67(rows) {
  const row = (rows ?? []).find(r => /weeks?\s*6\s*[-–]\s*7/i.test(String(r?.time_frame ?? "")));
  return row
    ? { found: true, time_frame: row.time_frame, before: "", after: String(row.references ?? ""),
        resources_materials: String(row.resources_materials ?? "").slice(0, 400) }
    : { found: false, time_frames: (rows ?? []).map(r => r?.time_frame) };
}

const t0 = Date.now();
try {
  await refresh();
  const submit = await api("/ai/generate-syllabus", { method: "POST", body });
  write(`${label}-submit.json`, { status: submit.status, json: submit.json, text: submit.text });
  const jobId = submit.json?.jobId ?? null;
  if (!jobId) {
    const fail = { label, requestId: body.requestId, submitStatus: submit.status, jobId: null,
      terminal: "submit_failed", error: submit.text.slice(0, 1000),
      startedAt: new Date(t0).toISOString(), endedAt: now(), durationMs: Date.now() - t0 };
    write(`${label}-meta.json`, fail);
    console.log(JSON.stringify({ ...fail, console: true }));
    process.exit(0);
  }
  await refresh();

  let job = null;
  const pollLog = [];
  const deadline = Date.now() + 10 * 60 * 1000;
  while (Date.now() < deadline) {
    const poll = await api(`/ai/generate-syllabus/${jobId}`);
    job = poll.json;
    pollLog.push({ at: now(), status: poll.status, jobStatus: job?.status ?? null, elapsedMs: Date.now() - t0 });
    write(`${label}-poll-latest.json`, job ?? { _text: poll.text });
    if (poll.status === 401 || poll.status === 403) await refresh();
    if (job && ["done", "failed", "cancelled", "canceled", "error"].includes(job.status)) break;
    await new Promise(r => setTimeout(r, 5000));
  }
  write(`${label}-poll.log`, pollLog.map(p => `${p.at} ${p.status} ${p.jobStatus} +${p.elapsedMs}ms`).join("\n"));
  write(`${label}-job.json`, job ?? { _timeout: true });

  const proposal = job?.result?.proposal ?? job?.proposal ?? null;
  write(`${label}-proposal.json`, proposal ?? { _none: true });

  const groups = proposal?.groups ?? [];
  const groupSummaries = groups.map(g => ({
    targetSection: g.targetSection, operation: g.operation,
    changesShape: Array.isArray(g.changes) ? `array(${g.changes.length})` : typeof g.changes,
    operations: g.changes?.values?.length ?? 0,
    metadataKeys: Object.keys(g.metadata ?? {}),
  }));
  const md = groups.find(g => g?.metadata?.referenceEvidence || g?.metadata?.citationRequest)?.metadata ?? {};
  const clar = proposal?.clarification ?? groups.find(g => g?.metadata?.clarification)?.metadata?.clarification ?? {};
  const citedBooks = citedBooksFromEvidence(groups);
  const beforeRows = fixture.contents?.learning_plan ?? [];
  const w67Before = week67(beforeRows);
  const w67After = week67(job?.result?.suggestion?.learning_plan ?? job?.suggestion?.learning_plan);
  const rowDiff = {
    time_frame: w67After.time_frame ?? w67Before.time_frame ?? null,
    before: w67Before.after ?? "",
    after: w67After.after ?? "",
    changed: (w67Before.after ?? "") !== (w67After.after ?? ""),
  };

  const diagnostics = {
    label, expect: spec.expect, jobId,
    selectedBookIds: spec.selectedBookIds, exclusiveBooks: spec.exclusiveBooks,
    clarification: {
      kind: clar.kind ?? null, reason: clar.reason ?? null,
      selectionSource: clar.selectionSource ?? null, noInstructorSelection: clar.noInstructorSelection ?? null,
      bookIds: clar.bookIds ?? [], supportedBookIds: clar.supportedBookIds ?? [],
      titles: clar.titles ?? [], options: clar.options ?? [], lines: clar.lines ?? [],
    },
    clarificationPrompt: proposal?.clarificationPrompt ?? job?.clarificationPrompt ?? null,
    proposalRequiresClarification: Boolean(proposal?.requiresClarification),
    citationRequest: md.citationRequest ?? null,
    referenceEvidence: md.referenceEvidence ?? [],
    citedBooks,
    week67: rowDiff,
    weekGapDiagnostics: job?.weekGapDiagnostics ?? null,
    events: (job?.events ?? []).map(e => ({ at: e.at, type: e.type, message: e.message })),
  };
  write(`${label}-diagnostics.json`, diagnostics);

  const meta = {
    label, expect: spec.expect, requestId: body.requestId, mode: "segment",
    selectedBookIds: spec.selectedBookIds, exclusiveBooks: spec.exclusiveBooks,
    submitStatus: submit.status, jobId,
    proposalId: proposal?.proposalId ?? proposal?.id ?? null,
    proposalStatus: proposal?.status ?? null,
    terminal: job?.status ?? "timeout",
    reasonCode: job?.reasonCode ?? job?.result?.reasonCode ?? null,
    requiresClarification: Boolean(proposal?.requiresClarification ?? job?.requiresClarification ?? job?.result?.requiresClarification),
    clarificationKind: clar.kind ?? job?.clarificationKind ?? null,
    clarificationPrompt: proposal?.clarificationPrompt ?? job?.clarificationPrompt ?? job?.error ?? null,
    startedAt: new Date(t0).toISOString(), endedAt: now(), durationMs: Date.now() - t0,
    groups: groupSummaries, groupsCount: groups.length,
    operationsCount: groups.reduce((n, g) => n + (g.changes?.values?.length ?? 0), 0),
    citedBookIds: citedBooks.map(b => b.bookId),
    citedTitles: citedBooks.map(b => b.title),
    events: (job?.events ?? []).map(e => `${e.type}: ${String(e.message ?? "").slice(0, 220)}`),
  };
  write(`${label}-meta.json`, meta);
  console.log(JSON.stringify({ label, jobId, proposalId: meta.proposalId, terminal: meta.terminal,
    reasonCode: meta.reasonCode, groups: meta.groupsCount, ops: meta.operationsCount,
    clarification: clar.kind ?? null, missingBookIds: clar.bookIds ?? [], supported: clar.supportedBookIds ?? [],
    cited: meta.citedTitles, week67Changed: rowDiff.changed, durationMs: meta.durationMs }));
} catch (error) {
  const fail = { label, requestId: body.requestId, terminal: "harness_error",
    error: String(error?.stack ?? error?.message ?? error).slice(0, 2000),
    startedAt: new Date(t0).toISOString(), endedAt: now(), durationMs: Date.now() - t0 };
  write(`${label}-meta.json`, fail);
  console.log(JSON.stringify({ ...fail, console: true }));
}
