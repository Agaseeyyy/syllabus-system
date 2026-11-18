// Sequential section-by-section (paisa-isa) syllabus build driver.
// Usage: node driver.mjs <A|B|C|D>
// Runs one track: each step = segment generate -> poll -> pending check -> apply -> hash matrix.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const API = "http://localhost:5000/api";
const DIR = "/tmp/opencode/seqbuild";
const SECTIONS = [
  "learning_plan",
  "course_outcomes",
  "course_assessment_measures",
  "suggested_additional_references",
  "course_outline",
];

const TRACKS = {
  A: {
    draft: "cmweqphg30001u9seyysrzc3i",
    label: "IT101 fresh-build proxy - learning_plan first",
    steps: [
      { key: "learning_plan", instruction: "Draft the Learning Plan for an introduction to computing course with weekly topics and outcomes." },
      { key: "course_outcomes", instruction: "Generate the Course Outcomes aligned with the learning plan." },
      { key: "course_assessment_measures", instruction: "Generate the Course Assessment Measures with a scoring rubric aligned to the course outcomes." },
      { key: "suggested_additional_references", instruction: "Suggest books for this course as additional references." },
    ],
  },
  B: {
    draft: "cmwkp160n0008qwse55hqkmna",
    label: "BSCS - Course Outcomes first",
    steps: [
      { key: "course_outcomes", instruction: "Generate measurable course outcomes for this introduction to computing course." },
      { key: "learning_plan", instruction: "Build the 15-week learning plan aligned to those course outcomes." },
      { key: "suggested_additional_references", instruction: "Suggest supporting books." },
      { key: "course_assessment_measures", instruction: "Create the assessment rubric consistent with the plan." },
    ],
  },
  C: {
    draft: "cmwkp1n7r000aqwsex95gwfzr",
    label: "BLIS - references first (reverse)",
    steps: [
      { key: "suggested_additional_references", instruction: "Suggest library-science books as additional references." },
      { key: "learning_plan", instruction: "Draft the learning plan referencing those books." },
      { key: "course_assessment_measures", instruction: "Create a rubric for indexing and abstracting skills." },
    ],
  },
  D: {
    draft: "cmwh9364l0000emsevbuas6vs",
    label: "ITA315 - regenerate-back (LP -> CO -> LP)",
    steps: [
      { key: "learning_plan", instruction: "Rewrite the Week 5 learning plan entry with clearer outcomes." },
      { key: "course_outcomes", instruction: "Sharpen the course outcomes wording." },
      { key: "learning_plan", instruction: "Re-polish the Week 5 entry." },
    ],
  },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cap = (v, n = 1200) => { const s = typeof v === "string" ? v : JSON.stringify(v); return s.length > n ? s.slice(0, n) + "…" : s; };
const hash = (v) => crypto.createHash("sha256").update(typeof v === "string" ? v : JSON.stringify(v ?? null)).digest("hex");
const sectionFingerprint = (contents) => Object.fromEntries(SECTIONS.map((k) => {
  const v = contents?.[k];
  const s = typeof v === "string" ? v : JSON.stringify(v ?? null);
  return [k, { hash: hash(v), len: s.length, excerpt: cap(s.replace(/\s+/g, " "), 90) }];
}));

let cookie = "";
async function signIn() {
  const r = await fetch(API + "/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3000" },
    body: JSON.stringify({ email: process.env.QA_EMAIL || "qa-instructor@cspc.edu.ph", password: process.env.QA_PASSWORD || "QAPassword123!" }),
  });
  if (!r.ok) throw new Error("sign-in HTTP " + r.status + " " + (await r.text()).slice(0, 300));
  cookie = r.headers.getSetCookie().map((v) => v.split(";")[0]).join("; ");
}

// request with 401 re-signin, 429 -> wait 120s retry once
async function request(endpoint, body, method = body === undefined ? "GET" : "POST", timeoutMs = 180000) {
  let did429 = false;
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
    if (r.status === 429 && !did429) {
      did429 = true;
      const msg = await r.text().catch(() => "");
      console.log("  [429] rate-limited; waiting 120s then retry once :: " + msg.slice(0, 160));
      await sleep(120000);
      continue;
    }
    if (r.status === 401) { await signIn(); continue; }
    const text = await r.text();
    let data; try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 1000) }; }
    if (!r.ok) { const e = new Error("HTTP " + r.status + ": " + JSON.stringify(data).slice(0, 1000)); e.status = r.status; e.body = data; throw e; }
    return { status: r.status, data };
  }
  throw new Error("request retries exhausted " + endpoint);
}

