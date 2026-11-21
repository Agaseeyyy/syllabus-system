// Live generation case runner for §72 verification (TEST fixture only).
// Usage: node run-case.mjs LABEL MODE "key1,key2" "instruction"
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const pg = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/pg");

const FIXTURE = process.env.FIXTURE || "weekgap_test_it101_20261121";
const DIR = "/tmp/opencode/scope-ui-fix";
const RECORDS = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/test-records/scope-ui-fix";
const [label, mode, keysArg, instruction] = process.argv.slice(2);
const includeKeys = keysArg ? keysArg.split(",").filter(Boolean) : undefined;
const cookie = fs.readFileSync(`${DIR}/cookies.txt`, "utf8").trim();
const headers = { Cookie: cookie, "Content-Type": "application/json", Accept: "application/json" };

const client = new pg.Client({ host: "127.0.0.1", port: 5432, user: "postgres", password: "postgres", database: "syllabus_catalog_prod_clone_20261103" });
await client.connect();
const { rows } = await client.query("select contents, \"updatedAt\" from syllabus where id=$1", [FIXTURE]);
await client.end();
if (!rows[0]) throw new Error(`fixture not found: ${FIXTURE}`);
const { contents, updatedAt } = rows[0];

const payload = {
  syllabusId: FIXTURE,
  mode,
  includeKeys: mode === "full" ? undefined : includeKeys,
  targetSection: undefined,
  currentContents: contents,
  instruction,
  withBookLookup: false,
  selectedBookIds: [],
  exclusiveBooks: false,
  requestId: `scope-ui-fix-${label}-${Date.now()}`,
};
const started = Date.now();
const submit = await fetch("http://localhost:5000/api/v1/ai/generate-syllabus", { method: "POST", headers, body: JSON.stringify(payload) });
const submitText = await submit.text();
if (!submit.ok) {
  console.log(JSON.stringify({ label, submitStatus: submit.status, submitBody: submitText.slice(0, 1000) }, null, 2));
  process.exit(2);
}
const { jobId } = JSON.parse(submitText);
console.log(JSON.stringify({ label, jobId, mode, includeKeys, instruction }));

let body = null;
let polls = 0;
while (Date.now() - started < 180000) {
  await new Promise(r => setTimeout(r, 2000));
  polls++;
  const res = await fetch(`http://localhost:5000/api/v1/ai/generate-syllabus/${jobId}`, { headers: { Cookie: cookie, Accept: "application/json" } });
  body = await res.json();
  if (["done", "failed"].includes(body.status)) break;
}
const out = {
  label, jobId, fixture: FIXTURE, mode, includeKeys, instruction,
  submittedAt: new Date(started).toISOString(),
  terminalAt: new Date().toISOString(),
  durationMs: Date.now() - started,
  polls,
  status: body?.status,
  error: body?.error ?? null,
  reasonCode: body?.reasonCode ?? null,
  requiresClarification: body?.requiresClarification ?? null,
  clarificationPrompt: body?.clarificationPrompt ?? null,
  clarificationKind: body?.clarificationKind ?? null,
  clarificationAction: body?.clarificationAction ?? null,
  events: (body?.events ?? []).map(e => `${e.type}: ${e.message}`),
  planScope: (body?.events ?? []).filter(e => e.type === "plan_scope").map(e => e.message),
  groupSections: (body?.proposal?.groups ?? body?.result?.proposal?.groups ?? []).map(g => g.targetSection),
  changedRowKeys: Object.keys(body?.result?.changes ?? body?.result?.suggestion ?? {}),
  fullBody: body,
};
for (const dir of [DIR, RECORDS]) fs.writeFileSync(`${dir}/job-${label}.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify({ ...out, fullBody: undefined, events: out.events.slice(-8) }, null, 2));
