"use strict";
// §141 A/B summarizer: reads harness receipts only; no DB writes, no applies.
const fs = require("node:fs");
const ROOT = __dirname;

function parseJudge(message) {
  const m = /Assessment calls:\s*(\d+)\/(\d+)/.exec(String(message));
  return m ? { calls: Number(m[1]), budget: Number(m[2]) } : null;
}
function llmTotals(logPath) {
  if (!fs.existsSync(logPath)) return { calls: 0, totalMs: 0 };
  const lines = fs.readFileSync(logPath, "utf8").split("\n").filter(line => line.includes("[llm-client] total="));
  const values = lines.map(line => {
    const m = /total=(\d+)ms/.exec(line);
    return m ? Number(m[1]) : 0;
  });
  return { calls: values.length, totalMs: values.reduce((sum, value) => sum + value, 0) };
}

const labels = process.argv.slice(2).length ? process.argv.slice(2) : ["PRE-C1-STRICT", "PRE-C2-STRICT", "A1-C1", "A2-C2", "A3-C2-REPEAT"];
const out = [];
for (const label of labels) {
  const jobPath = `${ROOT}/${label}-job.json`;
  if (!fs.existsSync(jobPath)) continue;
  const job = JSON.parse(fs.readFileSync(jobPath, "utf8"));
  const summary = JSON.parse(fs.readFileSync(`${ROOT}/${label}-summary.json`, "utf8"));
  const events = job.events ?? [];
  const phases = job.phases ?? [];
  const phaseByName = Object.fromEntries(phases.map(phase => [phase.name, phase.ms]));
  const span = phases.length ? Math.max(...phases.map(p => Date.parse(p.endedAt))) - Math.min(...phases.map(p => Date.parse(p.startedAt))) : null;
  const citationPlan = events.find(e => e.type === "citation_plan");
  const guardEvents = events.filter(e => /book_selection_guard/i.test(e.type + " " + e.message));
  const retries = events.filter(e => /attempt \d+ succeeded|PREVIOUS OUTPUT REJECTED|book_selection_guard: section failed/i.test(e.message));
  const mapping = summary.perWeekMapping ?? [];
  const reasons = [...new Set(mapping.flatMap(m => m.reason ? [m.reason] : []))];
  const care = mapping.filter(m => m.care);
  out.push({
    label,
    jobId: summary.jobId,
    status: summary.status,
    proposalId: summary.proposalId,
    groups: summary.groupsDetail?.length ?? 0,
    wallMs: span,
    phaseMs: {
      plan: phaseByName.plan ?? null,
      sections: phaseByName.sections ?? null,
      citations: phaseByName.citations ?? null,
      review: phaseByName.review ?? null,
      assemble: phaseByName.assemble ?? null,
      sectionEntries: phases.filter(p => p.name.startsWith("section.")).map(p => ({ name: p.name, ms: p.ms })),
    },
    llm: llmTotals(`/tmp/opencode/backend-bookguard-${label.startsWith("PRE-C1") ? "pre-c1" : label.startsWith("PRE-C2") ? "pre-c2" : label.startsWith("A1") ? "a1" : label.startsWith("A2") ? "a2" : "a3"}.log`),
    judge: parseJudge(citationPlan?.message),
    coverage: {
      weeks: mapping.length,
      citedWeeks: mapping.filter(m => (m.sources ?? []).length).length,
      careWeeks: care.length,
      citedCareWeeks: care.filter(m => (m.sources ?? []).length).length,
      reasons,
    },
    guardEvents: guardEvents.map(e => ({ type: e.type, message: String(e.message).slice(0, 240) })),
    retries: retries.map(e => ({ type: e.type, message: String(e.message).slice(0, 240) })),
    terminal: summary.terminalEvents,
  });
}
fs.writeFileSync(`${ROOT}/ANALYSIS.json`, JSON.stringify(out, null, 2) + "\n");
for (const row of out) {
  console.log([
    row.label,
    `wall=${(row.wallMs / 1000).toFixed(1)}s`,
    `sections=${(row.phaseMs.sections / 1000).toFixed(1)}s`,
    `llm=${(row.llm.totalMs / 1000).toFixed(1)}s/${row.llm.calls}calls`,
    `judge=${row.judge?.calls ?? "?"}/${row.judge?.budget ?? "?"}`,
    `weeks=${row.coverage.weeks}`,
    `cited=${row.coverage.citedWeeks}`,
    `guard=${row.guardEvents.length}`,
    `status=${row.status}`,
  ].join("  "));
}
