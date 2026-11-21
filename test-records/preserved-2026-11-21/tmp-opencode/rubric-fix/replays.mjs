import fs from "node:fs";
import crypto from "node:crypto";

const API = "http://localhost:5000/api";
const OUT = "/tmp/opencode/rubric-fix";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let cookie = "";

async function signIn() {
  const r = await fetch(API + "/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3000" },
    body: JSON.stringify({ email: process.env.QA_EMAIL || "qa-instructor@cspc.edu.ph", password: process.env.QA_PASSWORD || "<redacted-QA_PASSWORD>" }),
  });
  if (!r.ok) throw new Error("sign-in HTTP " + r.status + " " + (await r.text()).slice(0, 200));
  cookie = r.headers.getSetCookie().map((v) => v.split(";")[0]).join("; ");
  console.log("SIGNED IN");
}

async function request(endpoint, body, method = body === undefined ? "GET" : "POST", timeoutMs = 180000) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    let r;
    try {
      r = await fetch(API + endpoint, {
        method,
        headers: { "content-type": "application/json", cookie, origin: "http://localhost:3000" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      if (method === "GET" && attempt < 3) { await sleep(1000); continue; }
      throw e;
    }
    if (r.status === 429 && attempt < 2) { console.log("  429 cooldown; wait 65s (once)"); await sleep(65000); continue; }
    if (r.status === 401) { await signIn(); continue; }
    const text = await r.text();
    let data; try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 600) }; }
    if (!r.ok) { const e = new Error("HTTP " + r.status + ": " + JSON.stringify(data).slice(0, 600)); e.status = r.status; e.body = data; throw e; }
    return { status: r.status, data };
  }
  throw new Error("retries exhausted " + endpoint);
}

const shape = (v) => {
  const s = typeof v === "string" ? v : "";
  const count = (re) => (s.match(re) || []).length;
  return { len: s.length, table: count(/<table\b/gi), thead: count(/<thead\b/gi), tbody: count(/<tbody\b/gi), th: count(/<th\b/gi), td: count(/<td\b/gi), center: count(/text-align:\s*center/gi), head: s.slice(0, 180) };
};

async function runReplay({ tag, draftId, key, instruction }) {
  console.log("\n=== REPLAY " + tag + " [" + key + "] ===");
  const draft = (await request("/v1/syllabus/" + draftId)).data;
  console.log("fresh draft updatedAt=" + draft.updatedAt);
  const genBody = {
    syllabusId: draftId,
    mode: "segment",
    includeKeys: [key],
    contextSections: Object.fromEntries(Object.entries(draft.contents).filter(([k]) => k !== key)),
    currentContents: draft.contents,
    instruction,
    withBookLookup: true,
    standardsRevision: draft.standardsRevision,
    baseUpdatedAt: draft.updatedAt,
    requestId: crypto.randomUUID(),
  };
  fs.writeFileSync(`${OUT}/${tag}-request.json`, JSON.stringify({ ...genBody, currentContents: Object.keys(genBody.currentContents).length + " keys", contextSections: Object.keys(genBody.contextSections).length + " keys", instruction }, null, 2));
  const submit = await request("/v1/ai/generate-syllabus", genBody);
  const jobId = submit.data.jobId;
  console.log("submit HTTP " + submit.status + " jobId=" + jobId);
  const started = Date.now();
  let job;
  while (true) {
    job = (await request("/v1/ai/generate-syllabus/" + jobId)).data;
    if (["done", "failed"].includes(job.status)) break;
    if (Date.now() - started > 8 * 60 * 1000) throw new Error("poll deadline");
    await sleep(2000);
  }
  fs.writeFileSync(`${OUT}/${tag}-job.json`, JSON.stringify(job, null, 2));
  console.log("terminal status=" + job.status + " reason=" + job.reasonCode);
  console.log("error=" + JSON.stringify(job.error));
  console.log("events=" + JSON.stringify((job.events || []).map((e) => ({ type: e.type, message: e.message.slice(0, 170) })), null, 1));
  const proposal = job.result?.proposal || job.proposal || null;
  console.log("proposal=" + (proposal?.proposalId ?? "none") + " groups=" + (proposal?.groups || []).length);
  const perFix = { tag, jobId, status: job.status, reasonCode: job.reasonCode, error: job.error, proposalId: proposal?.proposalId || null };
  if (key === "course_assessment_measures" && proposal) {
    const cam = proposal.groups
      .filter((g) => g.targetSection === key)
      .flatMap((g) => Object.entries(g.changes || {}).filter(([k]) => /assessment|rubric/i.test(k)).map(([, v]) => v));
    perFix.proposalCamShapes = cam.map(shape);
    console.log("PROPOSAL CAM SHAPES=" + JSON.stringify(perFix.proposalCamShapes, null, 1));
  }
  fs.writeFileSync(`${OUT}/${tag}-perfix.json`, JSON.stringify(perFix, null, 2));
  // NO APPLY — proposal stays PROPOSED.
  return perFix;
}

await signIn();
const results = [];
results.push(await runReplay({
  tag: "replay-rubric",
  draftId: "cmweqphg30001u9seyysrzc3i",
  key: "course_assessment_measures",
  instruction: "Rewrite the Course Assessment Measures with a fresh midterm scoring rubric: Criteria and Rating columns with 20/15/10/5 bands and four assessment rows.",
}));
results.push(await runReplay({
  tag: "replay-noop",
  draftId: "cmwkp1n7r000aqwsex95gwfzr",
  key: "learning_plan",
  instruction: "Draft the learning plan for Indexing and Abstracting. Search the catalogue for books on indexing and abstracting and add their citations to the References cells of the weekly rows; add to the existing references rather than replacing them.",
}));
fs.writeFileSync(`${OUT}/replays-summary.json`, JSON.stringify(results, null, 2));
console.log("\nDONE (no applies)");
