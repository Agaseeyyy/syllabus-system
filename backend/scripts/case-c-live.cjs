"use strict";
// Case C: fresh draft (seeded scaffolding only) + preference prompt.
// Fills the course description (record-seeded), then instructs full generation.
const crypto = require("node:crypto");
const API = process.env.QA_API_ROOT || "http://localhost:5001";
const DRAFT_ID = process.argv[2];
const EMAIL = "qa-instructor@cspc.edu.ph";
const PASSWORD = "QAPassword123!";
let cookie = "";
async function signIn() {
  const response = await fetch(`${API}/api/auth/sign-in/email`, { method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3000" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
  cookie = response.headers.getSetCookie().map(v => v.split(";")[0]).join("; ");
}
async function request(endpoint, body, method = body === undefined ? "GET" : "POST") {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetch(API + endpoint, { method,
      headers: { "content-type": "application/json", cookie, origin: "http://localhost:3000" },
      body: body === undefined ? undefined : JSON.stringify(body) });
    const setCookies = response.headers.getSetCookie?.() ?? [];
    if (setCookies.length) cookie = setCookies.map(v => v.split(";")[0]).join("; ");
    const payload = await response.json().catch(() => ({}));
    if (response.status === 401 && attempt === 0) { await signIn(); continue; }
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${JSON.stringify(payload).slice(0, 300)}`);
    return payload;
  }
}
(async () => {
  await signIn();
  let draft = await request(`/api/v1/syllabus/${DRAFT_ID}`);
  const contents = structuredClone(draft.contents ?? {});
  contents.course_description = "<p>This course develops practical computing skills through hands-on activities, covering fundamentals, networking, and security practices.</p>";
  await request(`/api/v1/syllabus/${DRAFT_ID}`, { contents, expectedUpdatedAt: draft.updatedAt }, "PATCH");
  draft = await request(`/api/v1/syllabus/${DRAFT_ID}`);
  const gen = await request("/api/v1/ai/generate-syllabus", { syllabusId: draft.id, mode: "full", currentContents: draft.contents,
    instruction: "Generate this course with hands-on project-based weekly sessions and an emphasis on networking and security. Fill everything the template needs.",
    withBookLookup: true, standardsRevision: draft.standardsSnapshot?.revision, baseUpdatedAt: draft.updatedAt, requestId: crypto.randomUUID() });
  let job; const t0 = Date.now();
  for (;;) { job = await request(`/api/v1/ai/generate-syllabus/${gen.jobId}`);
    if (["done", "failed"].includes(job.status)) break;
    if (Date.now() - t0 > 540000) { console.log("TIMEOUT"); break; }
    await new Promise(r => setTimeout(r, 2500)); }
  const proposal = job.result?.proposal ?? null;
  console.log("RESULT", job.status, "s=" + ((Date.now() - t0) / 1000).toFixed(0),
    "clarify=" + !!(job.requiresClarification || job.result?.requiresClarification),
    "msg=" + String(job.error ?? job.result?.message ?? "").slice(0, 120));
  console.log("GROUPS", JSON.stringify((proposal?.groups ?? []).map(x => x.targetSection)).slice(0, 420));
  const plan = job.result?.suggestion?.learning_plan;
  if (Array.isArray(plan)) console.log("PLAN_ROW1", JSON.stringify(plan[0]?.content_area ?? "").slice(0, 200));
  const refs = job.result?.suggestion?.suggested_additional_references;
  if (typeof refs === "string") console.log("REFS_HAS_NETWORKING", /network|security/i.test(refs), "YEARS", JSON.stringify([...refs.matchAll(/20(\d\d)/g)].map(m => m[0]).slice(0, 6)));
})().catch(e => { console.error("ERROR", String(e.message).slice(0, 300)); process.exit(1); });
