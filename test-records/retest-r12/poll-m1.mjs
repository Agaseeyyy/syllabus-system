import fs from "node:fs";
import { createHash } from "node:crypto";
const jobId = process.argv[2];
const out = process.argv[3];
const cookies = fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt", "utf8").trim();
let body;
for (let i = 0; i < 180; i++) {
  const r = await fetch(`http://127.0.0.1:5000/api/v1/ai/generate-syllabus/${jobId}`, { headers: { Cookie: cookies } });
  body = await r.json();
  if (["done", "failed"].includes(body.status)) break;
  await new Promise(res => setTimeout(res, 2000));
}
fs.writeFileSync(out, JSON.stringify(body, null, 2));
// summarize
const j = body;
const clar = j.clarification ?? j.proposal?.clarification ?? j.result?.clarification ?? null;
const clarSha = clar ? createHash("sha256").update(JSON.stringify(clar)).digest("hex") : null;
const ops = j.authorization?.operations ?? j.metadata?.operations ?? j.proposal?.operations ?? [];
console.log(JSON.stringify({ jobId, status: j.status, terminal: j.terminalState ?? j.terminal ?? j.error?.code ?? null,
  opCount: Array.isArray(ops) ? ops.length : null, clarification: clar, clarificationSha: clarSha }, null, 2));
