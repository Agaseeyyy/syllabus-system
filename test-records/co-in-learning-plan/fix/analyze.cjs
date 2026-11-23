"use strict";
// Roll-up of fix live runs: DLO CO leakage, CO section health, alignment-table CO usage.
const fs = require("fs");
const path = require("path");
const OUT = __dirname;
const CODE_RE = /CO\s?\d+/i;
const plain = (v) => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

const matrix = JSON.parse(fs.readFileSync(path.join(OUT, "matrix.json"), "utf8"));
const rollup = matrix.map((run) => {
  const rows = JSON.parse(fs.readFileSync(path.join(OUT, `${run.tag}-generated-dlo.json`), "utf8"));
  const co = JSON.parse(fs.readFileSync(path.join(OUT, `${run.tag}-generated-co.json`), "utf8"));
  const poll = JSON.parse(fs.readFileSync(path.join(OUT, `${run.tag}-poll.json`), "utf8"));
  const suggestion = poll?.result?.suggestion ?? {};
  const alignment = Array.isArray(suggestion.alignment_assessment_tasks) ? suggestion.alignment_assessment_tasks : [];
  const alignmentText = alignment.map((row) => Object.values(row ?? {}).map(plain).join(" ")).join(" ");
  const coText = Array.isArray(co) ? co.map((row) => plain(typeof row === "string" ? row : (row?.course_outcome ?? row?.outcome ?? ""))).join(" ") : "";
  const coStatements = Array.isArray(co)
    ? co.map((row) => plain(typeof row === "string" ? row : (row?.course_outcome ?? row?.outcome ?? ""))).filter((s) => s.length > 12)
    : [];
  return {
    tag: run.tag,
    terminal: run.terminal,
    mode: run.mode,
    course: run.courseCode,
    jobId: run.jobId,
    proposalId: run.proposalId,
    dloRows: rows.length,
    dloRowsWithCode: rows.filter((r) => r.hasCode).length,
    dloRowsWithVerbatimCo: rows.filter((r) => r.coStatementsInDlo.length > 0).length,
    dloSamples: rows.slice(0, 3).map((r) => `row ${r.row}: ${plain(r.dlo).slice(0, 260)}`),
    remainingMatches: rows.filter((r) => r.hasCode || r.coStatementsInDlo.length).map((r) => ({ row: r.row, codes: r.dlo.match(CODE_RE)?.[0] ?? null, statements: r.coStatementsInDlo })),
    coSectionRows: Array.isArray(co) ? co.length : null,
    coSectionSample: coText.slice(0, 400),
    alignmentRows: alignment.length,
    alignmentHasCoCode: CODE_RE.test(alignmentText),
    alignmentHasCoStatement: coStatements.some((s) => alignmentText.includes(s)),
    reasonCode: run.reasonCode ?? null,
    error: run.error ?? null,
  };
});
fs.writeFileSync(path.join(OUT, "analysis.json"), JSON.stringify(rollup, null, 2));
console.log(JSON.stringify(rollup, null, 2));
