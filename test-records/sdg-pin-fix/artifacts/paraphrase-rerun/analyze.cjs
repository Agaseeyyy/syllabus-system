"use strict";
const fs = require("node:fs");
const path = require("node:path");
const OUT = __dirname;
const snap = JSON.parse(fs.readFileSync(path.join(OUT, "clone-draft.snapshot.json"), "utf8"));
const s = snap.syllabus ?? snap;
const originals = s.contents.learning_plan;
const results = JSON.parse(fs.readFileSync(path.join(OUT, "results-full.json"), "utf8"));
const { visibleText } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/modules/ai/generation/operation-text");

const matrix = [];
for (const r of results) {
  const rec = JSON.parse(fs.readFileSync(r.file, "utf8"));
  if (rec.error) { matrix.push({ id: r.id, rep: r.rep, error: rec.error.reasonCode ?? rec.error.message }); continue; }
  const g = rec.groups[0];
  const values = g?.valuePayloads ?? [];
  const withSdg = values.filter(v => v && typeof v === "object" && Array.isArray(v.sdgIds));
  const sdgSets = [...new Set(withSdg.map(v => JSON.stringify(v.sdgIds)))];
  const rows = g?.resultRows ?? [];
  let rewritten = 0, idsOk = 0, totalInstructional = 0;
  const perRow = [];
  for (const row of rows) {
    const orig = originals[row.rowIndex];
    const identical = row.content_area === orig?.content_area;
    if (!identical) rewritten++;
    const ids = row.sdgIds;
    const isInstructional = visibleText(orig?.content_area ?? "").length > 0;
    if (isInstructional) { totalInstructional++; if (ids === '["SDG4","SDG9","SDG11"]') idsOk++; }
    perRow.push({ row: row.rowIndex, identical, ids, before: orig?.content_area?.slice(0, 70), after: row.content_area?.slice(0, 70) });
  }
  const textExact = values.filter(v => v && typeof v === "object" && typeof v.text === "string" &&
    visibleText(v.text) === visibleText(originals[0].content_area)).length;
  matrix.push({ id: r.id, rep: r.rep, nOps: values.length, withSdg: withSdg.length, sdgSets,
    textExact: `${textExact}/${values.length}`, rewritten: `${rewritten}/${rows.length}`,
    idsOk: `${idsOk}/${totalInstructional}`, perRow });
}
fs.writeFileSync(path.join(OUT, "analysis-rerun.json"), JSON.stringify(matrix, null, 2));
for (const m of matrix) {
  console.log(`p${m.id} r${m.rep}`, m.error ? `ERROR ${m.error}` :
    `ops=${m.nOps} withSdg=${m.withSdg} ids=${m.sdgSets.join("|")} textExact=${m.textExact} rewritten=${m.rewritten} idsOk=${m.idsOk}`);
}
