"use strict";
// Build a compact, verbatim receipts artifact from the two live job artifacts.
const fs = require("node:fs");
const path = require("node:path");
const ROOT = __dirname;
const out = { generatedAt: new Date().toISOString(), runs: {} };
for (const label of ["W1", "W2", "W3"]) {
  const summary = JSON.parse(fs.readFileSync(path.join(ROOT, `${label}-summary.json`), "utf8"));
  const job = JSON.parse(fs.readFileSync(path.join(ROOT, `${label}-job.json`), "utf8"));
  const proposal = JSON.parse(fs.readFileSync(path.join(ROOT, `${label}-proposal.json`), "utf8"));
  const lp = proposal.groups.find(group => group.targetSection === "learning_plan");
  const mapping = lp?.metadata?.referenceMapping ?? [];
  const review = lp?.metadata?.referenceReview ?? [];
  const rows = summary.beforeRows.map((before, index) => {
    const m = mapping.find(entry => entry.rowIndex === index);
    const r = review.find(entry => entry.rowIndex === index);
    return {
      rowIndex: index,
      week: before.week,
      refsBefore: before.refs,
      refsAfter: summary.afterRows?.[index]?.refs ?? "",
      mappingStatus: m?.status ?? null,
      reason: m?.reason ?? null,
      gaps: m?.gaps ?? [],
      sources: (m?.sources ?? []).map(source => source.title),
      evidence: (m?.evidence ?? []).map(e => ({ basis: e.basis, locator: e.locator, text: String(e.text).slice(0, 240) })),
      assignments: m?.assignments ?? [],
      advisoryVerdict: r?.advisoryVerdict ?? null,
      rowStatus: r?.rowStatus ?? null,
      anchoredQuote: r?.chunkExcerpt ?? null,
      uncoveredSubtopics: r?.uncoveredSubtopics ?? [],
    };
  });
  out.runs[label] = {
    cloneId: summary.clone, jobId: job.id ?? summary.jobId, proposalId: summary.proposalId,
    status: summary.status, reasonCode: summary.reasonCode, instruction: summary.instruction,
    includeKeys: summary.includeKeys, planLine: (summary.citationPlan ?? []).join(" | "),
    terminalEvents: summary.terminalEvents, judgeEvents: summary.judgeEvents,
    sourceUnchanged: JSON.parse(fs.readFileSync(path.join(ROOT, `${label}-clone.json`), "utf8")).sourceUnchanged,
    rows,
  };
}
fs.writeFileSync(path.join(ROOT, "receipts.json"), JSON.stringify(out, null, 2));
console.log("wrote receipts.json", Object.keys(out.runs).join(","));
