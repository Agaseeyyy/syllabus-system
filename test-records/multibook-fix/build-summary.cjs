"use strict";
// Normalize the L1-L4 live artifacts. Read-only, no API calls.
const fs = require("fs");
const path = require("path");
const OUT = __dirname;
const LABELS = ["L1", "L1-retry", "L2", "L3", "L4"];
function load(name) {
  const p = path.join(OUT, name);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : null;
}
const rows = [];
for (const label of LABELS) {
  const meta = load(`${label}-meta.json`) ?? {};
  const job = load(`${label}-job.json`) ?? {};
  const proposal = load(`${label}-proposal.json`) ?? {};
  const diag = load(`${label}-diagnostics.json`) ?? {};
  const groups = Array.isArray(proposal.groups) ? proposal.groups : [];
  rows.push({
    label,
    expect: meta.expect ?? null,
    jobId: job.id ?? meta.jobId ?? null,
    proposalId: proposal.proposalId ?? meta.proposalId ?? null,
    terminal: job.status ?? meta.terminal ?? null,
    reasonCode: job.reasonCode ?? meta.reasonCode ?? null,
    durationMs: meta.durationMs ?? null,
    selectedBookIds: meta.selectedBookIds ?? [],
    exclusiveBooks: meta.exclusiveBooks ?? null,
    groupsCount: groups.length,
    operations: groups.reduce((n, g) => n + (g.changes?.values?.length ?? 0), 0),
    requiresClarification: Boolean(proposal.requiresClarification ?? job.requiresClarification),
    clarificationPrompt: proposal.clarificationPrompt ?? job.clarificationPrompt ?? null,
    clarification: {
      kind: diag.clarification?.kind ?? null,
      reason: diag.clarification?.reason ?? null,
      selectionSource: diag.clarification?.selectionSource ?? null,
      bookIds: diag.clarification?.bookIds ?? [],
      supportedBookIds: diag.clarification?.supportedBookIds ?? [],
      titles: diag.clarification?.titles ?? {},
    },
    citedBookIds: (diag.citedBooks ?? []).map(book => book.bookId),
    citedTitles: (diag.citedBooks ?? []).map(book => book.title),
    week67: diag.week67 ?? null,
    events: (diag.events ?? []).map(event => `${event.type}: ${String(event.message ?? "").slice(0, 180)}`),
    error: job.error ?? null,
  });
}
const out = {
  generatedAt: new Date().toISOString(),
  cloneId: "cmwr92abv00017useulr8rafz",
  sourceId: "cmwpebpk50002llsenicbemes",
  instruction: "add reference citation for week 6-7 in the learning plan.",
  runs: rows,
};
fs.writeFileSync(path.join(OUT, "runs-summary.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify(rows.map(r => ({ label: r.label, jobId: r.jobId, proposalId: r.proposalId,
  terminal: r.terminal, reason: r.reasonCode, ops: r.operations,
  clarification: r.clarification.kind, missing: r.clarification.bookIds,
  supported: r.clarification.supportedBookIds, cited: r.citedTitles,
  week67Changed: r.week67?.changed, durationMs: r.durationMs })), null, 2));
