"use strict";
// §67 live-data export probe: real TEST-fixture contents + today's builder code.
const fs = require("fs");
const path = require("path");
const repo = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const { buildFillArgument } = require(path.join(repo, "backend/src/modules/templates/builder/docbuilder"));
const { citationLinesFromReferenceText, joinReferenceLines } = require(path.join(repo, "backend/src/modules/ai/references/citation-matching"));
const { parseHtmlToParagraphs } = require(path.join(repo, "backend/src/modules/templates/builder/html-parse"));

const draft = JSON.parse(fs.readFileSync("/tmp/opencode/ref-format-fix/fixture-draft.json", "utf8"));
const structure = draft.template.structure;
const slots = {
  scalars: (structure.variables || []).map(v => ({ name: v.name, tag: `s__${v.name}` })),
  loops: (structure.loops || []).map(l => ({ name: l.name, tag: `s__loop_${l.name}`,
    fields: (l.fields || []).map((f, i) => ({ name: f.name, cellIndex: Number.isInteger(f.cellIndex) ? f.cellIndex : i })) })),
};

function fillPlan(contents) {
  return buildFillArgument("/tmp/template.docx", "/tmp/out.docx", {
    slots, data: contents, structureLoops: structure.loops || [], structureVariables: structure.variables || [],
  });
}

const lpName = "learning_plan";
const loopCfg = structure.loops.find(l => l.name === lpName);
const refsField = loopCfg.fields.find(f => (f.semantic?.role === "references" || f.binding === "references") && f.name === "references")?.name ?? "references";
const fieldIndex = loopCfg.fields.findIndex(f => f.name === refsField);
const cellIndex = Number.isInteger(loopCfg.fields[fieldIndex].cellIndex) ? loopCfg.fields[fieldIndex].cellIndex : fieldIndex;
const cells = draft.contents[lpName].map(row => row[refsField] || "");
const withUrl = cells.filter(cell => /https?:\/\//i.test(cell));

const out = { fixture: draft.id, field: refsField, cellIndex, totalRows: cells.length,
  rowsWithUrl: withUrl.length, rowsWithDoubleNewlineBefore: cells.filter(c => c.includes("\n\n")).length,
  samples: [] };

const multiUrl = withUrl.filter(cell => citationLinesFromReferenceText(cell).length > 1);
for (const cell of [multiUrl[0], withUrl[0]].filter(Boolean)) {
  const lines = citationLinesFromReferenceText(cell);
  const regenerated = joinReferenceLines(lines); // new-generation shape
  const before = fillPlan({ ...draft.contents, [lpName]: [{ ...draft.contents[lpName][0], [refsField]: cell }] });
  const after = fillPlan({ ...draft.contents, [lpName]: [{ ...draft.contents[lpName][0], [refsField]: regenerated }] });
  const cellOf = plan => plan.loops.find(l => l.tag === `s__loop_${lpName}`).rows[0].cells.find(c => c.colIdx === cellIndex);
  out.samples.push({
    storedCell: cell,
    logicalLines: lines.length,
    regeneratedCell: regenerated,
    hasBlankLine: regenerated.includes("\n\n"),
    extractorParity: JSON.stringify(citationLinesFromReferenceText(regenerated)) === JSON.stringify(lines),
    parseParagraphsAfter: parseHtmlToParagraphs(regenerated).map(p => ({ text: p.runs.map(r => r.text || "").join("").slice(0, 60), jc: p.jc ?? null })),
    beforeJc: cellOf(before).paragraphs.map(p => p.jc ?? null),
    afterJc: cellOf(after).paragraphs.map(p => p.jc ?? null),
  });
}

// New-generation shape: two REAL stored book lines joined by the shared helper.
const twoBooks = joinReferenceLines([withUrl[0], withUrl[1]].filter(Boolean));
const multiPlan = fillPlan({ ...draft.contents, [lpName]: [{ ...draft.contents[lpName][0], [refsField]: twoBooks }] });
const multiCell = multiPlan.loops.find(l => l.tag === `s__loop_${lpName}`).rows[0].cells.find(c => c.colIdx === cellIndex);
out.twoBookSample = {
  cell: twoBooks, hasBlankLine: twoBooks.includes("\n\n"),
  extractorParity: JSON.stringify(citationLinesFromReferenceText(twoBooks)) === JSON.stringify([withUrl[0], withUrl[1]].filter(Boolean)),
  parseParagraphs: parseHtmlToParagraphs(twoBooks).map(p => ({ text: p.runs.map(r => r.text || "").join("").slice(0, 60), jc: p.jc ?? null })),
  fillPlanJc: multiCell.paragraphs.map(p => p.jc ?? null),
};

const explicit = `<p style="text-align: justify;">${withUrl[0]}</p>`;
const explicitPlan = fillPlan({ ...draft.contents, [lpName]: [{ ...draft.contents[lpName][0], [refsField]: explicit }] });
const explicitCell = explicitPlan.loops.find(l => l.tag === `s__loop_${lpName}`).rows[0].cells.find(c => c.colIdx === cellIndex);
out.explicitJustifyControlJc = explicitCell.paragraphs.map(p => p.jc ?? null);

fs.writeFileSync("/tmp/opencode/ref-format-fix/export-probe.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
