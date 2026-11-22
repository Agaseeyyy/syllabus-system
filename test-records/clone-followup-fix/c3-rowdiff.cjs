"use strict";
// Row-level diff for C3 (M8 regenerate): baseline learning_plan vs proposal rows.
const fs = require("fs");
const path = require("path");
const OUT = __dirname;
const fixture = require("./fixture-clone-draft.json");
const proposal = require("./L2-C3-proposal.json");
const group = proposal.groups.find(g => g.targetSection === "learning_plan");
const raw = group.changes;
const changes = Array.isArray(raw) ? raw : (raw?.values ?? []);
const base = fixture.contents.learning_plan ?? [];

const CORE = ["desired_learning_outcomes", "content_area", "resources_materials", "teaching_learning_activities", "assessment_tasks", "time_frame"];
const norm = v => v == null ? "" : String(v);
const blanked = [];
const rowIdChanges = [];
const refsChanged = [];
const baseTf = base.map(r => r.time_frame);
const newTf = changes.map(r => r.time_frame);

base.forEach((b, i) => {
  const n = changes[i] ?? {};
  if (b._rowId !== n._rowId) rowIdChanges.push({ i, time_frame: b.time_frame, from: b._rowId, to: n._rowId });
  for (const k of CORE) {
    if (norm(b[k]).trim() && !norm(n[k]).trim()) blanked.push({ i, time_frame: b.time_frame, field: k });
  }
  if (norm(b.references).trim() !== norm(n.references).trim()) refsChanged.push(b.time_frame);
});

const w17i = base.findIndex(r => /week\s*17/i.test(r.time_frame ?? ""));
const w17base = w17i >= 0 ? base[w17i] : null;
const w17new = w17i >= 0 ? changes[w17i] : null;
const w17 = {
  present: w17i >= 0,
  timeFrame: w17base?.time_frame ?? null,
  contentPreserved: w17base ? norm(w17base.content_area) === norm(w17new?.content_area) : null,
  outcomesPreserved: w17base ? norm(w17base.desired_learning_outcomes) === norm(w17new?.desired_learning_outcomes) : null,
  rowIdPreserved: w17base ? w17base._rowId === w17new?._rowId : null,
  sdgMappingPreserved: w17base ? JSON.stringify(w17base._sdgMapping) === JSON.stringify(w17new?._sdgMapping) : null,
  baseContentLen: w17base ? norm(w17base.content_area).length : null,
  baseOutcomesLen: w17base ? norm(w17base.desired_learning_outcomes).length : null,
};

const allKeys = [...new Set([...base.flatMap(r => Object.keys(r)), ...changes.flatMap(r => Object.keys(r))])];
const blankedAnyField = [];
const refsPopulatedToBlank = [];
base.forEach((b, i) => {
  const n = changes[i] ?? {};
  for (const k of allKeys) {
    if (k.startsWith("_")) continue;
    if (norm(b[k]).trim() && !norm(n[k]).trim()) {
      blankedAnyField.push({ row: i, time_frame: b.time_frame, field: k, baseLen: norm(b[k]).trim().length });
    }
  }
  if (norm(b.references).trim() && !norm(n.references).trim()) {
    refsPopulatedToBlank.push({ row: i, time_frame: b.time_frame, baseLen: norm(b.references).trim().length });
  }
});

const mapping = group.metadata?.referenceMapping ?? [];
const mappingRowIdsMatch = mapping.every(m => {
  const row = changes[m.rowIndex];
  return row && (m.rowId === row._rowId || m.rowId === base[m.rowIndex]?._rowId);
});

const report = {
  baseRows: base.length,
  changesRows: changes.length,
  rowIdChanges,
  blanked,
  blankedAnyField,
  refsPopulatedToBlank,
  allTimeFramesPresent: baseTf.every((tf, i) => tf === newTf[i]),
  baseTimeFrames: baseTf,
  newTimeFrames: newTf,
  refsChanged,
  w17,
  referenceMappingCount: mapping.length,
  mappingRowIdsMatchByRowIndex: mappingRowIdsMatch,
  mappingRowIndexes: mapping.map(m => m.rowIndex),
};
fs.writeFileSync(path.join(OUT, "L2-C3-rowdiff.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
