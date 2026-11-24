"use strict";
// Live harness for the §113 relaxed second pass. Fresh disposable clones only;
// no applies, no source-draft writes. Reconstructs the baseline full-generation
// payload from the saved proposal so the same 13-week plan is regenerated.
// Usage: node run.cjs LABEL CLONE_ID [BASE]
const fs = require("node:fs");
const path = require("node:path");
const ROOT = __dirname;
const BASE = process.argv[4] || process.env.BASE || "http://127.0.0.1:5001";
const API = `${BASE}/api/v1`;
const COOKIE_FILE = path.join(ROOT, "cookie.txt");
let COOKIE = fs.existsSync(COOKIE_FILE) ? fs.readFileSync(COOKIE_FILE, "utf8").trim() : "";
async function relogin() {
  const res = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
    body: JSON.stringify({ email: "qa-instructor@cspc.edu.ph", password: "QAPassword123!" }),
  });
  if (!res.ok) throw new Error(`relogin ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("set-cookie")];
  COOKIE = setCookies.filter(Boolean).map(c => c.split(";")[0]).join("; ");
  fs.writeFileSync(COOKIE_FILE, COOKIE, { mode: 0o600 });
  return COOKIE;
}
const [label, clone] = process.argv.slice(2);
if (!label || !clone) throw new Error("usage: node run.cjs LABEL CLONE_ID [BASE]");
const clean = v => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const lpRows = contents => {
  const lp = Array.isArray(contents) ? contents : contents?.learning_plan;
  if (!Array.isArray(lp)) return [];
  return lp.map((r, i) => ({ i, week: clean(r.time_frame), content: clean(r.content_area).slice(0, 200),
    care: /care\s*week/i.test(String(r.time_frame ?? "") + String(r.content_area ?? "")),
    refsLen: String(r.references ?? "").length, refs: String(r.references ?? "") }));
};
async function fetchJson(url, opts = {}) {
  const res = await fetch(url, { ...opts, headers: { ...(opts.headers ?? {}), ...(opts.body ? { "Content-Type": "application/json" } : {}) } });
  const text = await res.text();
  let body = null; try { body = JSON.parse(text); } catch { body = { raw: text }; }
  return { res, body, text };
}
(async () => {
  if (!COOKIE) await relogin();
  let { res: draftRes, body: draft } = await fetchJson(`${API}/syllabus/${clone}`, { headers: { Cookie: COOKIE } });
  if (draftRes.status === 401) { await relogin(); ({ res: draftRes, body: draft } = await fetchJson(`${API}/syllabus/${clone}`, { headers: { Cookie: COOKIE } })); }
  if (draftRes.status !== 200) throw new Error(`draft fetch ${draftRes.status}: ${JSON.stringify(draft).slice(0, 220)}`);
  const baseline = JSON.parse(fs.readFileSync(path.join(ROOT, "baseline-proposal.json"), "utf8"));
  const baselineLP = baseline.groups.find(g => g.targetSection === "learning_plan").changes;
  const contents = { ...(draft.contents ?? draft), learning_plan: structuredClone(baselineLP) };
  const beforeRows = lpRows(contents);
  fs.writeFileSync(path.join(ROOT, `${label}-before-rows.json`), JSON.stringify(beforeRows, null, 2));
  // auto:false is the explicit full-generation commitment (no classifier
  // narrowing); the baseline full proposal used this same panel path.
  const payload = { syllabusId: clone, mode: "full", auto: process.env.AUTO !== "false", currentContents: contents,
    instruction: process.env.INSTRUCTION || "Add reference citations for every week in the learning plan.",
    withBookLookup: true, requestId: `ar-${label}-${Date.now()}`, baseUpdatedAt: draft.updatedAt,
    standardsRevision: draft.standardsRevision || undefined };
  fs.writeFileSync(path.join(ROOT, `${label}-payload.json`), JSON.stringify(payload, null, 2));
  const t0 = Date.now();
  let submit = await fetchJson(`${API}/ai/generate-syllabus`, { method: "POST", headers: { Cookie: COOKIE }, body: JSON.stringify(payload) });
  if (submit.res.status === 401) { await relogin(); submit = await fetchJson(`${API}/ai/generate-syllabus`, { method: "POST", headers: { Cookie: COOKIE }, body: JSON.stringify(payload) }); }
  fs.writeFileSync(path.join(ROOT, `${label}-submit.json`), JSON.stringify({ status: submit.res.status, body: submit.body }, null, 2));
  console.log(label, "submit", submit.res.status, JSON.stringify(submit.body).slice(0, 220));
  if (submit.res.status !== 202) process.exit(2);
  const jobId = submit.body.jobId;
  let job = null; const pollLog = []; let reauths = 0;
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
  fs.writeFileSync(path.join(ROOT, `${label}-job.json`), JSON.stringify(job, null, 2));
  const proposal = job.result?.proposal ?? job.proposal ?? null;
  fs.writeFileSync(path.join(ROOT, `${label}-proposal.json`), JSON.stringify(proposal, null, 2));
  const groups = proposal?.groups ?? [];
  const lpGroup = groups.find(g => g.targetSection === "learning_plan") ?? null;
  const afterRows = lpGroup ? lpRows(lpGroup.changes) : null;
  const events = (job.events ?? []).map(e => ({ at: e.at, type: e.type, message: String(e.message ?? "") }));
  fs.writeFileSync(path.join(ROOT, `${label}-events.json`), JSON.stringify(events, null, 2));
  const relaxed = events.filter(e => /Relaxed second-pass/.test(e.message));
  const summary = { label, base: BASE, clone, jobId, proposalId: proposal?.proposalId ?? null,
    status: job.status ?? null, reasonCode: job.result?.reasonCode ?? job.reasonCode ?? null,
    resultMessage: job.result?.message ?? job.message ?? null,
    terminalEvents: events.filter(e => ["failed", "no_changes", "done", "guard_rejected", "clarification"].includes(e.type)),
    beforeRows, afterRows,
    relaxedEvents: relaxed.map(e => e.message),
    judgeEvents: events.filter(e => /citation_selection|judge|week.?gap|relaxed|citation_reuse|evidence_gate/i.test(e.type + " " + e.message)).map(e => ({ type: e.type, message: e.message.slice(0, 700) })),
    weekGap: events.filter(e => /week.?gap/i.test(e.type)).map(e => ({ type: e.type, message: e.message.slice(0, 700) })),
    relaxedDiagnostics: lpGroup?.metadata?.relaxedSecondPass ?? null,
    weekGapDiagnostics: lpGroup?.metadata?.weekGapDiscovery ?? null,
    citationPlan: events.filter(e => e.type === "citation_plan").map(e => e.message),
    durationMs: Date.now() - t0 };
  fs.writeFileSync(path.join(ROOT, `${label}-summary.json`), JSON.stringify(summary, null, 2));
  console.log(label, "terminal", summary.status, "reason", summary.reasonCode, "proposal", summary.proposalId, "ms", summary.durationMs);
  console.log(label, "relaxedEvents", JSON.stringify(summary.relaxedEvents));
  console.log(label, "perWeek", JSON.stringify((summary.afterRows ?? []).map(r => ({ week: r.week, cites: r.refsLen }))));
})().catch(e => { console.error(e); process.exit(1); });
