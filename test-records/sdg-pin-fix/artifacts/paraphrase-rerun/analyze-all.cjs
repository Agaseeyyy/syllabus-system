"use strict";
const fs = require("node:fs");
const path = require("node:path");
const OUT = __dirname;
const snap = JSON.parse(fs.readFileSync(path.join(OUT, "clone-draft.snapshot.json"), "utf8"));
const s = snap.syllabus ?? snap;
const originals = s.contents.learning_plan;
const { visibleText, normalizedVisibleText } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/modules/ai/generation/operation-text");

const files = fs.readdirSync(path.join(OUT, "artifacts")).filter(f => /^p\d+_r\d+_full\.json$/.test(f)).sort();
const rows = [];
for (const f of files) {
  const rec = JSON.parse(fs.readFileSync(path.join(OUT, "artifacts", f), "utf8"));
  const m = f.match(/^p(\d+)_r(\d+)_full\.json$/);
  const id = Number(m[1]), rep = Number(m[2]);
  if (rec.error) { rows.push({ id, rep, error: rec.error.reasonCode ?? rec.error.message }); continue; }
  const rawValue = rec.rawCalls.filter(c => c.label === "value").at(-1)?.result;
  const modelTexts = (rawValue?.values ?? []).map(v => v?.value?.text ?? v?.text);
  const groups = rec.groups ?? [];
  const plan = groups.find(g => g.targetSection === "learning_plan") ?? groups[0];
  const values = plan?.valuePayloads ?? [];
  const storedTexts = values.map(v => v && typeof v === "object" ? v.text : v);
  const allSdg = values.filter(v => v && typeof v === "object" && Array.isArray(v.sdgIds));
  const sdgSets = [...new Set(allSdg.map(v => JSON.stringify(v.sdgIds)))];
  let drift = 0;
  for (let i = 0; i < modelTexts.length; i++) {
    if (typeof storedTexts[i] === "string" && modelTexts[i] !== storedTexts[i] &&
        normalizedVisibleText(modelTexts[i]) === normalizedVisibleText(storedTexts[i])) drift++;
  }
  const resultRows = plan?.resultRows ?? [];
  let rewritten = 0, idsSet = 0, instructional = 0;
  for (const row of resultRows) {
    const orig = originals[row.rowIndex];
    if (row.content_area !== orig?.content_area) rewritten++;
    if (visibleText(orig?.content_area ?? "")) { instructional++; if (Array.isArray(JSON.parse(row.sdgIds ?? "[]")) && row.sdgIds !== "[]") idsSet++; }
  }
  rows.push({ id, rep, groups: groups.map(g => `${g.operation}:${g.targetSection}`), nOps: values.length,
    withSdg: allSdg.length, sdgSets, driftPinned: drift, rewritten: `${rewritten}/${resultRows.length}`,
    idsSet: `${idsSet}/${instructional}`,
    textChanged: resultRows.some(r => r.content_area !== originals[r.rowIndex]?.content_area),
    sampleModel: modelTexts[0], sampleStored: storedTexts[0] });
}
fs.writeFileSync(path.join(OUT, "analysis-all.json"), JSON.stringify(rows, null, 2));
for (const r of rows) console.log(`p${r.id} r${r.rep}`,
  r.error ? `ERROR ${r.error}` :
  `${r.groups.join(" | ")} ops=${r.nOps} withSdg=${r.withSdg} ids=${r.sdgSets.join("|") || "none"} driftPinned=${r.driftPinned} rewritten=${r.rewritten} idsSet=${r.idsSet} textChanged=${r.textChanged}`);
