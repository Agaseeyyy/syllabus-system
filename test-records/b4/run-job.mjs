// B4: submit a generation payload, poll to terminal. Proposal-only; NO apply.
// Usage: node run-job.mjs <TAG> <payload-file>
import fs from "node:fs";
const [TAG, PAYLOAD] = process.argv.slice(2);
const jar = fs.readFileSync("/tmp/opencode/b4/cookies.txt", "utf8").trim();
const payload = JSON.parse(fs.readFileSync(PAYLOAD, "utf8"));
const BASE = "http://localhost:5000/api/v1/ai";
const H = { "Content-Type": "application/json", Cookie: jar };
const OUT = "/tmp/opencode/b4";

const resp = await fetch(`${BASE}/generate-syllabus`, { method: "POST", headers: H, body: JSON.stringify(payload) });
const submit = await resp.json();
fs.writeFileSync(`${OUT}/${TAG}-submit.json`, JSON.stringify({ http: resp.status, ...submit }, null, 2));
console.log(TAG, "SUBMIT", resp.status, JSON.stringify(submit));
if (!submit.jobId) { console.log(TAG, "TERMINAL=submit-failed"); process.exit(0); }
const jobId = submit.jobId;
const deadline = Date.now() + 8 * 60 * 1000;
let last = null, polls = 0;
while (Date.now() < deadline) {
  await new Promise(r => setTimeout(r, 3000));
  const p = await fetch(`${BASE}/generate-syllabus/${jobId}`, { headers: H });
  last = await p.json();
  polls += 1;
  if (polls % 5 === 0) console.log(TAG, "poll", polls, last.status);
  if (last.status === "done" || last.status === "failed") break;
}
const out = { tag: TAG, jobId, polls, submit, final: last };
fs.writeFileSync(`${OUT}/${TAG}-job.json`, JSON.stringify(out, null, 2));
const f = last ?? {};
const proposal = f.result?.proposal ?? f.proposal ?? {};
console.log(TAG, "TERMINAL", f.status, "reason=", f.reasonCode ?? "", "proposalId=", proposal.proposalId ?? "", "groups=", (proposal.groups ?? []).length, "error=", String(f.error ?? "").slice(0, 300));
