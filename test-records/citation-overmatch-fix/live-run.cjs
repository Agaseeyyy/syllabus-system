"use strict";
// §102 over-match / segment-scope live harness. Disposable clones only.
// No proposal is applied and no user/source draft is written.
const fs = require("node:fs");
const path = require("node:path");

const ROOT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const OUT = path.join(ROOT, "test-records/citation-overmatch-fix");
const API = "http://127.0.0.1:5000/api/v1";
const COOKIE = fs.readFileSync("/tmp/opencode/glm-citation-review/cookie.txt", "utf8").trim();
const BASE = JSON.parse(fs.readFileSync(path.join(ROOT, "test-records/finalizer-id-fix/L1-payload.json"), "utf8"));

const SPECS = {
  L1: { clone: "ovm_l1_ITA315", mode: "segment", includeKeys: ["learning_plan"], auto: false,
    instruction: "add a citation to week 6-7 in the learning plan", selectedBookIds: [], exclusiveBooks: false, withBookLookup: false,
    note: "R10 repro — scoped no-selection week 6-7 add on ITA315; expect done + exactly 1 citation + over-match note" },
  L2: { clone: "ovm_l2_ITA315", mode: "segment", includeKeys: ["learning_plan"], auto: false,
    instruction: "add a citation to week 6-7 in the learning plan", selectedBookIds: [], exclusiveBooks: false, withBookLookup: false,
    note: "variance repeat of L1 on a fresh clone — identical deterministic pick" },
  L3: { clone: "ovm_l3_ITA315", mode: "segment", includeKeys: ["learning_plan"], auto: false,
    instruction: "Add a reference citation to Weeks 6-7 of the learning plan.",
    selectedBookIds: [], exclusiveBooks: false, withBookLookup: false,
    note: "R10 exact phrasing over-match retry on final code (L2 already served as the honest zero-match control)" },
  L4: { clone: "ovm_l4_IT101", mode: "segment", includeKeys: ["learning_plan"], auto: false, instruction: "",
    selectedBookIds: [], exclusiveBooks: false, withBookLookup: false,
    note: "BUG B: empty-instruction segment LP regeneration on IT101 — expect citations on previously empty rows" },
  L5: { clone: "ovm_l5_IT4113", mode: "segment", includeKeys: ["learning_plan"], auto: false, instruction: "",
    selectedBookIds: [], exclusiveBooks: false, withBookLookup: false,
    note: "BUG B on a second course (IT4113)" },
  L6: { clone: "ovm_l6_IT101", mode: "full", includeKeys: null, auto: true, instruction: "",
    selectedBookIds: [], exclusiveBooks: false, withBookLookup: false,
    note: "full/auto IT101 regression — §102 result preserved" },
  L7: { clone: "ovm_l7_ITA315", mode: "segment", includeKeys: ["learning_plan"], auto: false,
    instruction: "Add a reference citation for week 6-7 in the learning plan using the selected book only.",
    selectedBookIds: ["cmu1poagp0c6lf18kcsys135p"], exclusiveBooks: true, withBookLookup: true,
    note: "selected-book (Case Studies) sanity — no new regression" },
  L8: { clone: "ovm_l8_IT101", mode: "segment", includeKeys: ["learning_plan"], auto: false,
    instruction: "Add a reference citation to Week 1 of the learning plan.",
    selectedBookIds: [], exclusiveBooks: false, withBookLookup: false,
    note: "spare — no-selection single-week add (Week 1)" },
};

function lpRows(contents) {
  const lp = contents?.learning_plan;
  if (!Array.isArray(lp)) return [];
  return lp.map((r, i) => ({ i, week: String(r.time_frame ?? r.week_range ?? r.week ?? "").replace(/<[^>]*>/g, "").trim(),
    refsLen: String(r.references ?? "").length,
    care: Boolean(r.careWeek) || /care week/i.test(String(r.topics ?? r.content_area ?? "")),
    hasMapping: Boolean(r.referenceMapping ?? r._referenceMapping) }));
}