const getDraft = async (id) => (await request("/v1/syllabus/" + id)).data;
const pending = async (id) => (await request("/v1/syllabus/" + id + "/ai-updates/pending")).data;
const proposalOf = (job) => (job && ((job.result && job.result.proposal) || job.proposal)) || null;

const track = process.argv[2];
if (!TRACKS[track]) { console.error("usage: node driver.mjs <A|B|C|D>"); process.exit(2); }
const T = TRACKS[track];
const runDir = path.join(DIR, "track-" + track);
fs.mkdirSync(runDir, { recursive: true });
const log = (...a) => console.log(...a);
const save = (name, value) => fs.writeFileSync(path.join(runDir, name), JSON.stringify(value, null, 2));

const matrix = [];
const trackReport = { track, label: T.label, draft: T.draft, startedAt: new Date().toISOString(), rows: [], verdict: null };

await signIn();
let draft = await getDraft(T.draft);
log(`\n=== TRACK ${track}: ${T.label} ===`);
log(`draft ${T.draft} status=${draft.status} updatedAt=${draft.updatedAt}`);
save("00-baseline-draft.json", draft);
let prevFp = sectionFingerprint(draft.contents);
const baselineFp = prevFp;

for (let i = 0; i < T.steps.length; i++) {
  const step = T.steps[i];
  const n = i + 1;
  const slug = `step${n}-${step.key}`;
  log(`\n--- step ${n}: [${step.key}] "${step.instruction}" ---`);
  const row = { step: n, track: track, key: step.key, instruction: step.instruction, preUpdatedAt: draft.updatedAt, hashes: {}, changes: [], terminal: null, defects: [] };

  // 1. GENERATE (segment, all other sections as context)
  const requestId = crypto.randomUUID();
  const genBody = {
    syllabusId: T.draft,
    mode: "segment",
    includeKeys: [step.key],
    contextSections: Object.fromEntries(Object.entries(draft.contents).filter(([k]) => k !== step.key)),
    currentContents: draft.contents,
    instruction: step.instruction,
    withBookLookup: true,
    standardsRevision: draft.standardsRevision,
    baseUpdatedAt: draft.updatedAt,
    requestId,
  };
  row.generateRequest = { ...genBody, currentContents: Object.keys(genBody.currentContents).length + " keys", contextSections: Object.keys(genBody.contextSections).length + " keys" };
  save(slug + "-generate-request.json", genBody);
  let submit;
  try {
    submit = await request("/v1/ai/generate-syllabus", genBody);
  } catch (e) {
    row.terminal = "request-error"; row.httpStatus = e.status || null; row.error = cap(e.message);
    log("  GENERATE FAILED", e.status, cap(e.message)); save(slug + "-error.json", row); matrix.push(row); break;
  }
  row.submitHttp = submit.status;
  row.jobId = submit.data.jobId;
  save(slug + "-submit-response.json", submit.data);
  log(`  submit HTTP ${submit.status} jobId=${row.jobId}`);
  if (!row.jobId) { row.terminal = "request-error"; row.error = "no jobId"; matrix.push(row); break; }

  // 2. POLL to terminal
  const started = Date.now();
  let job = null;
  while (true) {
    try { job = (await request("/v1/ai/generate-syllabus/" + row.jobId)).data; }
    catch (e) { row.terminal = "polling-error"; row.error = cap(e.message); row.httpStatus = e.status || null; log("  POLL FAILED", cap(e.message)); break; }
    if (["done", "failed"].includes(job.status)) break;
    if (Date.now() - started > 8 * 60 * 1000) { row.terminal = "polling-deadline"; log("  POLL DEADLINE"); break; }
    await sleep(2000);
  }
  if (!job) { matrix.push(row); break; }
  save(slug + "-job.json", job);
  row.jobStatus = job.status;
  row.events = (job.events || []).map((e) => ({ type: e.type, at: e.at, message: cap(e.message, 220) }));
  row.m2Event = row.events.find((e) => e.type === "model") || null;
  row.reasonCode = job.reasonCode || null;
  row.error = job.error ? cap(job.error) : null;
  const proposal = proposalOf(job);
  row.proposalId = proposal?.proposalId || null;
  row.groups = (proposal?.groups || []).map((g) => ({ id: g.id, targetSection: g.targetSection, operation: g.operation, contractVersion: g.contractVersion }));
  row.requiresClarification = Boolean(job.requiresClarification || job.result?.requiresClarification || proposal?.requiresClarification);
  row.clarificationPrompt = job.clarificationPrompt || job.result?.clarificationPrompt || null;
  row.terminal = row.requiresClarification ? "clarification" : job.status === "done" && row.groups.length ? "proposal" : job.status === "done" ? "no-proposal" : "refusal";
  log(`  terminal=${row.terminal} status=${job.status} reason=${row.reasonCode} groups=${row.groups.length} M2=${Boolean(row.m2Event)}`);
  if (row.m2Event) log(`    M2: ${row.m2Event.message}`);

  // 3. PENDING STATE (J2): after generation, only latest PROPOSED should be pending
  try {
    const pend = await pending(T.draft);
    const props = pend.proposals || [];
    row.pendingAfterGenerate = props.map((p) => ({ proposalId: p.proposalId, status: p.status, baseUpdatedAt: p.baseUpdatedAt, targetSections: (p.groups || []).map((g) => g.targetSection) }));
    row.pendingCountAfterGenerate = props.length;
    save(slug + "-pending.json", pend);
    log(`  pending proposals after generate: ${props.length} ${props.map((p) => p.proposalId).join(",")}`);
  } catch (e) { row.pendingError = cap(e.message); }

  // Draft hash at PROPOSED stage (should be unchanged until apply)
  row.fingerprintProposed = sectionFingerprint(draft.contents);
  row.proposedChangedVsPre = SECTIONS.filter((k) => row.fingerprintProposed[k].hash !== prevFp[k].hash);

  // 4. APPLY (accept flow = POST apply with groupIds targeting this section only)
  if (row.terminal === "proposal") {
    const targetGroups = (proposal.groups || []).filter((g) => g.targetSection === step.key);
    row.otherSectionGroups = (proposal.groups || []).filter((g) => g.targetSection !== step.key).map((g) => ({ id: g.id, targetSection: g.targetSection, operation: g.operation }));
    const applyBody = { groupIds: targetGroups.map((g) => g.id), rejectedGroupIds: [], fieldDecisions: undefined, operationDecisions: undefined };
    save(slug + "-apply-request.json", { url: `/v1/syllabus/${T.draft}/ai-updates/${row.proposalId}/apply`, ...applyBody });
    let applied;
    try {
      applied = await request(`/v1/syllabus/${T.draft}/ai-updates/${row.proposalId}/apply`, applyBody);
    } catch (e) {
      row.apply = { ok: false, httpStatus: e.status || null, error: cap(e.message), body: cap(e.body, 600) };
      row.defects.push(`APPLY FAILED: ${e.status} ${cap(e.message)}`);
      log("  APPLY FAILED", e.status, cap(e.message)); matrix.push(row); break;
    }
    row.apply = {
      ok: true,
      httpStatus: applied.status,
      updatedAt: applied.data.updatedAt,
      message: applied.data.message,
      receipt: applied.data.receipt,
      diffSummary: applied.data.diffSummary ? cap(applied.data.diffSummary, 600) : null,
      returnedSectionHashes: Object.fromEntries(SECTIONS.filter((k) => applied.data.contents?.[k] !== undefined).map((k) => [k, hash(applied.data.contents[k])])),
    };
    save(slug + "-apply-response.json", applied.data);
    log(`  APPLY HTTP ${applied.status} updatedAt=${applied.data.updatedAt} msg=${cap(applied.data.message, 120)} receipt=${Boolean(applied.data.receipt)}`);
    if (!applied.data.receipt) row.defects.push("apply response missing receipt");

    // 5. RELOAD authoritative draft + hash matrix
    draft = await getDraft(T.draft);
    save(slug + "-post-apply-draft.json", draft);
    row.postUpdatedAt = draft.updatedAt;
    row.updatedAtBumped = draft.updatedAt !== row.preUpdatedAt;
    if (!row.updatedAtBumped) row.defects.push("updatedAt did not bump after apply");
    const fp = sectionFingerprint(draft.contents);
    row.fingerprintApplied = fp;
    row.hashes = Object.fromEntries(SECTIONS.map((k) => [k, fp[k].hash]));
    row.changes = SECTIONS.filter((k) => fp[k].hash !== prevFp[k].hash);
    row.expectedChange = [step.key];
    const cross = row.changes.filter((k) => k !== step.key);
    if (cross.length) row.defects.push("CROSS-CONTAMINATION: " + cross.join(", ") + " changed on " + step.key + " step");
    const missing = row.expectedChange.filter((k) => !row.changes.includes(k));
    if (missing.length) row.defects.push("TARGET NOT CHANGED: " + missing.join(", "));
    log(`  hashes changed: ${row.changes.join(", ") || "(none)"} ${cross.length ? "  <<< CROSS-CONTAMINATION" : ""}`);
    if (applied.data.updatedAt !== draft.updatedAt) log(`  note: apply updatedAt ${applied.data.updatedAt} vs reloaded ${draft.updatedAt}`);
    prevFp = fp;
  } else {
    // no proposal: record applied-stage hashes from the (unchanged) draft
    const fp = sectionFingerprint(draft.contents);
    row.fingerprintApplied = fp;
    row.hashes = Object.fromEntries(SECTIONS.map((k) => [k, fp[k].hash]));
    row.changes = SECTIONS.filter((k) => fp[k].hash !== prevFp[k].hash);
    if (row.changes.length) row.defects.push("draft changed with no apply: " + row.changes.join(", "));
    if (row.terminal !== "no-changes") row.defects.push("step did not reach APPLY-able proposal (terminal=" + row.terminal + ")");
  }

  // pending after apply (should be 0 PROPOSED)
  try {
    const pend = await pending(T.draft);
    row.pendingCountAfterApply = (pend.proposals || []).length;
    row.pendingAfterApply = (pend.proposals || []).map((p) => ({ proposalId: p.proposalId, status: p.status }));
  } catch (e) { row.pendingAfterApplyError = cap(e.message); }

  matrix.push(row);
  trackReport.rows.push(row);
  save(slug + "-row.json", row);
}

