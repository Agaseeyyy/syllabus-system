// Labeled rephrased retry of ONE failed step, same authorized draft + step position.
// Usage: node retry.mjs <track> <stepIndex1based> "<rephrased instruction>"
// Artifacts go to /tmp/opencode/seqbuild/retries/ (separate from canonical matrix).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const API = "http://localhost:5000/api";
const DIR = "/tmp/opencode/seqbuild/retries";
fs.mkdirSync(DIR, { recursive: true });
const SECTIONS = ["learning_plan", "course_outcomes", "course_assessment_measures", "suggested_additional_references", "course_outline"];
const DRAFTS = { A: "cmweqphg30001u9seyysrzc3i", B: "cmwkp160n0008qwse55hqkmna", C: "cmwkp1n7r000aqwsex95gwfzr", D: "cmwh9364l0000emsevbuas6vs" };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cap = (v, n = 1200) => { const s = typeof v === "string" ? v : JSON.stringify(v); return s.length > n ? s.slice(0, n) + "…" : s; };
const hash = (v) => crypto.createHash("sha256").update(typeof v === "string" ? v : JSON.stringify(v ?? null)).digest("hex");
const fp = (c) => Object.fromEntries(SECTIONS.map((k) => { const s = typeof c?.[k] === "string" ? c[k] : JSON.stringify(c?.[k] ?? null); return [k, { hash: hash(c?.[k]), len: s.length, excerpt: cap(s.replace(/\s+/g, " "), 90) }]; }));