async function fetchJson(url, opts = {}) {
  const res = await fetch(url, { ...opts, headers: { ...(opts.headers ?? {}), ...(opts.body ? { "Content-Type": "application/json" } : {}) } });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = { raw: text }; }
  return { res, body, text };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const label = process.argv[2];
  const spec = SPECS[label];
  if (!spec) throw new Error("unknown run " + label);
  const { res: draftRes, body: draft } = await fetchJson(`${API}/syllabus/${spec.clone}`, { headers: { Cookie: COOKIE } });
  if (draftRes.status !== 200) throw new Error(`draft fetch ${draftRes.status}`);
  const contents = draft.contents ?? draft;
  const beforeRows = lpRows(contents);

  const payload = { ...BASE, syllabusId: spec.clone, mode: spec.mode,
    includeKeys: spec.includeKeys ?? null, contextSections: undefined, auto: spec.auto,
    instruction: spec.instruction || undefined, selectedBookIds: spec.selectedBookIds ?? [],
    exclusiveBooks: Boolean(spec.exclusiveBooks), withBookLookup: Boolean(spec.withBookLookup),
    requestId: `ovm-${label}-${Date.now()}`, baseUpdatedAt: draft.updatedAt,
    standardsRevision: draft.standardsRevision || undefined };
  fs.writeFileSync(`${OUT}/${label}-payload.json`, JSON.stringify(payload, null, 2));
  fs.writeFileSync(`${OUT}/${label}-before-rows.json`, JSON.stringify(beforeRows, null, 2));

  const t0 = Date.now();
  const submit = await fetchJson(`${API}/ai/generate-syllabus`, { method: "POST", headers: { Cookie: COOKIE }, body: JSON.stringify(payload) });
  fs.writeFileSync(`${OUT}/${label}-submit.json`, JSON.stringify({ status: submit.res.status, body: submit.body }, null, 2));
  console.log(label, "submit", submit.res.status, JSON.stringify(submit.body).slice(0, 220));
  if (submit.res.status !== 202) {
    fs.writeFileSync(`${OUT}/${label}-refused.json`, JSON.stringify({ status: submit.res.status, body: submit.body }, null, 2));
    process.exit(2);
  }
  const jobId = submit.body.jobId;
  let job = null;
  const pollLog = [];
  while (Date.now() - t0 < 420000) {
    const poll = await fetchJson(`${API}/ai/generate-syllabus/${jobId}`, { headers: { Cookie: COOKIE } });
    pollLog.push(`${new Date().toISOString()} ${poll.res.status} ${poll.text.slice(0, 160)}`);
    if (poll.res.status === 200) { job = poll.body; break; }
    if (poll.res.status >= 400 && poll.res.status !== 425 && poll.res.status !== 409) { job = poll.body; break; }
    await new Promise(r => setTimeout(r, 5000));
  }
  fs.writeFileSync(`${OUT}/${label}-poll.log`, pollLog.join("\n") + "\n");
  if (!job) { console.log(label, "NO TERMINAL"); process.exit(3); }
  fs.writeFileSync(`${OUT}/${label}-job.json`, JSON.stringify(job, null, 2));

  const proposal = job.result?.proposal ?? job.proposal ?? null;
  const groups = proposal?.groups ?? [];
  const lpGroup = groups.find(g => g.targetSection === "learning_plan") ?? null;
  const meta = lpGroup?.metadata ?? {};
  const groupRowsOf = g => {
    const changes = g?.changes?.values && Array.isArray(g.changes.values) ? g.changes.values.map(v => v?.value) : null;
    return Array.isArray(changes) ? changes : Array.isArray(g?.changes) ? g.changes : null;
  };
  const proposedRows = groupRowsOf(lpGroup);
  const afterRows = proposedRows ? proposedRows.map((r, i) => ({ i,
    week: String(r?.time_frame ?? r?.week_range ?? "").replace(/<[^>]*>/g, "").trim(),
    refsLen: String(r?.references ?? "").length })) : null;
  const mapping = meta.referenceMapping ?? [];
  const events = (job.events ?? []).map(e => ({ at: e.at, type: e.type, message: String(e.message ?? "") }));
  const summary = {
    label, note: spec.note, jobId, proposalId: proposal?.proposalId ?? null,
    terminalStatus: job.status ?? null, reasonCode: job.result?.reasonCode ?? job.reasonCode ?? null,
    failureMessage: job.result?.message ?? job.message ?? null,
    proposalCount: groups.length, groupsDetail: groups.map(g => ({ id: g.id, target: g.targetSection, operation: g.operation ?? null,
      changeCount: Array.isArray(g.changes?.values) ? g.changes.values.length : Array.isArray(g.changes) ? g.changes.length : 0,
      hasMapping: (g.metadata?.referenceMapping ?? []).length })),
    citationPlan: events.filter(e => e.type === "citation_plan").map(e => e.message),
    weekGapEvents: events.filter(e => /week_gap|week-gap/i.test(e.type + " " + e.message)).map(e => e.message),
    judgeEvents: events.filter(e => /citation_selection|judge|support|refus|evidence_gate|over_match/i.test(e.type + " " + e.message)).map(e => ({ type: e.type, message: e.message })).slice(0, 50),
    groundingEvents: events.filter(e => /grounding|cap|limit|clarif/i.test(e.type + " " + e.message)).map(e => e.message).slice(0, 30),
    overMatchNotice: meta.overMatchNotice ?? groups.map(g => g.metadata?.overMatchNotice).find(Boolean) ?? null,
    weekGapDiscovery: meta.weekGapDiscovery ?? null,
    searchStats: meta.searchStats ?? null,
    clarification: job.clarificationPrompt ?? job.result?.clarificationPrompt ?? null,
    beforeRows, afterRows,
    mappingStatuses: mapping.map(m => ({ rowIndex: m.rowIndex, status: m.status, sources: (m.sources ?? []).map(s => s.title),
      gaps: (m.gaps ?? []).map(g => `${g.status}:${g.reason}`), evidenceTexts: (m.evidence ?? []).map(e => ({ basis: e.basis, len: (e.text ?? "").length,
        hasContentsLine: (e.text ?? "").includes("Contents: "), hasCitationLine: (e.text ?? "").includes("Citation: "),
        hasDescriptionLine: (e.text ?? "").includes("Description: "), snippet: (e.text ?? "").slice(0, 160) })) })),
    durationMs: Date.now() - t0,
  };
  fs.writeFileSync(`${OUT}/${label}-summary.json`, JSON.stringify(summary, null, 2));
  console.log(label, "terminal", summary.terminalStatus, "reason", summary.reasonCode, "proposal", summary.proposalId);
  console.log(label, "citationPlan:", summary.citationPlan.join(" | ").slice(0, 300));
  if (summary.weekGapDiscovery) console.log(label, "weekGap:", JSON.stringify({ attempted: summary.weekGapDiscovery.weeksAttempted,
    staged: (summary.weekGapDiscovery.weeks ?? []).map(w => `${w.weekRef}: ${w.staged?.length ?? 0}staged/${w.judged?.length ?? 0}judged/${w.notJudged?.length ?? 0}not`), skip: summary.weekGapDiscovery.skippedReason }));
  if (summary.overMatchNotice) console.log(label, "overMatchNotice:", JSON.stringify(summary.overMatchNotice));
  if (afterRows) console.log(label, "rows", JSON.stringify(afterRows.map(r => `${r.i}:${r.refsLen}`)));
})().catch(e => { console.error(e); process.exit(1); });
