"use strict";
// Build -> submit -> poll -> record one matrix case. Sequential by design.
const fs = require("fs");
const { execFileSync } = require("child_process");
const BASE = "http://127.0.0.1:5000/api/v1/ai/generate-syllabus";
const COOKIE = "/tmp/opencode/retest-r12/cookies.txt";
const OUT = "/tmp/opencode/retest-r12";
const args = process.argv.slice(2);
const tagIndex = args.indexOf("--tag");
if (tagIndex < 0 || !args[tagIndex + 1]) { console.error("--tag is required"); process.exit(2); }
const tag = args[tagIndex + 1];

(async () => {
  const built = execFileSync("node", ["/tmp/opencode/retest-r12/submit-case.js", ...args], { encoding: "utf8" });
  const meta = JSON.parse(built);
  const payloadFile = meta.file;
  const submitOut = `${OUT}/case-submit-${tag}.json`;
  execFileSync("curl", ["-s", "-H", `Cookie: ${fs.readFileSync(COOKIE, "utf8").trim()}`, "-H", "Content-Type: application/json", "-X", "POST", BASE,
    "--data-binary", "@" + payloadFile, "-o", submitOut], { stdio: "ignore" });
  const submitted = JSON.parse(fs.readFileSync(submitOut, "utf8"));
  if (!submitted.jobId) throw new Error("submit failed: " + JSON.stringify(submitted).slice(0, 400));
  const jobId = submitted.jobId;
  console.log(`[${tag}] jobId=${jobId} instruction=${JSON.stringify(meta.instruction)} books=${meta.books.length} exclusive=${meta.exclusive}`);
  const startedAt = Date.now();
  let job;
  for (let i = 0; i < 180; i += 1) {
    await new Promise(r => setTimeout(r, 10000));
    const pollOut = `${OUT}/polljob-${jobId}.json`;
    execFileSync("curl", ["-s", "-b", COOKIE, `${BASE}/${jobId}`, "-o", pollOut], { stdio: "ignore" });
    try { job = JSON.parse(fs.readFileSync(pollOut, "utf8")); } catch { continue; }
    if (job.status && !["pending", "running"].includes(job.status)) break;
    if (i % 6 === 0) console.log(`  ...${tag} ${job.status ?? "unknown"} ${Math.round((Date.now() - startedAt) / 1000)}s`);
  }
  if (!job || ["pending", "running"].includes(job.status)) throw new Error("timeout " + jobId);
  console.log(`[${tag}] terminal=${job.status} reason=${job.reasonCode ?? null} elapsed=${Math.round((Date.now() - startedAt) / 1000)}s`);
  const recorded = execFileSync("node", ["/tmp/opencode/retest-r12/record-case.js", jobId, tag, payloadFile], { encoding: "utf8" });
  console.log(recorded);
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
