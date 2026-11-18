// §51 FIX B: replay the rubric proposal's operation group to get the rendered
// cell, then assert deterministic center alignment on header + numeric cells.
const fs = require("node:fs");
const path = require("node:path");
const { applyOperationGroup } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/modules/ai/generation/operation-executor");

const tag = process.argv[2];
const dir = path.join("/tmp/opencode/breadth/fmt-fix/runs", tag);
const before = fs.readFileSync(path.join(dir, "cam-before.html"), "utf8").trimEnd();
const proposal = JSON.parse(fs.readFileSync(path.join(dir, "proposal.json"), "utf8"));
const group = (proposal.groups ?? []).find(g => g.targetSection === "course_assessment_measures");
const structure = JSON.parse(fs.readFileSync("/tmp/opencode/breadth/fmt-fix/investigation/template-structure.json", "utf8"));
let rendered = before, error = null;
try { rendered = applyOperationGroup(before, group.authorization, group.changes, structure); }
catch (e) { error = e.message; }
fs.writeFileSync(path.join(dir, "cam-rendered.html"), rendered);
fs.writeFileSync(path.join(dir, "cam-render.json"), JSON.stringify({ error, before: before.length, after: rendered?.length }, null, 2));

const cells = [...(rendered ?? "").matchAll(/<(th|td)(?=[\s>])([^>]*)>([\s\S]*?)<\/\1>/g)];
const firstRow = [...(rendered ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)][0];
const headerCells = firstRow ? [...firstRow[1].matchAll(/<(th|td)(?=[\s>])([^>]*)>/g)].map(m => m[2]) : [];
const numericCells = cells.filter(m => /^[+-]?\d+(?:[.,]\d+)?\s*%?$/.test(m[3].replace(/<[^>]*>/g, "").trim())).map(m => m[2]);
const centered = (attrs) => /text-align:\s*center/i.test(attrs);
const results = [
  { check: "proposal replay applied", pass: !error && rendered !== before, detail: `error=${error} before=${before.length} after=${rendered?.length}` },
  { check: "first-row cells centered", pass: headerCells.length > 0 && headerCells.every(centered), detail: `${headerCells.filter(centered).length}/${headerCells.length}` },
  { check: "numeric/score cells centered", pass: numericCells.length > 0 && numericCells.every(centered), detail: `${numericCells.filter(centered).length}/${numericCells.length}` },
  { check: "prose descriptor cells not force-centered", pass: cells.filter(m => !/^[+-]?\d+(?:[.,]\d+)?\s*%?$/.test(m[3].replace(/<[^>]*>/g, "").trim()) && !headerCells.includes(m[2])).every(m => !centered(m[2])), detail: `cells=${cells.length}` },
];
fs.writeFileSync(path.join(dir, "rubric-alignment.json"), JSON.stringify({ tag, results }, null, 2));
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"} | ${r.check} | ${r.detail}`);
