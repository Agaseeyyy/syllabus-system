"use strict";
const fs = require("node:fs");
const path = require("node:path");
const OUT = __dirname;
const { visibleText, normalizedVisibleText } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/modules/ai/generation/operation-text");
const rows = [];
for (const id of [1, 2, 4]) for (const rep of [1, 2]) {
  const rec = JSON.parse(fs.readFileSync(path.join(OUT, `artifacts/p${String(id).padStart(2,"0")}_r${rep}_full.json`), "utf8"));
  const g = rec.groups[0];
  const rawValue = rec.rawCalls.filter(c => c.label === "value").at(-1)?.result;
  const modelValues = rawValue?.values ?? [];
  const pinned = g.valuePayloads;
  let exact = 0, drift = 0, pinnedCount = 0;
  const driftSamples = [];
  for (let i = 0; i < modelValues.length; i++) {
    const mv = modelValues[i];
    const pv = pinned[i];
    const mt = mv && typeof mv === "object" ? (mv.value?.text ?? mv.text) : mv;
    const pt = pv && typeof pv === "object" ? pv.text : pv;
    if (mt === pt) exact++;
    else { drift++; if (driftSamples.length < 3) driftSamples.push({ model: mt, pinned: pt }); }
    if (normalizedVisibleText(mt) === normalizedVisibleText(pt) && mt !== pt) pinnedCount++;
  }
  rows.push({ id, rep, n: modelValues.length, exact, whitespaceDrift: drift, pinnedCount, driftSamples });
}
fs.writeFileSync(path.join(OUT, "analysis-echo.json"), JSON.stringify(rows, null, 2));
for (const r of rows) console.log(`p${r.id} r${r.rep} n=${r.n} exact=${r.exact} drift=${r.whitespaceDrift} pinned=${r.pinnedCount}`,
  r.driftSamples.map(x => `\n    model="${x.model}"\n    pinned="${x.pinned}"`).join(""));
