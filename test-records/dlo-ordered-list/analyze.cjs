"use strict";
// Roll up all §98 live runs from their persisted artifacts (read-only).
const fs = require("fs");
const path = require("path");
const OUT = __dirname;
const clones = JSON.parse(fs.readFileSync(path.join(OUT, "clones.json"), "utf8"));
const CODE_RE = /CO\s?\d+/i;
const plain = (v) => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const stripCode = (s) => plain(s).replace(/^CO\s?\d+\s*[.:)]\s*/i, "").replace(/\.$/, "").toLowerCase();

const defs = {
  L1: { clone: "A", courseCode: "IT 101", mode: "full" },
  L2: { clone: "A", courseCode: "IT 101", mode: "segment" },
  L3: { clone: "C", courseCode: "IT 4113", mode: "segment" },
  L4: { clone: "C", courseCode: "IT 4113", mode: "full" },
};

const matrix = Object.entries(defs).map(([tag, def]) => {
  const submit = JSON.parse(fs.readFileSync(path.join(OUT, `${tag}-submit.json`), "utf8"));
  const final = JSON.parse(fs.readFileSync(path.join(OUT, `${tag}-poll.json`), "utf8"));
  const proposal = final?.result?.proposal ?? final?.proposal ?? {};
  const get = (key) => (proposal.groups ?? []).find((g) => g.targetSection === key)?.changes ?? [];
  const lp = get("learning_plan");
  const coRows = get("course_outcomes");
  const coStatements = coRows.map((r) => stripCode(r.course_outcome)).filter(Boolean);
  const align = get("alignment_assessment_tasks");
  const dloRows = lp.map((row) => {
    const dlo = String(row?.desired_learning_outcomes ?? "");
    const text = plain(dlo);
    return {
      dlo,
      isOrderedList: /<ol\b/i.test(dlo) && !/^<p\b/i.test(dlo.trim()),
      liCount: (dlo.match(/<li\b/gi) ?? []).length,
      hasCode: CODE_RE.test(dlo),
      hasCoStatement: coStatements.some((s) => text.toLowerCase().includes(s)),
    };
  });
  return {
    tag, clone: def.clone, cloneId: clones[def.clone].cloneId, courseCode: def.courseCode,
    mode: def.mode, jobId: submit.jobId, proposalId: proposal.proposalId ?? proposal.id,
    terminal: final?.status, reasonCode: final?.reasonCode ?? null,
    lpRows: lp.length,
    olRows: dloRows.filter((r) => r.isOrderedList).length,
    olRowsWith2PlusLi: dloRows.filter((r) => r.isOrderedList && r.liCount >= 2).length,
    paragraphRows: dloRows.filter((r) => !r.isOrderedList && /^<p\b/i.test(r.dlo.trim())).length,
    dloRowsWithCoCode: dloRows.filter((r) => r.hasCode).length,
    dloRowsWithCoStatement: dloRows.filter((r) => r.hasCoStatement).length,
    coSectionRows: coRows.length,
    alignmentRows: align.length,
    alignmentHasCoCode: align.some((r) => CODE_RE.test(plain(r.course_objective))),
    alignmentHasExactCo: align.filter((r) => coStatements.some((s) => stripCode(r.course_objective).includes(s))).length,
  };
});
fs.writeFileSync(path.join(OUT, "matrix.json"), JSON.stringify(matrix, null, 2));
console.log(JSON.stringify(matrix, null, 2));
