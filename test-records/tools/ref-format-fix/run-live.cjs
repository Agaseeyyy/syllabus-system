"use strict";
// Submit one generate-syllabus job and poll to terminal. curl uses -H Cookie only.
const fs = require("fs");
const { execFileSync } = require("child_process");
const BASE = "http://127.0.0.1:5000/api/v1/ai/generate-syllabus";
const OUT = "/tmp/opencode/ref-format-fix";
const cookie = fs.readFileSync(`${OUT}/cookies.txt`, "utf8").trim();
const tag = process.argv[2];
const payload = `${OUT}/payload-${tag}.json`;

function curl(args) {
  return execFileSync("curl", ["-s", "-H", `Cookie: ${cookie}`, ...args], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
}

(async () => {
  const submitOut = `${OUT}/submit-${tag}.json`;
  fs.writeFileSync(submitOut, curl(["-H", "Content-Type: application/json", "-X", "POST", BASE, "--data-binary", `@${payload}`]));
  const submitted = JSON.parse(fs.readFileSync(submitOut, "utf8"));
  if (!submitted.jobId) throw new Error(`submit failed: ${JSON.stringify(submitted).slice(0, 500)}`);
  console.log(JSON.stringify({ tag, jobId: submitted.jobId, submittedAt: new Date().toISOString() }));
  const started = Date.now();
  let job;
  for (let i = 0; i < 90; i += 1) {
    await new Promise(r => setTimeout(r, 10000));
    const text = curl([`${BASE}/${submitted.jobId}`]);
    try { job = JSON.parse(text); } catch { continue; }
    fs.writeFileSync(`${OUT}/poll-${tag}.json`, text);
    if (job.status && !["pending", "running"].includes(job.status)) break;
    if (i % 6 === 0) console.log(`  ...${tag} ${job.status ?? "unknown"} ${Math.round((Date.now() - started) / 1000)}s`);
  }
  console.log(JSON.stringify({ tag, jobId: submitted.jobId, terminal: job?.status, reasonCode: job?.reasonCode ?? null,
    elapsedMs: Date.now() - started, done: Boolean(job && !["pending", "running"].includes(job.status)) }));
  if (!job || ["pending", "running"].includes(job.status)) process.exit(2);
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
