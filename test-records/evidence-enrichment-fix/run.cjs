"use strict";
// Live generation harness for the legacy-sweep / route-coverage matrix.
// Disposable clones only; never submits a user draft. No applies.
// Captures job events verbatim, all LP rows before/after, judge/citation events.
//
// Usage:
//   node run.cjs LABEL CLONE_ID MODE AUTO INSTRUCTION \
//     [INCLUDE_KEYS_csv|none] [BOOK_LOOKUP=true|false] [SELECTED_BOOKS_csv|none] [EXCLUSIVE=true|false]
const fs = require("node:fs");
const path = require("node:path");
const ROOT = __dirname;
const BASE = process.env.BASE || "http://127.0.0.1:5000";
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

const [label, clone, mode, autoArg, ...rest] = process.argv.slice(2);
const instruction = rest[0] ?? "";
const includeKeys = rest[1] && rest[1] !== "none" ? rest[1].split(",") : null;
const bookLookup = (rest[2] ?? "true") !== "false";
const selectedBookIds = rest[3] && rest[3] !== "none" ? rest[3].split(",") : [];
const exclusiveBooks = (rest[4] ?? "false") === "true";
if (!label || !clone || !mode) throw new Error("usage: node run.cjs LABEL CLONE MODE AUTO INSTRUCTION [KEYS] [LOOKUP] [BOOKS] [EXCLUSIVE]");

const clean = v => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const lpRows = contents => {
  const lp = Array.isArray(contents) ? contents : contents?.learning_plan;
  if (!Array.isArray(lp)) return [];
  return lp.map((r, i) => ({ i,
    week: clean(r.time_frame ?? r.week_range ?? r.week ?? r.timeFrame),
    topic: clean(r.content_area ?? r.learning_content ?? r.topics ?? r.contentArea).slice(0, 240),
    care: Boolean(r.careWeek) || /care\s*week/i.test(String(r.topics ?? r.topic ?? "")),
    refsLen: String(r.references ?? "").length,
    refs: String(r.references ?? ""),
  }));
};
async function fetchJson(url, opts = {}) {
  const res = await fetch(url, { ...opts, headers: { ...(opts.headers ?? {}), ...(opts.body ? { "Content-Type": "application/json" } : {}) } });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = { raw: text }; }
  return { res, body, text };
}

