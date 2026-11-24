"use strict";
// Build verbatim per-cell receipts for L1/L2 from the captured job artifacts.
// No network, no DB writes — reads only files written by run.cjs.
const fs = require("node:fs");
const path = require("node:path");
const ROOT = __dirname;

const clean = value => String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const run = label => {
  const job = JSON.parse(fs.readFileSync(path.join(ROOT, `${label}-job.json`), "utf8"));
  const events = JSON.parse(fs.readFileSync(path.join(ROOT, `${label}-events.json`), "utf8"));
  const proposal = job.result?.proposal ?? job.proposal;
  const group = proposal.groups.find(group => group.targetSection === "learning_plan");
  const assume = group.metadata?.assumeContext ?? null;
  const byRow = new Map();
  for (const entry of assume?.entries ?? []) byRow.set(entry.rowIndex, [...(byRow.get(entry.rowIndex) ?? []), entry]);
  const planEvent = events.find(event => event.type === "citation_plan")?.message ?? null;
  const rows = (group.changes ?? []).map((row, rowIndex) => {
    const week = clean(row.time_frame ?? row.week_range ?? row.week ?? row.timeFrame);
    const citation = String(row.references ?? "");
    const entries = byRow.get(rowIndex) ?? [];
    const mapping = (group.metadata?.referenceMapping ?? []).find(mapping => mapping.rowIndex === rowIndex);
    return {
      rowIndex,
      week,
      citationCellVerbatim: citation,
      status: mapping?.status ?? null,
      sources: (mapping?.sources ?? []).map(source => source.title),
      assumed: entries.length > 0,
      assumedEntries: entries.map(entry => ({
        sourceId: entry.sourceId, title: entry.title, matchedTerm: entry.matchedTerm, matchedField: entry.matchedField,
        assumed: entry.assumed, assumedReason: entry.assumedReason, reason: entry.reason,
      })),
      transparencyEvents: events.filter(event => typeof event.message === "string" &&
        event.message.startsWith(`Assumed-context match for ${week}:`)).map(event => ({ type: event.type, message: event.message })),
    };
  });
  return {
    label,
    jobId: job.id ?? job.jobId ?? null,
    proposalId: proposal.proposalId,
    judgeAndBudget: planEvent,
    assumeSummary: assume ? { weeksAttempted: assume.weeksAttempted, candidatesAccepted: assume.candidatesAccepted } : null,
    rows,
  };
};

const receipts = { source: "cmwv2rcwh0002ucsek6y6vzdl (READ-ONLY)", flag: "CITATION_ASSUME_CONTEXT=true",
  candidate: "http://127.0.0.1:5001", productionUntouched: true, runs: [run("L1"), run("L2")] };
fs.writeFileSync(path.join(ROOT, "receipts.json"), JSON.stringify(receipts, null, 2));
console.log(`wrote ${path.join(ROOT, "receipts.json")}`);
