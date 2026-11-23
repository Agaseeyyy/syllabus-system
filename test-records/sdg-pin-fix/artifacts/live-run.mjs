// Live verification of the §87 SDG text-pin fix on the DISPOSABLE CLONE only.
// Usage: node live-run.mjs L1|L2|L3|L4|L5|L6
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";

const ROOT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const OUT = `${ROOT}/test-records/sdg-pin-fix`;
const API = "http://localhost:5000/api/v1";
const APP = "http://localhost:3000";
const COOKIE = readFileSync(`${OUT}/artifacts/cookies.txt`, "utf8").trim();
const headers = { "Content-Type": "application/json", Cookie: COOKIE, Origin: APP };
mkdirSync(OUT, { recursive: true });

const CLONE_ID = "cmws3nac900033wse4p5q2yqk";
const SOURCE_ID = "cmwryejfv000190sew6arcwh3";

const RUNS = {
  L1: { mode: "full", auto: true, keys: null, instruction: "add topic sdgs for the content area, do not change already existing topics there", expect: "_sdgIds populated; topic HTML byte-identical; 0 rewrites; 0 linked cards" },
  L2: { mode: "full", auto: true, keys: null, instruction: "add SDG tags to the content area only, keep the topics unchanged", expect: "same as L1" },
  L3: { mode: "full", auto: true, keys: null, instruction: "assign sustainability goals to the content area, preserve all existing text", expect: "same as L1" },
  L4: { mode: "segment", auto: false, keys: ["learning_plan"], instruction: "reword the Week 3 topic to Digital Logic", expect: "genuine text rewrite; no sdgIds" },
  L5: { mode: "segment", auto: false, keys: ["learning_plan"], instruction: "reword the Week 3 topic to Digital Logic and add SDG4 to the topic SDGs, keeping all other cells unchanged", expect: "text changes AND _sdgIds set, or safe clarification" },
  L6: { mode: "segment", auto: false, keys: ["learning_plan"], instruction: "Add a short note to the Week 6-7 learning plan topic, keeping all references unchanged.", expect: "citations byte-identical (regression)" },
};

const label = process.argv[2];
const spec = RUNS[label];
if (!spec) throw new Error("usage: node live-run.mjs L1|L2|L3|L4|L5|L6");

async function fetchDraft(id) {
  const res = await fetch(`${API}/syllabus/${id}`, { headers });
  const text = await res.text();
  if (res.status !== 200) throw new Error(`draft fetch ${id} ${res.status}: ${text.slice(0, 200)}`);
  return JSON.parse(text);
}
const md5 = obj => createHash("md5").update(JSON.stringify(obj)).digest("hex");

const source = await fetchDraft(SOURCE_ID);
const sourceSnapshot = { contents: source.syllabus?.contents, updatedAt: source.updatedAt,
  standardsRevision: source.standardsRevision, status: source.status };
const sourceMd5Before = md5(sourceSnapshot);

const draft = await fetchDraft(CLONE_ID);
const before = draft.syllabus ?? draft;
writeFileSync(`${OUT}/${label}-draft-before.json`, JSON.stringify(before, null, 2));
const beforeRows = before.contents?.learning_plan ?? [];
const beforeHash = md5(beforeRows);

