// Live verification of the SDG pipeline fix on the DISPOSABLE CLONE only.
// Usage: node live-run.mjs L1|L2|L3|L4|L5|L6
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const ROOT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const OUT = `${ROOT}/test-records/sdg-pipeline-fix`;
const API = "http://localhost:5000/api/v1";
const APP = "http://localhost:3000";
const COOKIE = readFileSync("/tmp/opencode/sdg-pipeline-fix/cookies.txt", "utf8").trim();
const headers = { "Content-Type": "application/json", Cookie: COOKIE, Origin: APP };
mkdirSync(OUT, { recursive: true });

const clone = JSON.parse(readFileSync(`${OUT}/clone-draft.json`, "utf8"));
const CLONE_ID = clone.id ?? clone.resources?.id;

const SDG_INSTRUCTION = "add topic sdgs for the content area, do not change already existing topics there";
const RUNS = {
  L1: { mode: "full", auto: true, keys: null, instruction: SDG_INSTRUCTION,
    expect: "_sdgIds populated, footer rendered, no HTML flattening, no false Week 1 card" },
  L2: { mode: "segment", auto: false, keys: ["learning_plan"], instruction: "Reword the Week 3 topic in the learning plan, preserving its week range and every other cell.",
    expect: "replace_text preserves rich HTML, no false linked card" },
  L3: { mode: "segment", auto: false, keys: ["learning_plan"], instruction: "Add a short note to the Week 6-7 learning plan topic, keeping all references unchanged.",
    expect: "Week 6-7 citation unchanged" },
  L4: { mode: "segment", auto: false, keys: ["course_outcomes"], instruction: "Refine the course outcomes statements for clarity.",
    expect: "multi-op REFINE unchanged" },
  L5: { mode: "segment", auto: false, keys: ["learning_plan"], instruction: "Regenerate the Learning Plan.",
    expect: "rows/fields preserved" },
  L6: { mode: "full", auto: true, keys: null, instruction: "",
    expect: "full/auto no regression" },
};

const label = process.argv[2];
const spec = RUNS[label];
if (!spec) throw new Error("usage: node live-run.mjs L1|L2|L3|L4|L5|L6");

const draftRes = await fetch(`${API}/syllabus/${CLONE_ID}`, { headers });
const draftText = await draftRes.text();
if (draftRes.status !== 200) throw new Error(`draft fetch ${draftRes.status}: ${draftText.slice(0, 200)}`);
const draft = JSON.parse(draftText);
const before = draft.syllabus ?? draft;
writeFileSync(`${OUT}/${label}-draft-before.json`, JSON.stringify(before, null, 2));

const payload = {
  syllabusId: CLONE_ID,
  mode: spec.mode,
  auto: spec.auto,
  includeKeys: spec.keys,
  currentContents: Object.keys(before.contents ?? {}),
  instruction: spec.instruction,
  withBookLookup: false,
  selectedBookIds: [],
  exclusiveBooks: false,
  standardsRevision: before.standardsRevision,
  requestId: `${label}-sdgfix-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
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
while (Date.now() - t0 < 320000) {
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

const extract = () => {
  const rows = suggestion.learning_plan;
  if (!Array.isArray(rows)) return null;
  return rows.map(row => ({
    time_frame: row.time_frame,
    sdgIds: row._sdgIds,
    contentAreaFooter: typeof row.content_area === "string" && /data-sdg-focus/.test(row.content_area)
      ? row.content_area.slice(row.content_area.indexOf('data-sdg-focus') - 12, row.content_area.indexOf('data-sdg-focus') + 260) : null,
    contentAreaHtmlBytes: typeof row.content_area === "string" ? row.content_area.length : null,
    referencesBytes: typeof row.references === "string" ? row.references.length : null,
  }));
};

const summary = {
  label,
  expect: spec.expect,
  submitted: payload,
  jobId,
  terminal: job.status,
  reasonCode: result.reasonCode ?? job.reasonCode ?? null,
  error: job.error ?? null,
  proposalId: proposal?.proposalId ?? proposal?.id ?? null,
  clarificationKind: job.clarificationKind ?? null,
  groups: groups.map(group => ({ targetSection: group.targetSection, operation: group.operation,
    operations: (Array.isArray(group.metadata?.operations) ? group.metadata.operations : []).map(op => ({ kind: op.kind, instruction: op.instruction })),
    sdgMappings: group.metadata?.sdgMappings ?? [],
    relatedPairsProposed: group.metadata?.relatedPairsProposed ?? [],
    valuePayloads: (Array.isArray(group.changes?.values) ? group.changes.values : []).map(value => typeof value.value === "string" ? value.value.slice(0, 160) : value.value),
  })),
  linkedUpdates: result.linkedUpdates ?? [],
  planRows: extract(),
  warnings: warnings.map(event => ({ type: event.type, message: event.message })),
  durationMs: Date.now() - t0,
};
writeFileSync(`${OUT}/${label}-summary.json`, JSON.stringify(summary, null, 2));
writeFileSync(`${OUT}/${label}-proposal.json`, JSON.stringify(proposal, null, 2));
console.log(label, "terminal", job.status, "reason", summary.reasonCode ?? "none",
  "proposal", summary.proposalId ?? "none", "groups",
  JSON.stringify(summary.groups.map(g => `${g.operation}:${g.targetSection}`)),
  "linked", summary.linkedUpdates.length, "ms", summary.durationMs);