// Final pending state + baseline-vs-final comparison
try { trackReport.finalPending = (await pending(T.draft)).proposals?.map((p) => ({ proposalId: p.proposalId, status: p.status })) || []; } catch (e) { trackReport.finalPendingError = cap(e.message); }
const finalDraft = await getDraft(T.draft);
trackReport.finalUpdatedAt = finalDraft.updatedAt;
trackReport.finalFingerprint = sectionFingerprint(finalDraft.contents);
trackReport.baselineFingerprint = baselineFp;
trackReport.finalChangedSections = SECTIONS.filter((k) => trackReport.finalFingerprint[k].hash !== baselineFp[k].hash);
trackReport.defects = matrix.flatMap((r) => (r.defects || []).map((d) => `step ${r.step} [${r.key}]: ${d}`));
trackReport.completedAt = new Date().toISOString();
trackReport.verdict = trackReport.defects.length ? "DEFECTS" : "PASS";

save("matrix.json", matrix);
save("track-report.json", trackReport);
log("\n=== MATRIX (track " + track + ") ===");
log("step | section | changed | terminal | applyHTTP");
for (const r of matrix) {
  for (const k of SECTIONS) log(`${r.step} | ${k} | ${r.changes?.includes(k) ? "CHANGED" : "same"} | ${r.terminal} | ${r.apply?.httpStatus ?? "-"}`);
}
log("\nVERDICT:", trackReport.verdict, "| defects:", trackReport.defects.length);
for (const d of trackReport.defects) log("  ! " + d);
log("final changed sections vs baseline:", trackReport.finalChangedSections.join(", ") || "(none)");
