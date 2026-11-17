"use strict";
// Poll one generation job to a terminal state and write the final JSON.
const fs = require("fs");
const { execFileSync } = require("child_process");
const BASE = "http://127.0.0.1:5000/api/v1/ai/generate-syllabus";
const COOKIE = "/tmp/opencode/retest-r12/cookies.txt";
const OUT = "/tmp/opencode/retest-r12";
const jobId = process.argv[2];
if (!jobId) { console.error("usage: node poll-job.js <jobId>"); process.exit(2); }
(async () => {
  for (let i = 0; i < 150; i++) {
    await new Promise(r => setTimeout(r, 10000));
    const out = `${OUT}/polljob-${jobId}.json`;
    execFileSync("curl", ["-s", "-H", `Cookie: ${require("fs").readFileSync(COOKIE, "utf8").trim()}`, `${BASE}/${jobId}`, "-o", out], { stdio: "ignore" });
    let j;
    try { j = JSON.parse(fs.readFileSync(out, "utf8")); } catch { continue; }
    if (j.status && !["pending", "running"].includes(j.status)) {
      console.log(JSON.stringify({ jobId, status: j.status, reasonCode: j.reasonCode ?? null,
        error: j.error ?? null, events: j.events ?? [] }, null, 1));
      return;
    }
    if (i % 6 === 0) console.log(`  ...${jobId} still ${j.status ?? "unknown"} (${(i + 1) * 10}s)`);
  }
  console.error("timeout " + jobId);
  process.exit(1);
})();
