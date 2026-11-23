"use strict";
const fs = require("fs");
const path = require("path");
const OUT = __dirname;
const rows = [];
for (const tag of ["L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8"]) {
  const a = JSON.parse(fs.readFileSync(path.join(OUT, tag + "-RUN-analysis.json"), "utf8"));
  const d = (a.dloBeforeAfter || [])[0];
  rows.push({
    tag, terminal: a.terminal, reasonCode: a.reasonCode ?? null, jobId: a.jobId, proposalId: a.proposalId ?? null,
    apply: a.apply?.ok === true ? 200 : null,
    operations: (a.operations || []).map((o) => `${o.kind}/${o.section}(${o.count})`).join(" + ") || null,
    dlo: d ? { row: d.row, beforeLi: d.before.li, afterLi: d.after.li, afterOl: d.after.hasOl, identical: d.dloByteIdentical,
      beforeHtml: d.beforeHtml, afterHtml: d.afterHtml } : null,
    week1: a.invariantsAfter?.week1 ?? null,
    dloInvariant: a.invariantsAfter?.dlo ?? null,
    outline: a.invariantsAfter?.outline ?? null,
    error: a.error ?? null,
  });
}
fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(rows, null, 2));
console.log(JSON.stringify(rows.map((r) => ({ tag: r.tag, terminal: r.terminal, reason: r.reasonCode, job: r.jobId, prop: r.proposalId,
  apply: r.apply, dlo: r.dlo ? `row${r.dlo.row} ${r.dlo.beforeLi}->${r.dlo.afterLi} ol=${r.dlo.afterOl} same=${r.dlo.identical}` : null })), null, 2));
