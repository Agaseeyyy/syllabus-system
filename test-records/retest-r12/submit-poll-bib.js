"use strict";
// Submit one already-built payload and poll the job until terminal.
// Usage: node submit-poll-bib.js <payloadFile> <tag>
const fs = require("fs");
const { execFileSync } = require("child_process");
const BASE = "http://127.0.0.1:5000/api/v1/ai/generate-syllabus";
const COOKIE = "/tmp/opencode/retest-r12/cookies.txt";
const OUT = "/tmp/opencode/retest-r12";
const payloadFile = process.argv[2];
const tag = process.argv[3] || "case";
const cookie = fs.readFileSync(COOKIE, "utf8").trim();
(async () => {
  const submitOut = `${OUT}/case-submit-${tag}.json`;
  execFileSync("curl", ["-s", "-H", `Cookie: ${cookie}`, "-H", "Content-Type: application/json", "-X", "POST", BASE,
    "--data-binary", "@" + payloadFile, "-o", submitOut], { stdio: "ignore" });
  const submitted = JSON.parse(fs.readFileSync(submitOut, "utf8"));
  if (!submitted.jobId) throw new Error("submit failed: " + JSON.stringify(submitted).slice(0, 400));
  const jobId = submitted.jobId;
  console.log(`[${tag}] jobId=${jobId}`);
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
  const summary = {
    jobId, status: job.status, reasonCode: job.reasonCode ?? null,
    elapsedSeconds: Math.round((Date.now() - startedAt) / 1000),
    error: job.error ?? null, message: job.message ?? null,
    requiresClarification: job.requiresClarification ?? null,
    clarificationPrompt: job.clarificationPrompt ?? null,
    proposalId: job.proposalId ?? job.proposal?.id ?? null,
    proposalStatus: job.proposal?.status ?? null,
    events: (job.events ?? []).map(e => ({ type: e.type ?? e.event, message: e.message })),
    topLevelKeys: Object.keys(job),
    proposalKeys: job.proposal ? Object.keys(job.proposal) : null,
  };
  fs.writeFileSync(`${OUT}/bibmode-summary.json`, JSON.stringify(summary, null, 1));
  console.log(JSON.stringify({ jobId, status: summary.status, reasonCode: summary.reasonCode, elapsed: summary.elapsedSeconds,
    proposalId: summary.proposalId, proposalStatus: summary.proposalStatus, error: summary.error,
    requiresClarification: summary.requiresClarification }, null, 1));
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
