"use strict";
// Submit one already-built payload and poll the job until terminal, saving the
// terminal JSON to regate-<tag>-<jobId>.json. Observation only: no apply/dismiss.
// Usage: node regate-submit.js <payloadFile> <tag>
const fs = require("fs");
const { execFileSync } = require("child_process");
const BASE = "http://127.0.0.1:5000/api/v1/ai/generate-syllabus";
const COOKIE = "/tmp/opencode/retest-r12/cookies.txt";
const OUT = "/tmp/opencode/retest-r12";
const payloadFile = process.argv[2];
const tag = process.argv[3] || "regate";
const cookie = fs.readFileSync(COOKIE, "utf8").trim();
(async () => {
  const submitOut = `${OUT}/case-submit-${tag}.json`;
  execFileSync("curl", ["-s", "-H", `Cookie: ${cookie}`, "-H", "Content-Type: application/json", "-X", "POST", BASE,
    "--data-binary", "@" + payloadFile, "-o", submitOut], { stdio: "ignore" });
  const submitted = JSON.parse(fs.readFileSync(submitOut, "utf8"));
  if (!submitted.jobId) throw new Error("submit failed: " + JSON.stringify(submitted).slice(0, 400));
  const jobId = submitted.jobId;
  console.log(`[${tag}] jobId=${jobId} status=${submitted.status}`);
  const startedAt = Date.now();
  let job;
  for (let i = 0; i < 120; i += 1) {
    await new Promise(r => setTimeout(r, 10000));
    const pollOut = `${OUT}/polljob-${jobId}.json`;
    execFileSync("curl", ["-s", "-H", `Cookie: ${cookie}`, `${BASE}/${jobId}`, "-o", pollOut], { stdio: "ignore" });
    try { job = JSON.parse(fs.readFileSync(pollOut, "utf8")); } catch { continue; }
    if (job.status && !["pending", "running"].includes(job.status)) break;
    if (i % 3 === 0) console.log(`  ...${tag} ${job.status ?? "unknown"} ${Math.round((Date.now() - startedAt) / 1000)}s`);
  }
  if (!job || ["pending", "running"].includes(job.status)) throw new Error("timeout " + jobId);
  const file = `${OUT}/regate-${tag}-${jobId}.json`;
  fs.writeFileSync(file, JSON.stringify(job, null, 1));
  console.log(JSON.stringify({ file, jobId, status: job.status, reasonCode: job.reasonCode ?? null,
    elapsedSeconds: Math.round((Date.now() - startedAt) / 1000),
    error: job.error ?? null, requiresClarification: job.requiresClarification ?? null,
    proposalId: job.proposalId ?? job.proposal?.id ?? null, proposalStatus: job.proposal?.status ?? null }, null, 1));
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
