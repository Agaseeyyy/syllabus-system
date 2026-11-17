"use strict";
// Flaw B: submit the SAME payload N times sequentially and record the parsed
// citation request (captured by the temporary FLAW_TRACE_FILE instrumentation)
// plus the terminal outcome. Payload hash excludes the per-run requestId.
const fs = require("fs");
const crypto = require("crypto");
const { execFileSync } = require("child_process");
// Cookie jar is scoped to 127.0.0.1; localhost would not send it.
const BASE = "http://127.0.0.1:5000/api/v1/ai/generate-syllabus";
const COOKIE = "/tmp/opencode/retest-r12/cookies.txt";
const OUT = "/tmp/opencode/retest-r12";
const RUNS = Number(process.argv[2] || 5);

function post(payloadFile) {
  const out = `${OUT}/flawb-submit-${Date.now()}.json`;
  execFileSync("curl", ["-s", "-b", COOKIE, "-H", "Content-Type: application/json", "-X", "POST", BASE, "--data-binary", "@" + payloadFile, "-o", out], { stdio: "ignore" });
  const j = JSON.parse(fs.readFileSync(out, "utf8"));
  if (!j.jobId) throw new Error("submit failed: " + JSON.stringify(j).slice(0, 400));
  return j.jobId;
}
async function poll(jobId) {
  for (let i = 0; i < 120; i++) {
    await new Promise(r => setTimeout(r, 10000));
    const out = `${OUT}/flawb-poll-${jobId}.json`;
    execFileSync("curl", ["-s", "-b", COOKIE, `${BASE}/${jobId}`, "-o", out], { stdio: "ignore" });
    let j;
    try { j = JSON.parse(fs.readFileSync(out, "utf8")); } catch { continue; }
    if (j.status && !["pending", "running"].includes(j.status)) return j;
  }
  throw new Error("timeout " + jobId);
}
function summarize(j) {
  const events = (j.events || []).map(e => ({ at: e.at, type: e.type, message: e.message }));
  return {
    status: j.status, reasonCode: j.reasonCode ?? null,
    error: j.error ?? null,
    plan: events.find(e => e.type === "citation_plan")?.message ?? null,
    gap: events.find(e => e.type === "grounding_gap")?.message ?? null,
    selection: events.filter(e => e.type === "citation_selection").map(e => e.message),
    events,
  };
}
(async () => {
  const base = JSON.parse(fs.readFileSync(`${OUT}/payload.json`, "utf8"));
  const results = [];
  for (let run = 1; run <= RUNS; run++) {
    const body = { ...base, requestId: `flawb-${run}-${Date.now()}` };
    const f = `${OUT}/flawb-payload-${run}.json`;
    fs.writeFileSync(f, JSON.stringify(body));
    const normalized = { ...body };
    delete normalized.requestId;
    const sha = crypto.createHash("sha256").update(JSON.stringify(normalized)).digest("hex").slice(0, 16);
    const startedAt = new Date().toISOString();
    const jobId = await post(f);
    console.log(`run ${run}: jobId=${jobId} sha=${sha} started=${startedAt}`);
    const j = await poll(jobId);
    const rec = { run, jobId, sha, instruction: base.instruction, startedAt, endedAt: new Date().toISOString(), ...summarize(j) };
    results.push(rec);
    fs.appendFileSync(`${OUT}/flawb-results.jsonl`, JSON.stringify(rec) + "\n");
    console.log(`  status=${rec.status} reason=${rec.reasonCode} plan="${String(rec.plan).slice(0, 130)}"`);
    console.log(`  gap="${String(rec.gap).slice(0, 180)}"`);
  }
  fs.writeFileSync(`${OUT}/flawb-summary.json`, JSON.stringify(results, null, 1));
  console.log("DONE");
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