let cookie = "";
async function signIn() {
  const r = await fetch(API + "/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: JSON.stringify({ email: process.env.QA_EMAIL || "qa-instructor@cspc.edu.ph", password: process.env.QA_PASSWORD || "QAPassword123!" }) });
  if (!r.ok) throw new Error("sign-in HTTP " + r.status + " " + (await r.text()).slice(0, 300));
  cookie = r.headers.getSetCookie().map((v) => v.split(";")[0]).join("; ");
}
async function request(endpoint, body, method = body === undefined ? "GET" : "POST", timeoutMs = 180000) {
  let did429 = false;
  for (let a = 0; a < 5; a++) {
    let r; try { r = await fetch(API + endpoint, { method, headers: { "content-type": "application/json", cookie, origin: "http://localhost:3000" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(timeoutMs) }); }
    catch (e) { if (method === "GET" && a < 3) { await sleep(1000); continue; } throw e; }
    if (r.status === 429 && !did429) { did429 = true; console.log("  [429] wait 120s retry once"); await sleep(120000); continue; }
    if (r.status === 401) { await signIn(); continue; }
    const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = { raw: t.slice(0, 800) }; }
    if (!r.ok) { const e = new Error("HTTP " + r.status + ": " + JSON.stringify(d).slice(0, 800)); e.status = r.status; e.body = d; throw e; }
    return { status: r.status, data: d };
  }
  throw new Error("retries exhausted " + endpoint);
}
const proposalOf = (j) => (j && ((j.result && j.result.proposal) || j.proposal)) || null;

const [track, stepArg, ...ins] = process.argv.slice(2);
const n = Number(stepArg);
const instruction = ins.join(" ");
if (!DRAFTS[track] || !n || !instruction) { console.error("usage: node retry.mjs <A|B|C|D> <step> \"instruction\""); process.exit(2); }
const id = DRAFTS[track];
const canonDir = path.join("/tmp/opencode/seqbuild", "track-" + track);
const stepFile = fs.readdirSync(canonDir).find((x) => x.startsWith(`step${n}-`) && x.endsWith("-generate-request.json"));
const stepKey = stepFile ? JSON.parse(fs.readFileSync(path.join(canonDir, stepFile))).includeKeys[0] : null;
let canon = {};
try { canon = JSON.parse(fs.readFileSync(path.join(canonDir, `step${n}-${stepKey}-row.json`))); } catch { /* best-effort */ }
if (!stepKey) { console.error("cannot resolve step " + n + " key for track " + track); process.exit(2); }
const slug = `retry-${track}-step${n}-${stepKey}`;
const save = (name, v) => fs.writeFileSync(path.join(DIR, name), JSON.stringify(v, null, 2));

await signIn();
let draft = (await request("/v1/syllabus/" + id)).data;
const before = fp(draft.contents);
const row = { mode: "RETRY (rephrased, labeled)", track, step: n, key: stepKey, originalInstruction: canon.instruction || null, retryInstruction: instruction, preUpdatedAt: draft.updatedAt, preHashes: Object.fromEntries(SECTIONS.map((k) => [k, before[k].hash])) };
console.log(`\n=== RETRY ${track} step ${n} [${stepKey}] ===`);
console.log(`instruction: "${instruction}"`);

const requestId = crypto.randomUUID();
const body = { syllabusId: id, mode: "segment", includeKeys: [stepKey], contextSections: Object.fromEntries(Object.entries(draft.contents).filter(([k]) => k !== stepKey)), currentContents: draft.contents, instruction, withBookLookup: true, standardsRevision: draft.standardsRevision, baseUpdatedAt: draft.updatedAt, requestId };
save(slug + "-request.json", body);
let submit;
try { submit = await request("/v1/ai/generate-syllabus", body); }
catch (e) { row.terminal = "request-error"; row.error = cap(e.message); save(slug + "-row.json", row); console.log("GENERATE FAILED", cap(e.message)); process.exit(0); }
row.jobId = submit.data.jobId; row.submitHttp = submit.status;
console.log("submit", submit.status, "jobId", row.jobId);

let job = null; const started = Date.now();
while (true) {
  try { job = (await request("/v1/ai/generate-syllabus/" + row.jobId)).data; }
  catch (e) { row.terminal = "polling-error"; row.error = cap(e.message); break; }
  if (["done", "failed"].includes(job.status)) break;
  if (Date.now() - started > 8 * 60 * 1000) { row.terminal = "polling-deadline"; break; }
  await sleep(2000);
}
save(slug + "-job.json", job || {});
if (!job) { save(slug + "-row.json", row); console.log("no job"); process.exit(0); }
row.events = (job.events || []).map((e) => ({ type: e.type, at: e.at, message: cap(e.message, 240) }));
row.m2Event = row.events.find((e) => e.type === "model") || null;
row.jobStatus = job.status; row.reasonCode = job.reasonCode || null; row.error = job.error ? cap(job.error) : null;
row.clarificationPrompt = job.clarificationPrompt || job.result?.clarificationPrompt || null;
const proposal = proposalOf(job);
row.proposalId = proposal?.proposalId || null;
row.groups = (proposal?.groups || []).map((g) => ({ id: g.id, targetSection: g.targetSection, operation: g.operation }));
row.terminal = row.clarificationPrompt ? "clarification" : job.status === "done" && row.groups.length ? "proposal" : job.status === "done" ? "no-proposal" : "refusal";
console.log("terminal", row.terminal, "reason", row.reasonCode, "groups", row.groups.length, "M2", Boolean(row.m2Event));
if (row.error) console.log("error:", row.error);
if (row.clarificationPrompt) console.log("clarify:", cap(row.clarificationPrompt, 300));

if (row.terminal === "proposal") {
  const tg = (proposal.groups || []).filter((g) => g.targetSection === stepKey);
  row.otherSectionGroups = (proposal.groups || []).filter((g) => g.targetSection !== stepKey).map((g) => ({ id: g.id, targetSection: g.targetSection }));
  const applyBody = { groupIds: tg.map((g) => g.id), rejectedGroupIds: [] };
  save(slug + "-apply-request.json", { url: `/v1/syllabus/${id}/ai-updates/${row.proposalId}/apply`, ...applyBody });
  try {
    const ap = await request(`/v1/syllabus/${id}/ai-updates/${row.proposalId}/apply`, applyBody);
    row.apply = { ok: true, httpStatus: ap.status, updatedAt: ap.data.updatedAt, message: ap.data.message, receipt: ap.data.receipt };
    save(slug + "-apply-response.json", ap.data);
    console.log("APPLY", ap.status, "updatedAt", ap.data.updatedAt, "receipt", Boolean(ap.data.receipt));
    draft = (await request("/v1/syllabus/" + id)).data;
    save(slug + "-post-draft.json", draft);
    const after = fp(draft.contents);
    row.postUpdatedAt = draft.updatedAt;
    row.updatedAtBumped = draft.updatedAt !== row.preUpdatedAt;
    row.hashes = Object.fromEntries(SECTIONS.map((k) => [k, after[k].hash]));
    row.changes = SECTIONS.filter((k) => after[k].hash !== before[k].hash);
    row.crossContamination = row.changes.filter((k) => k !== stepKey);
    console.log("changed:", row.changes.join(", ") || "(none)", row.crossContamination.length ? " <<< CROSS-CONTAMINATION" : "");
  } catch (e) { row.apply = { ok: false, httpStatus: e.status || null, error: cap(e.message), body: cap(e.body, 500) }; console.log("APPLY FAILED", e.status, cap(e.message)); }
}
try { row.pendingAfter = ((await request(`/v1/syllabus/${id}/ai-updates/pending`)).data.proposals || []).map((p) => ({ proposalId: p.proposalId, status: p.status })); } catch (e) { row.pendingErr = cap(e.message); }
save(slug + "-row.json", row);
console.log("VERDICT:", row.apply?.ok && !row.crossContamination?.length ? "PASS" : "NOT CLEAN");
