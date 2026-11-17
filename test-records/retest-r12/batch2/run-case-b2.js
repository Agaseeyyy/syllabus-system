"use strict";
// Batch-2 case runner: build -> submit -> poll -> record.
// Uses -H "Cookie: <jar>" (NEVER -b). One transport retry per failed curl.
const fs = require("fs");
const { execFileSync } = require("child_process");
const BASE = "http://127.0.0.1:5000/api/v1/ai/generate-syllabus";
const COOKIE = fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt", "utf8").trim();
const OUT = "/tmp/opencode/retest-r12/batch2";
const RETRY_LOG = `${OUT}/transport-retries.txt`;
const args = process.argv.slice(2);
const tagIndex = args.indexOf("--tag");
if (tagIndex < 0 || !args[tagIndex + 1]) { console.error("--tag is required"); process.exit(2); }
const tag = args[tagIndex + 1];

function logRetry(msg) {
  fs.appendFileSync(RETRY_LOG, `[${new Date().toISOString()}] ${msg}\n`);
}
function curlOnce(args) {
  try {
    execFileSync("curl", ["-s", "--max-time", "60", "-H", `Cookie: ${COOKIE}`, ...args], { stdio: "ignore" });
    return true;
  } catch (e) { logRetry(`curl failed: ${e.message}`); return false; }
}
function curlWithRetry(args, label) {
  if (curlOnce(args)) return true;
  logRetry(`RETRY 1 ${label}`);
  if (curlOnce(args)) { logRetry(`RETRY 1 SUCCEEDED ${label}`); return true; }
  logRetry(`RETRY 1 FAILED ${label} — giving up`);
  return false;
}

(async () => {
  const built = execFileSync("node", ["/tmp/opencode/retest-r12/submit-case.js", ...args], { encoding: "utf8" });
  const meta = JSON.parse(built);
  const payloadFile = meta.file;
  const submitOut = `${OUT}/submit-${tag}.json`;
  if (!curlWithRetry(["-H", "Content-Type: application/json", "-X", "POST", BASE,
    "--data-binary", "@" + payloadFile, "-o", submitOut], `submit ${tag}`)) throw new Error("submit transport failed " + tag);
  const submitted = JSON.parse(fs.readFileSync(submitOut, "utf8"));
  if (!submitted.jobId) throw new Error("submit failed: " + JSON.stringify(submitted).slice(0, 400));
  const jobId = submitted.jobId;
  console.log(`[${tag}] jobId=${jobId} requestId=${meta.requestId} instruction=${JSON.stringify(meta.instruction)} books=${meta.books.length} exclusive=${meta.exclusive}`);
  const startedAt = Date.now();
  let job, transportRetries = 0;
  for (let i = 0; i < 180; i += 1) {
    await new Promise(r => setTimeout(r, 10000));
    const pollOut = `${OUT}/poll-${jobId}.json`;
    if (!curlWithRetry([`${BASE}/${jobId}`, "-o", pollOut], `poll ${jobId}`)) { transportRetries += 1; continue; }
    try { job = JSON.parse(fs.readFileSync(pollOut, "utf8")); } catch { continue; }
    if (job.status && !["pending", "running"].includes(job.status)) break;
    if (i % 6 === 0) console.log(`  ...${tag} ${job.status ?? "unknown"} ${Math.round((Date.now() - startedAt) / 1000)}s`);
  }
  if (!job || ["pending", "running"].includes(job.status)) throw new Error("timeout " + jobId);
  console.log(`[${tag}] terminal=${job.status} reason=${job.reasonCode ?? null} elapsed=${Math.round((Date.now() - startedAt) / 1000)}s transportRetries=${transportRetries}`);
  // Use record-case.js but redirect its output into batch2 by re-reading its output file.
  const recorded = execFileSync("node", ["/tmp/opencode/retest-r12/record-case.js", jobId, tag, payloadFile], { encoding: "utf8" });
  const recFile = `/tmp/opencode/retest-r12/case-${tag}.json`;
  if (fs.existsSync(recFile)) fs.copyFileSync(recFile, `${OUT}/case-${tag}.json`);
  console.log(recorded);
  fs.writeFileSync(`${OUT}/run-meta-${tag}.json`, JSON.stringify({ tag, jobId, requestId: meta.requestId, payloadFile, status: job.status, reasonCode: job.reasonCode ?? null, transportRetries }, null, 1));
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
