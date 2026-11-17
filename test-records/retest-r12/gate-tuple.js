"use strict";
// Extract the success-path verdict tuple from a saved terminal job JSON.
// Usage: node gate-tuple.js <terminal.json>
const fs = require("fs");
const file = process.argv[2];
const j = JSON.parse(fs.readFileSync(file, "utf8"));
const p = j.proposal || j.result?.proposal || {};
const groups = p.groups || [];
let opsCount = 0;
const opRows = [];
for (const g of groups) {
  const ops = g.metadata?.operations || [];
  opsCount += ops.length;
  for (const op of ops) {
    opRows.push({
      opId: op.id,
      kind: op.kind,
      rowId: op.location?.id ? op.location.before?.rowId : op.location?.before?.rowId,
      rowIndex: (g.metadata?.referenceMapping || []).find(m => m.rowId === (op.location?.before?.rowId))?.rowIndex ?? null,
      field: op.location?.before?.field ?? null,
    });
  }
}
const clar = p.clarification || j.result?.suggestion?.clarification || null;
const tuple = {
  status: j.status,
  reasonCode: clar?.reason ?? null,
  supportedBookIds: [...(clar?.supportedBookIds || [])].sort(),
  clarificationBookIds: [...(clar?.bookIds || [])].sort(),
  clarificationReason: clar?.reason ?? null,
  options: clar?.options || [],
  operationsCount: opsCount,
  groupsCount: groups.length,
};
const evTypes = (j.events || []).map(e => e.type).filter(t => ["grounding_gap", "clarification", "citation_plan", "partial_fulfillment"].includes(t));
const clarEvents = (j.events || []).filter(e => ["grounding_gap", "clarification", "citation_plan"].includes(e.type));
console.log(JSON.stringify({
  file,
  jobId: j.id,
  tuple,
  opRows,
  clarification: clar,
  clarificationBytes: clar ? Buffer.byteLength(JSON.stringify(clar)) : 0,
  clarificationHash: clar ? require("crypto").createHash("sha256").update(JSON.stringify(clar)).digest("hex").slice(0, 16) : null,
  events: evTypes,
  clarEvents,
  requiresClarification: p.requiresClarification,
  clarificationPrompt: p.clarificationPrompt,
  proposalId: p.proposalId,
  proposalStatus: p.status,
  validationErrors: p.validationErrors,
}, null, 1));
