"use strict";

// The residue pass decides what author text is removed from a compiled
// template, so its exemptions are the interesting cases.
// Run: node --test tests/derive-residual.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const {
  stripResidualAuthorContent,
  collectResidualParagraphs,
} = require(
  path.resolve(__dirname, "..", "src", "modules", "templates", "analysis", "derive", "residual.js"),
);

function para(bodyIndex, text, facts) {
  return {
    blockId: `p_${bodyIndex}`,
    type: "paragraph",
    bodyIndex,
    position: bodyIndex,
    text,
    fullText: text,
    indLeft: 0,
    align: "left",
    tabCellCount: 1,
    tabCells: [text],
    ...facts,
  };
}

function semantic(...sections) {
  return { sections };
}

const variable = (blockId, extra) => ({ name: `v_${blockId}`, source: { blockId, ...extra } });

function stripped(result, structure) {
  stripResidualAuthorContent(result, structure);
  return result.removeBodyIndices ?? [];
}

test("an unclaimed line that reaches nothing claimed is residue", () => {
  const structure = semantic(
    para(1, "Prepared:", { tabCellCount: 3, tabCells: ["Prepared:", "Reviewed:", "Approved:"] }),
    para(10, "JONATHAN M. BALBUENA"),
    para(11, "Instructor"),
  );
  const result = {
    variables: [variable("stbl_1", { bodyIndex: 1, cellIndex: 0 })],
    sections: [{ blockId: "stbl_1", type: "table" }],
  };
  assert.deepEqual(stripped(result, structure), [10, 11]);
});

test("a blank line inside the same block is bridged, a page-break gap is not", () => {
  // The extractor skips whitespace-only paragraphs, so a gap of two is a blank
  // line and a gap of four is what a page break leaves behind.
  const structure = semantic(
    para(1, "bound", { align: "center", indLeft: 5220 }),
    para(3, "chrome", { align: "center", indLeft: 5220 }),
    para(4, "chrome too", { align: "center", indLeft: 5220 }),
    para(8, "residue", { align: "center", indLeft: 5220 }),
  );
  structure.variables = undefined;
  const result = { variables: [variable("p_1")] };
  assert.deepEqual(stripped(result, structure), [8]);
});

test("a differently shaped neighbour is not chrome", () => {
  const structure = semantic(para(1, "bound", { indLeft: 6300 }), para(2, "residue", { indLeft: 0 }));
  assert.deepEqual(stripped({ variables: [variable("p_1")] }, structure), [2]);
});

test("section headings, grid rows and empty lines are never residue", () => {
  const structure = semantic(
    para(1, "V.\tGRADING SYSTEM"),
    para(2, "Prepared:\tReviewed:", { tabCellCount: 2, tabCells: ["Prepared:", "Reviewed:"] }),
    para(3, "   "),
  );
  assert.deepEqual(collectResidualParagraphs({ variables: [] }, structure), []);
});

test("a paragraph-range variable claims every line between its anchors", () => {
  const structure = semantic(para(1, "start"), para(2, "middle"), para(3, "end"), para(9, "elsewhere"));
  const result = { variables: [{ name: "policies", source: { blockId: "p_1", endBlockId: "p_3" } }] };
  assert.deepEqual(stripped(result, structure), [9]);
});

test("the residue list is sorted, unique and safe to re-apply", () => {
  const structure = semantic(para(5, "b"), para(2, "a"));
  const result = { variables: [], removeBodyIndices: [2, 7] };
  stripResidualAuthorContent(result, structure);
  assert.deepEqual(result.removeBodyIndices, [2, 5, 7]);
  stripResidualAuthorContent(result, structure);
  assert.deepEqual(result.removeBodyIndices, [2, 5, 7]);
});

test("blank lines around a removed tail go with it", () => {
  // Rev 2's sign-off pages: the kept grid row at 0, empty lines that only
  // spaced the author's extra pages apart, and their text at 4.
  const structure = semantic(para(0, "kept"), para(4, "JONATHAN M. BALBUENA"));
  structure.bodyElementCount = 6;
  structure.blankBodyIndices = [1, 2, 3, 5];
  const result = { variables: [variable("p_0")] };
  assert.deepEqual(stripped(result, structure), [1, 2, 3, 4, 5]);
});

test("blank lines between two surviving sections are untouched", () => {
  const structure = semantic(para(1, "unclaimed"), para(5, "bound"));
  structure.bodyElementCount = 6;
  structure.blankBodyIndices = [2, 3];
  const result = { variables: [variable("p_5")] };
  assert.deepEqual(stripped(result, structure), [1]);
});
