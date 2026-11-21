// Poll a backend generation job to terminal state and persist full JSON + timing.
// Usage: node poll-job.mjs <jobId> <label>
import fs from "node:fs";

const jobId = process.argv[2];
const label = process.argv[3] || "run";
const dir = "/tmp/opencode/full-consistency/phase2";
const cookie = fs.readFileSync(`${dir}/cookies.txt`, "utf8").trim();
const url = `http://localhost:5000/api/v1/ai/generate-syllabus/${encodeURIComponent(jobId)}`;
const headers = { Cookie: cookie, Accept: "application/json" };
const start = Date.now();
let last = null;
let firstPoll = null;
let terminalAt = null;
const MAX_MS = 12 * 60 * 1000;

while (Date.now() - start < MAX_MS) {
  const res = await fetch(url, { headers });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 2000) }; }
  if (!firstPoll) firstPoll = Date.now();
  body._httpStatus = res.status;
  body._elapsedMs = Date.now() - start;
  last = body;
  if (["done", "failed"].includes(body.status)) { terminalAt = Date.now(); break; }
  await new Promise(r => setTimeout(r, 2000));
}
const final = {
  label,
  jobId,
  submittedWallClock: new Date(start).toISOString(),
  terminalWallClock: terminalAt ? new Date(terminalAt).toISOString() : null,
  durationMs: terminalAt ? terminalAt - start : (Date.now() - start),
  firstPollMs: firstPoll ? firstPoll - start : null,
  body: last,
};
fs.writeFileSync(`${dir}/job-${label}.json`, JSON.stringify(final, null, 2));
console.log(JSON.stringify({
  label, jobId, status: last?.status, durationMs: final.durationMs,
  reasonCode: last?.reasonCode, error: last?.error,
  eventCount: Array.isArray(last?.events) ? last.events.length : 0,
  hasProposal: Boolean(last?.proposal || last?.result?.proposal),
  weekGapDiagnostics: last?.weekGapDiagnostics || last?.result?.weekGapDiagnostics || null,
  clarificationKind: last?.clarificationKind || null,
  clarificationAction: last?.clarificationAction || null,
}, null, 2));
