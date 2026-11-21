// One-shot job capture (job may already be terminal).
// Usage: node fetch-job.mjs <jobId> <label>
import fs from "node:fs";
const jobId = process.argv[2], label = process.argv[3];
const dir = "/tmp/opencode/full-consistency/phase1";
const cookie = fs.readFileSync(`${dir}/cookies.txt`, "utf8").trim();
const now = Date.now();
const res = await fetch(`http://localhost:5000/api/v1/ai/generate-syllabus/${jobId}`, { headers: { Cookie: cookie, Accept: "application/json" } });
const body = await res.json();
const ev = body.events || [];
const parse = t => t ? Date.parse(t) : null;
const first = ev.length ? parse(ev[0].at) : null;
const last = ev.length ? parse(ev[ev.length - 1].at) : null;
const out = {
  label, jobId,
  submittedWallClock: first ? new Date(first).toISOString() : null,
  terminalWallClock: last ? new Date(last).toISOString() : null,
  durationMs: first && last ? last - first : null,
  capturedAt: new Date(now).toISOString(),
  body,
};
fs.writeFileSync(`${dir}/job-${label}.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify({ label, jobId, status: body.status, durationMs: out.durationMs, reasonCode: body.reasonCode, error: body.error, eventCount: ev.length, hasProposal: !!(body.proposal || body.result?.proposal), weekGapDiagnostics: body.weekGapDiagnostics || null, clarificationKind: body.clarificationKind || null, clarificationAction: body.clarificationAction || null }, null, 2));