const payload = {
  syllabusId: CLONE_ID,
  mode: spec.mode, auto: spec.auto, includeKeys: spec.keys,
  currentContents: Object.keys(before.contents ?? {}),
  instruction: spec.instruction,
  withBookLookup: false, selectedBookIds: [], exclusiveBooks: false,
  standardsRevision: before.standardsRevision,
  requestId: `${label}-sdgpin-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  baseUpdatedAt: before.updatedAt,
};
writeFileSync(`${OUT}/${label}-payload.json`, JSON.stringify(payload, null, 2));

const t0 = Date.now();
const submit = await fetch(`${API}/ai/generate-syllabus`, { method: "POST", headers, body: JSON.stringify(payload) });
const submitText = await submit.text();
writeFileSync(`${OUT}/${label}-submit.json`, JSON.stringify({ status: submit.status, body: submitText }, null, 2));
console.log(label, "submit", submit.status, submitText.slice(0, 200));
if (submit.status !== 202) process.exit(2);
const jobId = JSON.parse(submitText).jobId;

const pollLog = [];
let job = null;
while (Date.now() - t0 < 360000) {
  const res = await fetch(`${API}/ai/generate-syllabus/${jobId}`, { headers });
  const text = await res.text();
  pollLog.push(`${new Date().toISOString()} ${res.status} ${text.slice(0, 160)}`);
  if (res.status === 200) { job = JSON.parse(text); break; }
  await new Promise(r => setTimeout(r, 4000));
}
writeFileSync(`${OUT}/${label}-poll.log`, pollLog.join("\n") + "\n");
if (!job) { console.log(label, "NO TERMINAL JOB"); process.exit(3); }
writeFileSync(`${OUT}/${label}-job.json`, JSON.stringify(job, null, 2));

const result = job.result ?? {};
const proposal = result.proposal ?? job.proposal ?? null;
const groups = proposal?.groups ?? [];
const suggestion = result.suggestion ?? {};
const warnings = (job.events ?? []).filter(event => /warn|grounding|no_changes|repair/i.test(event.type ?? ""));

// Byte-level cell comparison after applying locally (no persistence).
const { applyOperationGroup } = await import(`${ROOT}/backend/src/modules/ai/generation/operation-executor.js`);
const structure = before.template?.structure;
let applied = null;
try {
  if (groups.length && Array.isArray(beforeRows)) {
    const candidate = applyOperationGroup(beforeRows, groups[0].authorization, groups[0].changes, structure, []);
    applied = candidate.map((row, i) => ({
      row: i,
      content_area_byteIdentical: row.content_area === beforeRows[i]?.content_area,
      sdgIds_before: beforeRows[i]?._sdgIds ?? null,
      sdgIds_after: row._sdgIds ?? null,
      references_byteIdentical: row.references === beforeRows[i]?.references,
      time_frame_byteIdentical: row.time_frame === beforeRows[i]?.time_frame,
    }));
  }
} catch (e) { applied = { applyError: String(e.message).slice(0, 300) }; }

const sourceAfter = await fetchDraft(SOURCE_ID);
const sourceMd5After = md5({ contents: sourceAfter.syllabus?.contents, updatedAt: sourceAfter.updatedAt,
  standardsRevision: sourceAfter.standardsRevision, status: sourceAfter.status });

const summary = {
  label, expect: spec.expect, submitted: payload, jobId,
  terminal: job.status, reasonCode: result.reasonCode ?? job.reasonCode ?? null,
  error: job.error ?? null,
  proposalId: proposal?.proposalId ?? proposal?.id ?? null,
  clarificationKind: job.clarificationKind ?? null,
  groups: groups.map(group => ({ targetSection: group.targetSection, operation: group.operation,
    operations: (Array.isArray(group.metadata?.operations) ? group.metadata.operations : []).map(op => ({ kind: op.kind, findText: op.findText ?? null, instruction: op.instruction })),
    valuePayloads: (Array.isArray(group.changes?.values) ? group.changes.values : []).map(v => typeof v.value === "string" ? v.value.slice(0, 200) : v.value),
  })),
  linkedUpdates: result.linkedUpdates ?? [],
  appliedRows: applied,
  warnings: warnings.map(event => ({ type: event.type, message: String(event.message).slice(0, 300) })),
  destinationHashBefore: beforeHash,
  sourceMd5Before, sourceMd5After,
  durationMs: Date.now() - t0,
};
writeFileSync(`${OUT}/${label}-summary.json`, JSON.stringify(summary, null, 2));
writeFileSync(`${OUT}/${label}-proposal.json`, JSON.stringify(proposal, null, 2));
const rewrites = Array.isArray(applied) ? applied.filter(r => !r.content_area_byteIdentical).length : "n/a";
console.log(label, "terminal", job.status, "reason", summary.reasonCode ?? "none",
  "proposal", summary.proposalId ?? "none",
  "groups", JSON.stringify(summary.groups.map(g => `${g.operation}:${g.targetSection}`)),
  "rewrites", rewrites, "linked", summary.linkedUpdates.length, "ms", summary.durationMs);
