"use strict";
// §151 live actions on the clone: out-of-target rejection, then three different
// per-target answers. No proposal is applied; the user draft is never written.
const fs = require("node:fs");
const path = require("node:path");
const ROOT = __dirname;
const BASE = process.env.BASE || "http://127.0.0.1:5001";
const API = `${BASE}/api/v1`;
const COOKIE_FILE = "/tmp/opencode/selected-override-cookie.txt";
let COOKIE = fs.readFileSync(COOKIE_FILE, "utf8").trim();
const R1 = JSON.parse(fs.readFileSync(path.join(ROOT, "R1-summary.json"), "utf8"));
const CLONE = R1.clone;
const PROPOSAL_ID = R1.proposalId;
const BOOKS = {
  html: "cmuvx29is090ypy8kdjd11e3u",
  git: "cmv475i8a03k21h8kq8xtl6cm",
  js: "cmu7buf1s02cc7q8k8pdo6472",
  jsweb: "cmtt1clbe00o94k8kmizzjohh",
};
const target = (rowIndex, bookIds, week) => ({ rowIndex, bookIds, week });

async function json(url, options = {}) {
  const res = await fetch(url, { ...options, headers: { ...(options.headers ?? {}),
    ...(options.body ? { "Content-Type": "application/json" } : {}) } });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = { raw: text }; }
  return { res, body, text };
}
async function relogin() {
  const res = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
    body: JSON.stringify({ email: process.env.QA_EMAIL || "qa-instructor@cspc.edu.ph", password: process.env.QA_PASSWORD }),
  });
  if (!res.ok) throw new Error(`relogin ${res.status}`);
  COOKIE = (res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("set-cookie")])
    .filter(Boolean).map(item => item.split(";")[0]).join("; ");
  fs.writeFileSync(COOKIE_FILE, COOKIE, { mode: 0o600 });
}
async function patchAnswer(option, answerTarget) {
  let call = await json(`${API}/syllabus/${CLONE}/ai-updates/${PROPOSAL_ID}/clarification`, {
    method: "PATCH", headers: { Cookie: COOKIE },
    body: JSON.stringify({ option, target: answerTarget }),
  });
  if (call.res.status === 401) { await relogin(); call = await json(`${API}/syllabus/${CLONE}/ai-updates/${PROPOSAL_ID}/clarification`, {
    method: "PATCH", headers: { Cookie: COOKIE }, body: JSON.stringify({ option, target: answerTarget }),
  }); }
  return { http: call.res.status, body: call.body };
}
async function submit(payload) {
  let call = await json(`${API}/ai/generate-syllabus`, {
    method: "POST", headers: { Cookie: COOKIE }, body: JSON.stringify(payload),
  });
  if (call.res.status === 401) { await relogin(); call = await json(`${API}/ai/generate-syllabus`, {
    method: "POST", headers: { Cookie: COOKIE }, body: JSON.stringify(payload),
  }); }
  return call;
}
async function poll(jobId) {
  const started = Date.now();
  while (Date.now() - started < 600000) {
    let call = await json(`${API}/ai/generate-syllabus/${jobId}`, { headers: { Cookie: COOKIE } });
    if (call.res.status === 401) { await relogin(); call = await json(`${API}/ai/generate-syllabus/${jobId}`, { headers: { Cookie: COOKIE } }); }
    if (call.res.status === 200) return call.body;
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  return null;
}
async function basePayload(label, instruction, overrides) {
  let draftCall = await json(`${API}/syllabus/${CLONE}`, { headers: { Cookie: COOKIE } });
  if (draftCall.res.status === 401) {
    await relogin();
    draftCall = await json(`${API}/syllabus/${CLONE}`, { headers: { Cookie: COOKIE } });
  }
  if (draftCall.res.status !== 200) throw new Error(`draft ${draftCall.res.status}`);
  return {
    syllabusId: CLONE, mode: "segment", includeKeys: ["learning_plan"], auto: false,
    instruction, withBookLookup: true, exclusiveBooks: true,
    selectedBookIds: overrides.bookIds,
    ...(overrides.overrideEvidenceForBookIds ? { overrideEvidenceForBookIds: overrides.overrideEvidenceForBookIds } : {}),
    ...(overrides.overrideTarget ? { overrideTarget: overrides.overrideTarget } : {}),
    requestId: `excl151-${label}-${Date.now()}`, baseUpdatedAt: draftCall.body.updatedAt,
    standardsRevision: draftCall.body.standardsRevision || undefined,
    currentContents: draftCall.body.contents,
  };
}
const clean = value => String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const rows = proposal => {
  const group = proposal?.groups?.find(item => item.targetSection === "learning_plan");
  return Array.isArray(group?.changes) ? group.changes.map((row, index) => ({ index,
    week: clean(row.time_frame), refs: clean(row.references).slice(0, 500) })) : [];
};

(async () => {
  if (!process.env.QA_PASSWORD) throw new Error("QA_PASSWORD required (never written to artifacts)");
  const receipts = { proposalId: PROPOSAL_ID, clone: CLONE, steps: [] };

  // 1. Unanswered, out-of-target override must be rejected before any job is made.
  const badTarget = target(2, [BOOKS.html], "Weeks 4-5");
  const badPayload = await basePayload("reject", "Add HTML to Weeks 4-5.", {
    bookIds: [BOOKS.html], overrideEvidenceForBookIds: [BOOKS.html], overrideTarget: badTarget,
  });
  const badSubmit = await submit(badPayload);
  receipts.steps.push({ step: "out_of_target_rejected", http: badSubmit.res.status,
    body: badSubmit.body, jobId: badSubmit.body?.jobId ?? null });
  if (badSubmit.res.status !== 400 || badSubmit.body?.data?.reasonCode !== "OVERRIDE_OUT_OF_SCOPE") {
    throw new Error(`expected out-of-scope 400, got ${badSubmit.res.status} ${JSON.stringify(badSubmit.body).slice(0, 300)}`);
  }

  // 2. Add as reference for exactly one target: the flagged Weeks 15-16 row.
  const includeTarget = R1.question.targets.find(item => item.rowIndex === 9);
  if (!includeTarget) throw new Error("include target row 9 missing");
  const includePatch = await patchAnswer("include_anyway", target(9, includeTarget.bookIds, includeTarget.week));
  const includePayload = await basePayload("include", `Add HTML to the ${includeTarget.week} references in the Learning Plan only. Do not change any other week.`, {
    bookIds: includeTarget.bookIds, overrideEvidenceForBookIds: includeTarget.bookIds,
    overrideTarget: target(9, includeTarget.bookIds, includeTarget.week),
  });
  const includeSubmit = await submit(includePayload);
  const includeJob = includeSubmit.res.status === 202 ? await poll(includeSubmit.body.jobId) : null;
  const includeProposal = includeJob?.result?.proposal ?? null;
  fs.writeFileSync(path.join(ROOT, "A1-include-job.json"), JSON.stringify(includeJob, null, 2));
  fs.writeFileSync(path.join(ROOT, "A1-include-payload.json"), JSON.stringify(includePayload, null, 2));
  receipts.steps.push({ step: "include_anyway", target: includeTarget, patch: includePatch,
    http: includeSubmit.res.status, jobId: includeSubmit.body?.jobId ?? null,
    status: includeJob?.status ?? null, proposalId: includeProposal?.proposalId ?? null,
    overrideEvents: (includeJob?.events ?? []).filter(event => event.type === "evidence_override").map(event => event.message),
    overrideMetadata: includeProposal?.groups?.map(group => group.metadata?.evidenceOverride
      ? { targetSection: group.targetSection, overrideReason: group.metadata?.overrideReason,
        overrideBookIds: group.metadata?.overrideBookIds } : null).filter(Boolean) ?? [],
    rows: rows(includeProposal) });

  // 3. Move to additional for a different target: the flagged Weeks 11-12 row.
  const moveTarget = R1.question.targets.find(item => item.rowIndex === 7);
  if (!moveTarget) throw new Error("move target row 7 missing");
  const movePatch = await patchAnswer("move_to_additional", target(7, moveTarget.bookIds, moveTarget.week));
  const movePayload = await basePayload("move", "Add HTML to the Suggested Additional References section.", {
    bookIds: moveTarget.bookIds,
  });
  const moveSubmit = await submit(movePayload);
  const moveJob = moveSubmit.res.status === 202 ? await poll(moveSubmit.body.jobId) : null;
  const moveProposal = moveJob?.result?.proposal ?? null;
  fs.writeFileSync(path.join(ROOT, "A2-move-job.json"), JSON.stringify(moveJob, null, 2));
  receipts.steps.push({ step: "move_to_additional", target: moveTarget, patch: movePatch,
    http: moveSubmit.res.status, jobId: moveSubmit.body?.jobId ?? null,
    status: moveJob?.status ?? null, proposalId: moveProposal?.proposalId ?? null,
    rows: rows(moveProposal) });

  // 4. Don't include for a third target: Weeks 4-5 (row 2), HTML + Git. No generation.
  const excludeTarget = R1.question.targets.find(item => item.rowIndex === 2);
  const excludePatch = await patchAnswer("exclude", target(2, excludeTarget.bookIds, excludeTarget.week));
  receipts.steps.push({ step: "exclude", target: excludeTarget, patch: excludePatch });

  const pendingCall = await json(`${API}/syllabus/${CLONE}/ai-updates`, { headers: { Cookie: COOKIE } });
  const pending = (pendingCall.body?.proposals ?? []).find(item => item.proposalId === PROPOSAL_ID) ?? null;
  const storedQuestion = pending?.groups?.find(group => group.metadata?.clarification?.targets?.length)?.metadata?.clarification ?? null;
  fs.writeFileSync(path.join(ROOT, "A3-final-clarification.json"), JSON.stringify(storedQuestion, null, 2));
  receipts.finalAnswers = storedQuestion?.answers ?? [];
  receipts.finalResolved = storedQuestion?.resolved ?? null;
  fs.writeFileSync(path.join(ROOT, "actions-receipt.json"), JSON.stringify(receipts, null, 2));
  console.log(JSON.stringify(receipts.steps.map(step => ({ step: step.step, http: step.http, status: step.status,
    jobId: step.jobId, patch: step.patch?.http, rows: step.rows?.length ?? null }))));
  console.log("finalAnswers", JSON.stringify(receipts.finalAnswers));
})().catch(error => { console.error(error.stack); process.exit(1); });
