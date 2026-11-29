"use strict";
// Compact receipts for L1/L2/L3: wall, phases, rescue, judge, per-week coverage.
const fs = require("node:fs");
const path = require("node:path");
const ROOT = __dirname;
const label = process.argv[2];
if (!label) throw new Error("usage: node summarize.cjs LABEL");
const job = JSON.parse(fs.readFileSync(path.join(ROOT, `${label}-job.json`), "utf8"));
const summary = JSON.parse(fs.readFileSync(path.join(ROOT, `${label}-summary.json`), "utf8"));
const phases = job.phases ?? [];
const events = job.events ?? [];
const find = re => events.filter(e => re.test(String(e.message ?? ""))).map(e => String(e.message));
const weekGap = job.weekGapDiagnostics ?? null;
const citations = find(/Assessment calls:|Week-gap targeted|Adaptive citation rescue|citation_timing|Discovery batches/);
const out = {
  label,
  jobId: summary.jobId,
  proposalId: summary.proposalId,
  status: summary.status,
  wallMs: phases.length ? phases.reduce((a, p) => a + p.ms, 0) : null,
  phases: phases.map(p => ({ name: p.name, route: p.route, ms: p.ms })),
  weekGap: weekGap ? { elapsedMs: weekGap.elapsedMs, weeksAttempted: weekGap.weeksAttempted,
    candidatesAdded: weekGap.candidatesAdded, timeouts: weekGap.timeouts, skippedReason: weekGap.skippedReason } : null,
  relaxed: summary.citationEvents?.filter(e => /relaxed/i.test(e.message)).map(e => e.message.slice(0, 500)) ?? [],
  judge: citations.filter(m => /Assessment calls:|Discovery batches/.test(m)).map(m => m.slice(0, 700)),
  groups: summary.groupsDetail,
  perWeek: summary.perWeekMapping.map(m => ({ rowIndex: m.rowIndex, status: m.status, reason: m.reason,
    sources: (m.sources ?? []).length, care: /care/i.test(String(m.topic ?? "")) })),
  citedWeeks: summary.perWeekMapping.filter(m => (m.sources ?? []).length).length,
  newReasonCodes: [...new Set(summary.perWeekMapping.map(m => m.reason).filter(Boolean))],
};
fs.writeFileSync(path.join(ROOT, `${label}-receipt.json`), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify({ label, jobId: out.jobId, proposalId: out.proposalId, status: out.status,
  wallMs: out.wallMs, phases: out.phases.map(p => `${p.name}=${p.ms}`).join(" "),
  weekGap: out.weekGap, citedWeeks: out.citedWeeks, judge: out.judge.map(m => m.slice(0, 180)) }, null, 2));
