// Harvest + deterministic contract checks for one run.
// Usage: node harvest.mjs <label> [proposalId]
import fs from "node:fs";
import pg from "pg";

const label = process.argv[2];
const proposalId = process.argv[3] || null;
const dir = "/tmp/opencode/full-consistency/phase1";
const job = JSON.parse(fs.readFileSync(`${dir}/job-${label}.json`, "utf8"));
const client = new pg.Client({
  host: "127.0.0.1", port: 5432, user: "postgres", password: "postgres",
  database: "syllabus_catalog_prod_clone_20261103",
});
await client.connect();

const proposal = proposalId ? (await client.query(
  `select id, status, "requestId", groups, receipt, "appliedGroupIds", "createdAt", "updatedAt", "baseUpdatedAt" from syllabus_ai_update where id=$1`,
  [proposalId],
)).rows[0] || null : null;

const groups = proposal?.groups ?? job.body?.proposal?.groups ?? job.body?.result?.proposal?.groups ?? [];
const targetKeys = groups.map(g => ({ id: g.id, section: g.targetSection, operation: g.operation, contractVersion: g.contractVersion, minimumAdditions: g.minimumAdditions }));

// Recursively collect all string leaves with their paths.
function leaves(value, path = "") {
  const out = [];
  if (typeof value === "string") out.push([path, value]);
  else if (Array.isArray(value)) value.forEach((v, i) => out.push(...leaves(v, `${path}[${i}]`)));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) out.push(...leaves(v, path ? `${path}.${k}` : k));
  return out;
}
const allStrings = leaves({ changes: groups.map(g => g.changes), result: job.body?.result?.suggestion ?? job.body?.result ?? {} });

const objectObject = allStrings.filter(([, v]) => /\[object Object\]/i.test(v)).map(([p]) => p);
// The Books canonical contract applies to the suggested_additional_references
// field only. Weekly readings in learning_plan[].references are plain text by
// design (blank-line separated), checked separately below.
const bookFields = allStrings.filter(([p]) => /suggested_additional_references/i.test(p));
const booksCanonical = bookFields.length === 0 ? null : bookFields.map(([p, v]) => ({
  path: p,
  strongBooks: /<strong>\s*books\s*<\/strong>/i.test(v),
  ulListStyle: /<ul[^>]*data-list-style/i.test(v),
  li: /<li[\s>]/i.test(v),
  plainNewlineOnly: /^\s*[^<>]+(?:\r?\n[^<>]+)+\s*$/.test(v),
  len: v.length,
}));

const rubricFields = allStrings.filter(([p]) => /assessment_measures|rubric/i.test(p));
const rubricShape = rubricFields.map(([p, v]) => ({
  path: p, table: /<table[\s>]/i.test(v), th: /<th[\s>]/i.test(v),
  centeredCells: (v.match(/text-align:\s*center/gi) || []).length,
  strong: (v.match(/<strong[\s>]/gi) || []).length, len: v.length,
}));

// Weekly references: blank-line separation + duplicate citation detection.
const refLeaves = allStrings.filter(([p]) => /\.references(\[|$)/i.test(p));
const weeklyRefs = refLeaves.map(([p, v]) => {
  const hasBlankLine = /\n\s*\n/.test(v);
  // citations look like Author (Year) or RefId tokens
  const citations = [...v.matchAll(/\[RefId:[^\]]+\]|[A-Z][A-Za-z'’-]+\s*\(\d{4}[a-z]?\)/g)].map(m => m[0]);
  const dupes = citations.filter((c, i) => citations.indexOf(c) !== i);
  return { path: p, hasBlankLine, citationCount: citations.length, duplicateCitations: [...new Set(dupes)], len: v.length, sample: v.slice(0, 240) };
});

const wgd = job.body?.weekGapDiagnostics ?? job.body?.result?.weekGapDiagnostics ?? null;
const report = {
  label,
  jobId: job.jobId,
  terminalStatus: job.body?.status,
  durationMs: job.durationMs,
  reasonCode: job.body?.reasonCode ?? null,
  error: job.body?.error ?? null,
  clarificationPrompt: job.body?.clarificationPrompt ?? null,
  clarificationKind: job.body?.clarificationKind ?? null,
  clarificationAction: job.body?.clarificationAction ?? null,
  requiresClarification: job.body?.requiresClarification ?? null,
  events: (job.body?.events ?? []).map(e => `${e.type}: ${e.message}`),
  weekGapDiagnostics: wgd,
  proposalId: proposal?.id ?? job.body?.proposal?.proposalId ?? job.body?.result?.proposal?.proposalId ?? null,
  proposalStatus: proposal?.status ?? null,
  groupCount: groups.length,
  targetKeys,
  unfulfilledFacets: job.body?.proposal?.unfulfilledFacets ?? job.body?.result?.proposal?.unfulfilledFacets ?? [],
  proposalClarification: job.body?.proposal?.clarification ?? job.body?.result?.proposal?.clarification ?? null,
  checks: { objectObject, booksCanonical, rubricShape, weeklyRefs },
};
fs.writeFileSync(`${dir}/contract-${label}.json`, JSON.stringify(report, null, 2));
if (proposal) fs.writeFileSync(`${dir}/proposal-${label}.json`, JSON.stringify(proposal, null, 2));
console.log(JSON.stringify(report, null, 2));
await client.end();
