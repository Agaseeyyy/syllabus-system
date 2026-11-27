"use strict";
// §151 live run 1 (clone only). Full/auto + 4 selected books + exclusiveBooks.
// No applies; the source draft is never written.
const fs = require("node:fs");
const path = require("node:path");
const ROOT = __dirname;
const BASE = process.env.BASE || "http://127.0.0.1:5001";
const API = `${BASE}/api/v1`;
const COOKIE_FILE = "/tmp/opencode/selected-override-cookie.txt";
const CLONE = "cmwyysu010000x9se151ovr1";
const BOOKS = [
  "cmuvx29is090ypy8kdjd11e3u", // HTML (2023)
  "cmv475i8a03k21h8kq8xtl6cm", // Beginning Git and GitHub (2024)
  "cmu7buf1s02cc7q8k8pdo6472", // JavaScript (2021)
  "cmtt1clbe00o94k8kmizzjohh", // JavaScript for Web Developers (2023)
];
let COOKIE = fs.existsSync(COOKIE_FILE) ? fs.readFileSync(COOKIE_FILE, "utf8").trim() : "";

async function relogin() {
  const res = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
    body: JSON.stringify({
      email: process.env.QA_EMAIL || "qa-instructor@cspc.edu.ph",
      password: process.env.QA_PASSWORD,
    }),
  });
  if (!res.ok) throw new Error(`relogin ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("set-cookie")];
  COOKIE = setCookies.filter(Boolean).map(item => item.split(";")[0]).join("; ");
  fs.writeFileSync(COOKIE_FILE, COOKIE, { mode: 0o600 });
  return COOKIE;
}

async function json(url, options = {}) {
  const res = await fetch(url, { ...options, headers: { ...(options.headers ?? {}),
    ...(options.body ? { "Content-Type": "application/json" } : {}) } });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = { raw: text }; }
  return { res, body, text };
}

(async () => {
  if (!process.env.QA_PASSWORD) throw new Error("QA_PASSWORD required (never written to artifacts)");
  if (!COOKIE) await relogin();
  let draftCall = await json(`${API}/syllabus/${CLONE}`, { headers: { Cookie: COOKIE } });
  if (draftCall.res.status === 401) { await relogin(); draftCall = await json(`${API}/syllabus/${CLONE}`, { headers: { Cookie: COOKIE } }); }
  if (draftCall.res.status !== 200) throw new Error(`draft fetch ${draftCall.res.status}: ${JSON.stringify(draftCall.body).slice(0, 240)}`);
  const draft = draftCall.body;
  const payload = {
    syllabusId: CLONE, mode: "full", auto: true, instruction: "", withBookLookup: true,
    exclusiveBooks: true, selectedBookIds: BOOKS,
    requestId: `excl151-r1-${Date.now()}`, baseUpdatedAt: draft.updatedAt,
    standardsRevision: draft.standardsRevision || undefined,
    currentContents: draft.contents,
  };
  fs.writeFileSync(path.join(ROOT, "R1-payload.json"), JSON.stringify(payload, null, 2));
  let submit = await json(`${API}/ai/generate-syllabus`, { method: "POST", headers: { Cookie: COOKIE }, body: JSON.stringify(payload) });
  if (submit.res.status === 401) { await relogin(); submit = await json(`${API}/ai/generate-syllabus`, { method: "POST", headers: { Cookie: COOKIE }, body: JSON.stringify(payload) }); }
  fs.writeFileSync(path.join(ROOT, "R1-submit.json"), JSON.stringify({ http: submit.res.status, body: submit.body }, null, 2));
  if (submit.res.status !== 202) throw new Error(`submit ${submit.res.status}: ${JSON.stringify(submit.body).slice(0, 300)}`);
  const jobId = submit.body.jobId;
  const pollLog = [];
  let job = null;
  const started = Date.now();
  while (Date.now() - started < 600000) {
    let poll = await json(`${API}/ai/generate-syllabus/${jobId}`, { headers: { Cookie: COOKIE } });
    if (poll.res.status === 401) { await relogin(); poll = await json(`${API}/ai/generate-syllabus/${jobId}`, { headers: { Cookie: COOKIE } }); }
    pollLog.push(`${new Date().toISOString()} ${poll.res.status} ${poll.text.slice(0, 140)}`);
    if (poll.res.status === 200) { job = poll.body; break; }
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  fs.writeFileSync(path.join(ROOT, "R1-poll.log"), pollLog.join("\n") + "\n");
  if (!job) throw new Error("no terminal job");
  fs.writeFileSync(path.join(ROOT, "R1-job.json"), JSON.stringify(job, null, 2));
  const proposal = job.result?.proposal ?? job.proposal ?? null;
  fs.writeFileSync(path.join(ROOT, "R1-proposal.json"), JSON.stringify(proposal, null, 2));
  const question = proposal?.groups?.find(group => group.metadata?.clarification?.targets?.length)?.metadata?.clarification ?? null;
  const summary = {
    clone: CLONE, jobId, status: job.status, proposalId: proposal?.proposalId ?? null,
    selectedBookIds: BOOKS, question: question && {
      kind: question.kind, reason: question.reason, options: question.options,
      selectionSource: question.selectionSource, bookIds: question.bookIds,
      targets: question.targets, answers: question.answers ?? [],
    },
    terminalEvents: (job.events ?? []).filter(event => ["done", "failed", "clarification", "guard_rejected", "no_changes"].includes(event.type))
      .map(({ type, message }) => ({ type, message: String(message).slice(0, 300) })),
  };
  fs.writeFileSync(path.join(ROOT, "R1-summary.json"), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({ jobId, status: job.status, proposalId: summary.proposalId,
    targets: question?.targets?.length ?? 0, targetRows: question?.targets?.map(target => target.rowIndex) ?? [] }));
})().catch(error => { console.error(error.stack); process.exit(1); });
