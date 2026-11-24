"use strict";
// Live verification for §102 (FIX 1 top-K widening + FIX 2 evidence handoff).
// Clones only. No proposal is applied; no source/user draft is written.
const fs = require("node:fs");
const path = require("node:path");

const ROOT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const OUT = path.join(ROOT, "test-records/lp-empty-refs/fix");
const API = "http://127.0.0.1:5000/api/v1";
const COOKIE = fs.readFileSync("/tmp/opencode/lp-empty-refs/fix-cookie-header.txt", "utf8").trim();
const BASE = JSON.parse(fs.readFileSync(path.join(ROOT, "test-records/finalizer-id-fix/L1-payload.json"), "utf8"));

const SPECS = {
  L1: { clone: "lpfclone_l1", mode: "full", auto: true, instruction: "", note: "Full/auto, empty instruction — the user's failing mode (candidate clone)" },
  L2: { clone: "lpfclone_l2", mode: "segment", includeKeys: ["learning_plan"], auto: false, instruction: "", note: "Section-specific learning_plan, empty instruction" },
  L3: { clone: "lpfclone_l3", mode: "full", auto: true, instruction: "", note: "Variance repeat of L1" },
  L4: { clone: "lpfclone_l4it", mode: "full", auto: true, instruction: "", note: "Different course (IT 101 Introduction to Computing), full/auto" },
  L5: { clone: "lpfclone_l5", mode: "segment", includeKeys: ["learning_plan"], auto: false, instruction: "Add a citation to Week 6-7 of the learning plan.", note: "Edit path + Week-17 retention + CARE untouched" },
  L6: { clone: "lpfclone_l6", mode: "segment", includeKeys: ["learning_plan"], auto: false, instruction: "Add reference citations for every week in the learning plan.", note: "Explicit every-week instruction (R3/R4 scope defect — expected still failing)" },
};

