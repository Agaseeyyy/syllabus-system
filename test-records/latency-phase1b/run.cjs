"use strict";
// §143 live fill harness. Disposable clones only; no proposal is applied.
// Usage: QA_EMAIL=... QA_PASSWORD=... BASE=http://127.0.0.1:5000 node run.cjs LABEL CLONE
// Credentials are read from the environment only — never written to artifacts.
const fs = require("node:fs");
const path = require("node:path");
const ROOT = __dirname;
const BASE = process.env.BASE || "http://127.0.0.1:5000";
const API = `${BASE}/api/v1`;
const LOG = process.env.BACKEND_LOG || "/tmp/opencode/backend-main.log";
const COOKIE_FILE = process.env.COOKIE_FILE || "/tmp/opencode/phase1b-cookie.txt";
let COOKIE = fs.existsSync(COOKIE_FILE) ? fs.readFileSync(COOKIE_FILE, "utf8").trim() : "";
if (!process.env.QA_EMAIL || !process.env.QA_PASSWORD) throw new Error("QA_EMAIL/QA_PASSWORD required (not stored in artifacts)");

async function relogin() {
  const res = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
    body: JSON.stringify({ email: process.env.QA_EMAIL, password: process.env.QA_PASSWORD }),
  });
  if (!res.ok) throw new Error(`relogin ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("set-cookie")];
  COOKIE = setCookies.filter(Boolean).map(c => c.split(";")[0]).join("; ");
  fs.writeFileSync(COOKIE_FILE, COOKIE, { mode: 0o600 });
  return COOKIE;
}

const [label, clone] = process.argv.slice(2);
if (!label || !clone) throw new Error("usage: node run.cjs LABEL CLONE");

const INSTRUCTION = "Fill every empty cell in Course Outcomes, Learning Plan, IX. COURSE ASSESSMENT MEASURES and 1 other section without changing existing content.";
const INCLUDE_KEYS = ["course_assessment_measures", "continuous_quality_improvement_measures", "course_outcomes", "learning_plan"];

const clean = v => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const lpRows = contents => {
  const lp = Array.isArray(contents) ? contents : contents?.learning_plan;
  if (!Array.isArray(lp)) return [];
  return lp.map((r, i) => ({ i,
    week: clean(r.time_frame ?? r.week_range ?? r.week ?? r.timeFrame),
    topic: clean(r.content_area ?? r.learning_content ?? r.topics ?? r.contentArea).slice(0, 200),
    care: /care\s*week/i.test(String(r.content_area ?? "")),
    refsLen: String(r.references ?? "").length }));
};
async function fetchJson(url, opts = {}) {
  const res = await fetch(url, { ...opts, headers: { ...(opts.headers ?? {}), ...(opts.body ? { "Content-Type": "application/json" } : {}) } });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = { raw: text }; }
  return { res, body, text };
}

(async () => {
  const logStart = fs.existsSync(LOG) ? fs.statSync(LOG).size : 0;
  if (!COOKIE) await relogin();
  let { res: draftRes, body: draft } = await fetchJson(`${API}/syllabus/${clone}`, { headers: { Cookie: COOKIE } });
  if (draftRes.status === 401) { await relogin(); ({ res: draftRes, body: draft } = await fetchJson(`${API}/syllabus/${clone}`, { headers: { Cookie: COOKIE } })); }
  if (draftRes.status !== 200) throw new Error(`draft fetch ${draftRes.status}: ${JSON.stringify(draft).slice(0, 220)}`);
  const contents = draft.contents ?? draft;
  fs.writeFileSync(path.join(ROOT, `${label}-before-rows.json`), JSON.stringify(lpRows(contents), null, 2));

  const payload = { syllabusId: clone, mode: "segment", auto: false, includeKeys: INCLUDE_KEYS,
    currentContents: contents, instruction: INSTRUCTION, withBookLookup: true, exclusiveBooks: false,
    requestId: `c143-${label}-${Date.now()}`, baseUpdatedAt: draft.updatedAt, standardsRevision: draft.standardsRevision || undefined };
  fs.writeFileSync(path.join(ROOT, `${label}-payload.json`), JSON.stringify({ ...payload, instruction: INSTRUCTION }, null, 2));

  const t0 = Date.now();
  let submit = await fetchJson(`${API}/ai/generate-syllabus`, { method: "POST", headers: { Cookie: COOKIE }, body: JSON.stringify(payload) });
  if (submit.res.status === 401) { await relogin(); submit = await fetchJson(`${API}/ai/generate-syllabus`, { method: "POST", headers: { Cookie: COOKIE }, body: JSON.stringify(payload) }); }
  fs.writeFileSync(path.join(ROOT, `${label}-submit.json`), JSON.stringify({ status: submit.res.status, body: submit.body }, null, 2));
  console.log(label, "submit", submit.res.status, JSON.stringify(submit.body).slice(0, 220));
  if (submit.res.status !== 202) process.exit(2);
  const jobId = submit.body.jobId;
  let job = null;
  const pollLog = [];
  let reauths = 0;
  while (Date.now() - t0 < 540000) {
    let poll = await fetchJson(`${API}/ai/generate-syllabus/${jobId}`, { headers: { Cookie: COOKIE } });
    if (poll.res.status === 401 && reauths < 12) { reauths++; pollLog.push(`${new Date().toISOString()} 401 reauth#${reauths}`); await relogin();
      poll = await fetchJson(`${API}/ai/generate-syllabus/${jobId}`, { headers: { Cookie: COOKIE } }); }
    pollLog.push(`${new Date().toISOString()} ${poll.res.status} ${poll.text.slice(0, 200)}`);
    if (poll.res.status === 200) { job = poll.body; break; }
    if (poll.res.status >= 400 && poll.res.status !== 425 && poll.res.status !== 409) { job = poll.body; break; }
    await new Promise(r => setTimeout(r, 5000));
  }
  fs.writeFileSync(path.join(ROOT, `${label}-poll.log`), pollLog.join("\n") + "\n");
  if (!job) { console.log(label, "NO TERMINAL"); process.exit(3); }
  const wallMs = Date.now() - t0;
  if (fs.existsSync(LOG)) {
    const fd = fs.openSync(LOG, "r");
    const buf = Buffer.alloc(fs.statSync(LOG).size - logStart);
    fs.readSync(fd, buf, 0, buf.length, logStart);
    fs.closeSync(fd);
    fs.writeFileSync(path.join(ROOT, `${label}-backend.log`), buf.toString("utf8"));
  }
  fs.writeFileSync(path.join(ROOT, `${label}-job.json`), JSON.stringify(job, null, 2));
  const proposal = job.result?.proposal ?? job.proposal ?? null;
  fs.writeFileSync(path.join(ROOT, `${label}-proposal.json`), JSON.stringify(proposal, null, 2));
  const groups = proposal?.groups ?? [];
  const groupRowsOf = g => Array.isArray(g?.changes) ? g.changes : null;
  const lpGroup = groups.find(g => g.targetSection === "learning_plan") ?? null;
  const events = (job.events ?? []).map(e => ({ at: e.at, type: e.type, message: String(e.message ?? "") }));
  fs.writeFileSync(path.join(ROOT, `${label}-events.json`), JSON.stringify(events, null, 2));
  const mapping = lpGroup?.metadata?.referenceMapping ?? [];
  const summary = {
    label, base: BASE, clone, instruction: INSTRUCTION, mode: "segment", auto: false, includeKeys: INCLUDE_KEYS,
    jobId, proposalId: proposal?.proposalId ?? null, status: job.status ?? null, wallMs,
    phases: job.phases ?? [], reasonCode: job.result?.reasonCode ?? job.reasonCode ?? null,
    terminalEvents: events.filter(e => ["failed", "no_changes", "done", "guard_rejected", "clarification"].includes(e.type)),
    proposalCount: groups.length,
    groupsDetail: groups.map(g => ({ id: g.id, target: g.targetSection, changeCount: groupRowsOf(g)?.length ?? 0,
      mappingCount: (g.metadata?.referenceMapping ?? []).length })),
    perWeekMapping: mapping.map(m => ({ rowIndex: m.rowIndex, status: m.status, reason: m.reason ?? null,
      sources: (m.sources ?? []).map(s => s.title ?? s.bookId ?? s), gaps: (m.gaps ?? []).map(g => g.reason ?? g.status ?? g) })),
    citationEvents: events.filter(e => /citation|assessment|judge|oracle|week-level/i.test(e.type + " " + e.message)).map(e => ({ type: e.type, message: e.message.slice(0, 1400) })),
  };
  fs.writeFileSync(path.join(ROOT, `${label}-summary.json`), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({ label, jobId, proposalId: summary.proposalId, status: summary.status,
    wallMs, phaseMs: summary.phases.map(p => `${p.name}=${p.ms}`), weeks: summary.perWeekMapping.length,
    cited: summary.perWeekMapping.filter(m => (m.sources ?? []).length).length }));
})().catch(e => { console.error(e.stack); process.exit(1); });
