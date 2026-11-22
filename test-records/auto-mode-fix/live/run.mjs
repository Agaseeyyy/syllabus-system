// §85 live verification — Scope Auto fix on the clone fixture.
// Seven submissions (L1-L7), no applies, source draft read-only.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const ROOT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const OUT = `${ROOT}/test-records/auto-mode-fix`;
const API = "http://localhost:5000/api/v1";
const COOKIE = readFileSync("/tmp/opencode/auto-mode-fix/cookies.txt", "utf8").trim();
const BASE = JSON.parse(readFileSync(`${ROOT}/test-records/finalizer-id-fix/L1-payload.json`, "utf8"));
const headers = { "Content-Type": "application/json", Cookie: COOKIE };
mkdirSync(OUT, { recursive: true });

const SDG = "add topic sdgs for the content area, do not change already existing topics therea";
const RUNS = {
  L1: { mode: "full", auto: true, instruction: SDG },
  L2: { mode: "full", auto: true, instruction: "reword the topic for week 5" },
  L3: { mode: "full", auto: true, instruction: "Regenerate the complete syllabus in full." },
  L4: { mode: "segment", includeKeys: ["learning_plan"], auto: false, instruction: "" },
  L5: { mode: "full", auto: true, instruction: "" },
  L6: { mode: "full", auto: false, instruction: SDG },
  L7: { mode: "segment", includeKeys: ["learning_plan"], auto: false, instruction: SDG },
};
const EXPECT = {
  L1: "no full_mode_conflict; bounded learning_plan or neutral section_choice",
  L2: "existing neutral section_choice (week 5 maps to >1 section)",
  L3: "full regeneration",
  L4: "segment generation for learning_plan, no clarification",
  L5: "full generation, no clarification",
  L6: "full_mode_conflict unchanged (explicit full, auto:false)",
  L7: "bounded/scope-conflict on learning_plan, no full conflict",
};

const label = process.argv[2];
if (!RUNS[label]) throw new Error("usage: run.mjs L1|L2|L3|L4|L5|L6|L7");

const draftRes = await fetch(`${API}/syllabus/${BASE.syllabusId}`, { headers: { Cookie: COOKIE } });
const draftText = await draftRes.text();
if (draftRes.status !== 200) throw new Error(`draft fetch ${draftRes.status}: ${draftText.slice(0, 200)}`);
const draft = JSON.parse(draftText);

const payload = {
  ...BASE,
  ...RUNS[label],
  // A true Scope Auto run has no section selection. BASE came from a segment
  // run, so clear includeKeys unless this run explicitly names sections.
  includeKeys: RUNS[label].includeKeys ?? null,
  contextSections: undefined,
  targetSection: undefined,
  withBookLookup: false,
  selectedBookIds: [],
  exclusiveBooks: false,
  requestId: `${label}-auto85-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  baseUpdatedAt: draft.updatedAt,
  standardsRevision: draft.standardsRevision,
};
writeFileSync(`${OUT}/${label}-payload.json`, JSON.stringify(payload, null, 2));
writeFileSync(`${OUT}/${label}-draft-before.json`, draftText);

const t0 = Date.now();
const submit = await fetch(`${API}/ai/generate-syllabus`, {
  method: "POST", headers, body: JSON.stringify(payload),
});
const submitText = await submit.text();
writeFileSync(`${OUT}/${label}-submit.json`, JSON.stringify({ status: submit.status, body: submitText }, null, 2));
console.log(label, "submit", submit.status, submitText.slice(0, 200));
if (submit.status !== 202) process.exit(2);
const jobId = JSON.parse(submitText).jobId;

const pollLog = [];
let job = null;
while (Date.now() - t0 < 300000) {
  const res = await fetch(`${API}/ai/generate-syllabus/${jobId}`, { headers: { Cookie: COOKIE } });
  const text = await res.text();
  pollLog.push(`${new Date().toISOString()} ${res.status} ${text.slice(0, 140)}`);
  if (res.status === 200) { job = JSON.parse(text); break; }
  await new Promise(r => setTimeout(r, 4000));
}
writeFileSync(`${OUT}/${label}-poll.log`, pollLog.join("\n") + "\n");
if (!job) { console.log(label, "NO TERMINAL JOB"); process.exit(3); }
writeFileSync(`${OUT}/${label}-job.json`, JSON.stringify(job, null, 2));

const proposal = job.result?.proposal ?? job.proposal ?? null;
const clarifications = (job.events ?? []).filter(e => e.type === "clarification").map(e => e.message);
const summary = {
  label,
  expect: EXPECT[label],
  submitted: {
    mode: payload.mode, auto: payload.auto, includeKeys: payload.includeKeys ?? null,
    instruction: payload.instruction, requestId: payload.requestId,
  },
  jobId,
  terminal: job.status,
  reasonCode: job.result?.reasonCode ?? job.reasonCode ?? null,
  error: job.error ?? null,
  clarificationPrompt: job.clarificationPrompt ?? null,
  clarificationKind: job.clarificationKind ?? null,
  clarificationAction: job.clarificationAction ?? null,
  clarificationEvents: clarifications,
  proposalId: proposal?.proposalId ?? null,
  groups: (proposal?.groups ?? []).map(g => ({ targetSection: g.targetSection, operation: g.operation })),
  durationMs: Date.now() - t0,
};
writeFileSync(`${OUT}/${label}-summary.json`, JSON.stringify(summary, null, 2));
console.log(label, "terminal", job.status,
  "clarificationKind", summary.clarificationKind ?? "none",
  "reasonCode", summary.reasonCode ?? "none",
  "groups", JSON.stringify(summary.groups),
  "durationMs", summary.durationMs);

if (process.argv[3] === "--last") {
  const afterRes = await fetch(`${API}/syllabus/${BASE.syllabusId}`, { headers: { Cookie: COOKIE } });
  writeFileSync(`${OUT}/draft-after.json`, await afterRes.text());
  console.log("draft-after captured");
}