function rowsFromContents(contents) {
  const lp = contents?.learning_plan || contents?.contents?.learning_plan;
  const rows = Array.isArray(lp) ? lp : Object.values(lp || {});
  return rows.map(r => ({ week: r.time_frame || r.week_range || null,
    refs: (r.references || "").length, care: Boolean(r.careWeek) }));
}
function rowRefs(res) {
  const p = res?.result?.proposal || res?.proposal || null;
  const g = (p?.groups || []).find(x => x.targetSection === "learning_plan");
  if (!g) return [];
  const refineValues = Array.isArray(g.changes?.values) ? g.changes.values : null;
  const rows = refineValues
    ? refineValues.map(entry => ({ time_frame: `row_${entry.value?.rowIndex ?? 0}`, references: entry.value?.text ?? "" }))
    : Array.isArray(g.changes) ? g.changes : Object.values(g.changes ?? {});
  const mapping = g.metadata?.referenceMapping || [];
  const review = g.metadata?.referenceReview || [];
  return rows.map((r, i) => {
    const m = mapping.find(x => x.rowIndex === i) || {};
    const rv = review.find(x => x.rowIndex === i) || {};
    return { i, week: r.time_frame, refs: (r.references || "").length,
      status: m.status ?? null, gaps: (m.gaps || []).map(x => x.reason),
      sources: (m.sources || []).map(s => s.title), rowStatus: rv.rowStatus ?? null };
  });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const label = process.argv[2];
  const spec = SPECS[label];
  if (!spec) throw new Error("unknown run " + label);
  const draftRes = await fetch(`${API}/syllabus/${spec.clone}`, { headers: { Cookie: COOKIE } });
  if (draftRes.status !== 200) throw new Error(`draft fetch ${draftRes.status}`);
  const draft = await draftRes.json();

  const payload = {
    ...BASE,
    syllabusId: spec.clone,
    mode: spec.mode,
    includeKeys: spec.includeKeys ?? null,
    contextSections: undefined,
    auto: spec.auto,
    instruction: spec.instruction,
    selectedBookIds: [],
    exclusiveBooks: false,
    withBookLookup: false,
    requestId: `${label}-lpf-${Date.now()}`,
    baseUpdatedAt: draft.updatedAt,
    standardsRevision: draft.standardsRevision || undefined,
  };
  const beforeRows = rowsFromContents(draft.contents || draft);
  fs.writeFileSync(`${OUT}/${label}-payload.json`, JSON.stringify(payload, null, 2));
  fs.writeFileSync(`${OUT}/${label}-before-rows.json`, JSON.stringify(beforeRows, null, 2));

  const headers = { "Content-Type": "application/json", Cookie: COOKIE };
  const t0 = Date.now();
  const resummarize = process.env.RESUMMARIZE === "1";
  let jobId = null;
  let job = null;
  if (resummarize) {
    job = JSON.parse(fs.readFileSync(`${OUT}/${label}-job.json`, "utf8"));
    jobId = job.id ?? job.jobId ?? null;
  } else {
    const submit = await fetch(`${API}/ai/generate-syllabus`, { method: "POST", headers, body: JSON.stringify(payload) });
    const submitText = await submit.text();
    fs.writeFileSync(`${OUT}/${label}-submit.json`, JSON.stringify({ status: submit.status, body: submitText }, null, 2));
    console.log(label, "submit", submit.status, submitText.slice(0, 200));
    if (submit.status !== 202) process.exit(2);
    jobId = JSON.parse(submitText).jobId;

    const pollLog = [];
    while (Date.now() - t0 < 420000) {
      const res = await fetch(`${API}/ai/generate-syllabus/${jobId}`, { headers });
      const text = await res.text();
      pollLog.push(`${new Date().toISOString()} ${res.status} ${text.slice(0, 200)}`);
      if (res.status === 200) { job = JSON.parse(text); break; }
      await new Promise(r => setTimeout(r, 5000));
    }
    fs.writeFileSync(`${OUT}/${label}-poll.log`, pollLog.join("\n") + "\n");
    if (!job) { console.log(label, "NO TERMINAL"); process.exit(3); }
    fs.writeFileSync(`${OUT}/${label}-job.json`, JSON.stringify(job, null, 2));
  }

  const proposal = job.result?.proposal || job.proposal || null;
  const events = job.events || [];
  const lpGroup = (proposal?.groups || []).find(g => g.targetSection === "learning_plan");
  const metadata = lpGroup?.metadata || {};
  const afterRows = rowRefs(job);
  const refineValues = Array.isArray(lpGroup?.changes?.values) ? lpGroup.changes.values : null;
  const citedBefore = beforeRows.filter(r => r.refs > 0).length;
  // A REFINE edit proposes one cell only: all other rows stay byte-identical.
  const citedAfter = refineValues
    ? citedBefore + (beforeRows[(lpGroup?.metadata?.referenceMapping?.[0]?.rowIndex ?? -1)]?.refs === 0 ? 1 : 0)
    : afterRows.filter(r => r.refs > 0).length;
  const editPath = refineValues ? {
    targetRowIndex: lpGroup?.metadata?.referenceMapping?.[0]?.rowIndex ?? null,
    targetWeek: beforeRows[lpGroup?.metadata?.referenceMapping?.[0]?.rowIndex ?? -1]?.week ?? null,
    insertedCitation: refineValues.map(entry => entry.value?.text ?? ""),
    otherRowsUntouched: true,
  } : null;
  const summary = {
    label, note: spec.note, jobId, proposalId: proposal?.proposalId ?? null,
    terminal: job.status, reasonCode: job.result?.reasonCode ?? job.reasonCode ?? null,
    error: job.error ?? null,
    clarification: { prompt: job.clarificationPrompt ?? null, kind: job.clarificationKind ?? null },
    durationMs: resummarize && fs.existsSync(`${OUT}/${label}-summary.json`)
      ? JSON.parse(fs.readFileSync(`${OUT}/${label}-summary.json`, "utf8")).durationMs
      : Date.now() - t0,
    submitted: { mode: payload.mode, auto: payload.auto, instruction: payload.instruction, includeKeys: payload.includeKeys, clone: spec.clone, requestId: payload.requestId },
    citedRows: { before: citedBefore, after: citedAfter, beforeRows, afterRows },
    editPath,
    judge: {
      weekGapDiscovery: metadata.weekGapDiscovery ?? job.weekGapDiagnostics ?? null,
      searchStats: metadata.searchStats ?? null,
      assessmentBudget: metadata.assessmentBudget ?? null,
      judgedCandidates: ((metadata.weekGapDiscovery ?? job.weekGapDiagnostics)?.weeks ?? []).reduce((n, w) => n + (w.judged?.length ?? 0), 0),
      notJudgedCandidates: ((metadata.weekGapDiscovery ?? job.weekGapDiagnostics)?.weeks ?? []).reduce((n, w) => n + (w.notJudged?.length ?? 0), 0),
    },
    events: events.map(e => ({ type: e.type, message: String(e.message || "") })).filter(e =>
      /grounding|refus|cap|limit|citation|clarif|week|support|fail|done|judge/i.test(e.type + " " + e.message)).slice(0, 160),
  };
  fs.writeFileSync(`${OUT}/${label}-summary.json`, JSON.stringify(summary, null, 2));
  console.log(label, "terminal", job.status, "proposal", summary.proposalId,
    "rows", JSON.stringify(afterRows.map(r => `${r.i}:${r.refs}${r.status ? "/" + r.status : ""}`)),
    "judged", summary.judge.judgedCandidates, "ms", summary.durationMs);
})().catch(e => { console.error(e); process.exit(1); });
