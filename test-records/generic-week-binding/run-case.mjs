// Live generation case runner for §73 verification (TEST fixture only).
// Usage: node run-case.mjs LABEL "full|segment" "key1,key2" "instruction"
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const pg = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/pg");

const FIXTURE = process.env.FIXTURE || "scope_ui_fix_it101_20261121";
const DIR = "/tmp/opencode/generic-week-binding";
const RECORDS = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/test-records/generic-week-binding";
const [label, mode, keysArg, instruction] = process.argv.slice(2);
const includeKeys = keysArg ? keysArg.split(",").filter(Boolean) : undefined;
const cookie = fs.readFileSync(`${DIR}/cookies.txt`, "utf8").trim();
const headers = { Cookie: cookie, "Content-Type": "application/json", Accept: "application/json" };

const client = new pg.Client({ host: "127.0.0.1", port: 5432, user: "postgres", password: "postgres", database: "syllabus_catalog_prod_clone_20261103" });
await client.connect();
const { rows } = await client.query("select contents from syllabus where id=$1", [FIXTURE]);
await client.end();
if (!rows[0]) throw new Error(`fixture not found: ${FIXTURE}`);

const payload = {
  syllabusId: FIXTURE,
  mode,
  includeKeys: mode === "full" ? undefined : includeKeys,
  targetSection: undefined,
  currentContents: rows[0].contents,
  instruction,
  withBookLookup: false,
  selectedBookIds: [],
  exclusiveBooks: false,
  requestId: `generic-week-binding-${label}-${Date.now()}`,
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

let pollBody = null;
let polls = 0;
while (Date.now() - started < 180000) {
  await new Promise(r => setTimeout(r, 2000));
  polls++;
  const res = await fetch(`http://localhost:5000/api/v1/ai/generate-syllabus/${jobId}`, { headers: { Cookie: cookie, Accept: "application/json" } });
  pollBody = await res.json();
  if (["done", "failed"].includes(pollBody.status)) break;
}
// A bounded proposal's row-level delta: compare the group's stored changes with
// the fixture's saved rows so only the named week's edits count as changed.
const proposal = pollBody?.proposal ?? pollBody?.result?.proposal ?? null;
const changedRows = [];
for (const group of proposal?.groups ?? []) {
  const operations = group.metadata?.operations ?? [];
  for (const value of group.changes?.values ?? []) {
    const operation = operations.find(op => op.id === value.operationId) ?? {};
    changedRows.push({
      section: group.targetSection,
      operation: operation.kind ?? "bulk",
      rowIndex: operation.location?.before?.path?.[0] ?? null,
      rowId: operation.location?.before?.rowId ?? null,
      field: operation.location?.before?.field ?? null,
      text: typeof value.value === "string" ? value.value.slice(0, 160) : value.value?.text?.slice(0, 160) ?? null,
    });
  }
}
const linkedCitationUpdates = (proposal?.groups ?? []).flatMap(group =>
  (group.metadata?.linkedCitationUpdates ?? []).map(update => ({ section: group.targetSection, ...update })));
const out = {
  label, jobId, fixture: FIXTURE, mode, includeKeys, instruction,
  submittedAt: new Date(started).toISOString(),
  terminalAt: new Date().toISOString(),
  durationMs: Date.now() - started,
  polls,
  status: pollBody?.status,
  error: pollBody?.error ?? null,
  reasonCode: pollBody?.reasonCode ?? null,
  requiresClarification: pollBody?.requiresClarification ?? null,
  clarificationPrompt: pollBody?.clarificationPrompt ?? null,
  clarificationKind: pollBody?.clarificationKind ?? null,
  clarificationAction: pollBody?.clarificationAction ?? null,
  events: (pollBody?.events ?? []).map(e => `${e.type}: ${e.message}`),
  planScope: (pollBody?.events ?? []).filter(e => e.type === "plan_scope").map(e => e.message),
  groupSections: (proposal?.groups ?? []).map(g => g.targetSection),
  changedRows,
  linkedCitationUpdates,
  proposalId: proposal?.proposalId ?? null,
  fullBody: pollBody,
};
for (const dir of [DIR, RECORDS]) fs.writeFileSync(`${dir}/job-${label}.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify({ ...out, fullBody: undefined, events: out.events.slice(-8) }, null, 2));