(async () => {
  if (!COOKIE) await relogin();
  let { res: draftRes, body: draft } = await fetchJson(`${API}/syllabus/${clone}`, { headers: { Cookie: COOKIE } });
  if (draftRes.status === 401) {
    await relogin();
    ({ res: draftRes, body: draft } = await fetchJson(`${API}/syllabus/${clone}`, { headers: { Cookie: COOKIE } }));
  }
  if (draftRes.status !== 200) throw new Error(`draft fetch ${draftRes.status}: ${JSON.stringify(draft).slice(0, 220)}`);
  const contents = draft.contents ?? draft;
  const beforeRows = lpRows(contents);
  fs.writeFileSync(path.join(ROOT, `${label}-before-rows.json`), JSON.stringify(beforeRows, null, 2));

  const payload = { syllabusId: clone, mode, auto: autoArg === "true",
    ...(includeKeys ? { includeKeys } : {}), currentContents: contents, instruction,
    withBookLookup: bookLookup, exclusiveBooks,
    ...(selectedBookIds.length ? { selectedBookIds } : {}),
    requestId: `lsc-${label}-${Date.now()}`, baseUpdatedAt: draft.updatedAt,
    standardsRevision: draft.standardsRevision || undefined };
  fs.writeFileSync(path.join(ROOT, `${label}-payload.json`), JSON.stringify(payload, null, 2));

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
    if (poll.res.status === 401 && reauths < 12) {
      reauths++; pollLog.push(`${new Date().toISOString()} 401 reauth#${reauths}`); await relogin();
      poll = await fetchJson(`${API}/ai/generate-syllabus/${jobId}`, { headers: { Cookie: COOKIE } });
    }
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
  const groupRowsOf = g => Array.isArray(g?.changes) ? g.changes : null;
  const lpGroup = groups.find(g => g.targetSection === "learning_plan") ?? null;
  const afterRows = lpGroup ? lpRows(groupRowsOf(lpGroup)) : null;
  const events = (job.events ?? []).map(e => ({ at: e.at, type: e.type, message: String(e.message ?? "") }));
  fs.writeFileSync(path.join(ROOT, `${label}-events.json`), JSON.stringify(events, null, 2));
  const terminal = events.filter(e => ["failed", "no_changes", "done", "guard_rejected", "clarification"].includes(e.type));
  const mapping = lpGroup?.metadata?.referenceMapping ?? [];
  const review = lpGroup?.metadata?.referenceReview ?? [];
  const summary = {
    label, base: BASE, clone, instruction, mode, auto: autoArg === "true",
    includeKeys, bookLookup, selectedBookIds, exclusiveBooks, jobId,
    proposalId: proposal?.proposalId ?? null,
    status: job.status ?? null,
    reasonCode: job.result?.reasonCode ?? job.reasonCode ?? null,
    noChanges: job.result?.noChanges ?? job.noChanges ?? null,
    resultMessage: job.result?.message ?? job.message ?? null,
    error: job.error ?? job.result?.message ?? job.message ?? null,
    terminalEvents: terminal, allEvents: events, proposalCount: groups.length,
    groupsDetail: groups.map(g => ({ id: g.id, target: g.targetSection, operation: g.operation ?? null,
      changeCount: groupRowsOf(g)?.length ?? 0, authorizationMode: g.authorization?.mode ?? null,
      mappingCount: (g.metadata?.referenceMapping ?? []).length,
      diagnostics: g.metadata?.citationDiagnostics ?? null,
      metadataKeys: Object.keys(g.metadata ?? {}) })),
    beforeRows, afterRows,
    perWeekMapping: mapping.map(m => ({ rowIndex: m.rowIndex, status: m.status, reason: m.reason ?? null,
      sources: (m.sources ?? []).map(s => s.title ?? s.bookId ?? s), gaps: (m.gaps ?? []).map(g => g.reason ?? g.status ?? g),
      evidence: (m.evidence ?? []).map(e => ({ basis: e.basis, text: String(e.text ?? "").slice(0, 260) })) })),
    perWeekReview: review.map(r => ({ rowIndex: r.rowIndex, rowStatus: r.rowStatus, advisoryVerdict: r.advisoryVerdict,
      evidenceStatus: r.evidenceStatus, uncoveredSubtopics: r.uncoveredSubtopics ?? [] })),
    citationPlan: events.filter(e => e.type === "citation_plan").map(e => e.message),
    citationReuse: events.filter(e => e.type === "citation_reuse").map(e => e.message),
    groundingGap: events.filter(e => /grounding_gap/i.test(e.type)).map(e => ({ type: e.type, message: e.message })),
    weekGap: events.filter(e => /week.?gap|relaxed/i.test(e.type + " " + e.message)).map(e => ({ type: e.type, message: e.message })),
    judgeEvents: events.filter(e => /citation_selection|judge|support|refus|week.?gap|citation_reuse|evidence_gate/i.test(e.type + " " + e.message)).map(e => ({ type: e.type, message: e.message.slice(0, 900) })),
    dropReasons: events.filter(e => /drop|excluded|unchanged|no_changes|no reviewable/i.test(e.type + " " + e.message)).map(e => ({ type: e.type, message: e.message.slice(0, 900) })),
    durationMs: Date.now() - t0,
  };
  fs.writeFileSync(path.join(ROOT, `${label}-summary.json`), JSON.stringify(summary, null, 2));
  console.log(label, "terminal", summary.status, "reason", summary.reasonCode, "proposal", summary.proposalId);
  console.log(label, "error", String(summary.error).slice(0, 400));
  console.log(label, "events", events.length, JSON.stringify(terminal.map(e => `${e.type}: ${e.message.slice(0, 180)}`)));
  console.log(label, "citationPlan", summary.citationPlan.join(" | ").slice(0, 320));
  console.log(label, "citationReuse", summary.citationReuse.join(" | ").slice(0, 320));
  console.log(label, "groups", JSON.stringify(summary.groupsDetail));
})().catch(e => { console.error(e); process.exit(1); });
