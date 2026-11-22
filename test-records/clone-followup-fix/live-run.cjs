"use strict";
// TEST-FIXTURE-ONLY live runner (clone follow-up fix). Same pattern as
// test-records/m3-m5-m8-fix/live-run.cjs but pointed at the CLONE fixture.
// Fixture draft is never applied or edited; proposals stay PROPOSED. One job per invocation.
// Usage: node live-run.cjs <label> <mode> <keysCsv> "<instruction>" [bookIdsCsv] [exclusive]
const fs = require("fs");
const path = require("path");

const OUT = __dirname;
const BASE = "http://127.0.0.1:5000/api/v1/ai/generate-syllabus";
const COOKIE = fs.readFileSync(path.join(OUT, "cookies.txt"), "utf8").trim();
const DRAFT = require("./fixture-clone-draft.json");

const [label, mode, keysCsv, instruction, booksCsv = "", exclusiveArg = "false"] = process.argv.slice(2);
if (!label || !mode || !instruction) { console.error("usage: live-run.cjs <label> <mode> <keysCsv> <instruction> [booksCsv] [exclusive]"); process.exit(2); }
const KEYS = keysCsv.split(",").map(s => s.trim()).filter(Boolean);
const BOOKS = booksCsv.split(",").map(s => s.trim()).filter(Boolean);
const EXCLUSIVE = exclusiveArg === "true";
const structure = DRAFT.template.structure;
const course = { ...DRAFT.courses, programs: DRAFT.programs ?? [] };

function toStringValue(v) { return v == null ? "" : typeof v === "string" ? v : String(v); }
function normalizeDraftContents(contents) {
  const normalized = {};
  for (const variable of structure.variables ?? []) normalized[variable.name] = toStringValue(contents[variable.name]);
  for (const loop of structure.loops ?? []) {
    const allFields = loop.fields ?? [];
    if (!allFields.length) continue;
    const names = allFields.map(f => f.name);
    normalized[loop.name] = (Array.isArray(contents[loop.name]) ? contents[loop.name] : [])
      .map(row => {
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
const currentContents = normalizeDraftContents(DRAFT.contents);
const contextSections = mode === "segment"
  ? Object.fromEntries(Object.entries(currentContents).filter(([key]) => !KEYS.includes(key))) : undefined;

const body = {
  syllabusId: DRAFT.id, mode,
  ...(mode === "segment" ? { includeKeys: KEYS } : {}),
  ...(contextSections ? { contextSections } : {}),
  currentContents, instruction,
  withBookLookup: true,
  ...(BOOKS.length ? { selectedBookIds: BOOKS } : {}),
  exclusiveBooks: EXCLUSIVE,
  standardsRevision: DRAFT.standardsRevision ?? undefined,
  requestId: `${label}-${Date.now()}`,
  baseUpdatedAt: new Date(DRAFT.updatedAt).toISOString(),
};
fs.writeFileSync(path.join(OUT, `${label}-payload.json`), JSON.stringify(body));

async function api(url, options = {}) {
  const res = await fetch(url, { ...options, headers: { Cookie: COOKIE, "Content-Type": "application/json", ...(options.headers ?? {}) } });
  const text = await res.text();
  let parsed; try { parsed = JSON.parse(text); } catch { parsed = { text }; }
  return { status: res.status, body: parsed };
}

(async () => {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const submit = await api(BASE, { method: "POST", body: JSON.stringify(body) });
  fs.writeFileSync(path.join(OUT, `${label}-submit.json`), JSON.stringify(submit, null, 2));
  if (!submit.body.jobId) throw new Error(`submit failed (${submit.status}): ${JSON.stringify(submit.body).slice(0, 500)}`);
  const jobId = submit.body.jobId;
  console.log(JSON.stringify({ label, jobId, submitStatus: submit.status, instruction }));
  let job;
  for (let i = 0; i < 90; i++) {
    await new Promise(resolve => setTimeout(resolve, 5000));
    const poll = await api(`${BASE}/${jobId}`);
    fs.writeFileSync(path.join(OUT, `${label}-poll-latest.json`), JSON.stringify(poll.body, null, 2));
    job = poll.body;
    if (job.status && !["pending", "running"].includes(job.status)) break;
    if (i % 12 === 0) console.log(`  ...${label} ${job.status ?? "unknown"} ${(i + 1) * 5}s`);
  }
  const endedAt = new Date().toISOString();
  if (!job || ["pending", "running"].includes(job.status)) throw new Error(`timeout ${jobId}`);
  fs.writeFileSync(path.join(OUT, `${label}-job.json`), JSON.stringify(job, null, 2));
  const proposalId = job.result?.proposal?.proposalId ?? job.proposal?.proposalId ?? null;
  const proposal = job.proposal ?? job.result?.proposal ?? null;
  if (proposal) fs.writeFileSync(path.join(OUT, `${label}-proposal.json`), JSON.stringify(proposal, null, 2));
  const meta = {
    label, jobId, proposalId, submitStatus: submit.status,
    status: job.status, reasonCode: job.reasonCode ?? job.result?.reasonCode ?? null,
    requiresClarification: job.requiresClarification ?? job.result?.requiresClarification ?? null,
    clarificationPrompt: job.clarificationPrompt ?? job.result?.clarificationPrompt ?? null,
    clarificationKind: job.clarificationKind ?? job.result?.clarificationKind ?? null,
    startedAt, endedAt, durationMs: Date.now() - t0,
    groups: job.result?.proposal?.groups?.map(g => `${g.targetSection}:${g.operation}`) ?? [],
    events: (job.events ?? []).map(e => `${e.type}: ${String(e.message ?? "").slice(0, 160)}`),
  };
  fs.writeFileSync(path.join(OUT, `${label}-meta.json`), JSON.stringify(meta, null, 2));
  console.log(JSON.stringify(meta, null, 1));
})().catch(error => { console.error("ERR", error.message); process.exit(1); });
