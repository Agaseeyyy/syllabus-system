"use strict";

// groupTabularParagraphs unit tests over hand-built section arrays.
// Run: node --test tests/extractor-tabular.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const {
  groupTabularParagraphs,
  isTableLikeBlockId,
  isSyntheticTableBlockId,
} = require(
  path.resolve(__dirname, "..", "src", "modules", "templates", "docx", "tabular.js"),
);

function row(bodyIndex, tabCells, facts) {
  return {
    type: "paragraph",
    blockId: `p_${bodyIndex}`,
    bodyIndex,
    position: bodyIndex,
    tabCells,
    tabCellCount: tabCells.length,
    tabCellFormats: tabCells.map(() => ({ align: "left", runs: [] })),
    ...facts,
  };
}

function prose(bodyIndex, text, facts) {
  return {
    type: "paragraph",
    blockId: `p_${bodyIndex}`,
    bodyIndex,
    position: bodyIndex,
    tabCells: [text],
    tabCellCount: 1,
    fullText: text,
    ...facts,
  };
}

test("a lone tabular paragraph stays a paragraph", () => {
  const input = [prose(1, "heading"), row(2, ["label", "value"]), prose(3, "text")];
  const output = groupTabularParagraphs(input);
  assert.equal(output.filter((s) => s.synthetic).length, 0);
  assert.equal(output.length, 3);
});

test("two consecutive tabular paragraphs become one grid", () => {
  const output = groupTabularParagraphs([
    row(14, ["DEGREE PROGRAM", ":  Bachelor of Science"]),
    row(15, ["COURSE CODE", ":  IT 316"]),
  ]);
  assert.equal(output.length, 1);
  const table = output[0];
  assert.equal(table.blockId, "stbl_1");
  assert.equal(table.type, "table");
  assert.equal(table.synthetic, true);
  assert.equal(table.rows, 2);
  assert.equal(table.cols, 2);
  assert.deepEqual(table.sourceChildBodyIndices, [14, 15]);
  assert.deepEqual(table.sourceChildBlockIds, ["p_14", "p_15"]);
});

test("a blank separator paragraph is bridged", () => {
  // A whitespace-only paragraph is never emitted, so the body indexes jump.
  const output = groupTabularParagraphs([
    row(99, ["Prepared:", "Reviewed:", "Approved:"]),
    row(101, ["A. Author", "B. Chair", "C. Dean"]),
  ]);
  assert.equal(output.length, 1);
  assert.equal(output[0].rows, 2);
  assert.deepEqual(output[0].sourceChildBodyIndices, [99, 101]);
});

test("a long blank gap ends the grid", () => {
  const output = groupTabularParagraphs([
    row(10, ["a", "1"]),
    row(11, ["b", "2"]),
    row(40, ["c", "3"]),
    row(41, ["d", "4"]),
  ]);
  assert.equal(output.length, 2);
  assert.deepEqual(output.map((s) => s.blockId), ["stbl_1", "stbl_2"]);
});

test("a paragraph between rows ends the grid", () => {
  const output = groupTabularParagraphs([
    row(10, ["a", "1"]),
    row(11, ["b", "2"]),
    prose(12, "vincentcortez@cspc.edu.ph"),
    row(13, ["c", "3"]),
    row(14, ["d", "4"]),
  ]);
  assert.equal(output.length, 3);
  assert.deepEqual(output.map((s) => s.blockId), ["stbl_1", "p_12", "stbl_2"]);
  assert.equal(output[1].fullText, "vincentcortez@cspc.edu.ph");
});

test("a paragraph hung under a value column is that cell's overflow", () => {
  // Rev 2's shape: the row auto-numbers, the overflow does not, and its indent
  // is deeper than the grid's, because the author pressed Enter mid-value.
  const output = groupTabularParagraphs([
    row(20, ["COURSE CODE", ":  IT 316"], { numbered: true, indLeft: 6300 }),
    row(21, ["INSTRUCTOR", ":  VINCENT B. CORTEZ"], { numbered: true, indLeft: 6300 }),
    prose(22, "vincentcortez@cspc.edu.ph", { indLeft: 10080 }),
    row(23, ["PRE-REQUISITE", ":  IT 224"], { numbered: true, indLeft: 6300 }),
  ]);
  assert.equal(output.length, 1);
  const table = output[0];
  assert.deepEqual(table.sourceChildBodyIndices, [20, 21, 23]);
  assert.deepEqual(table.fullRows[1], [
    "INSTRUCTOR",
    ":  VINCENT B. CORTEZ vincentcortez@cspc.edu.ph",
  ]);
  assert.deepEqual(table.sourceChildContinuations, [[], [{ bodyIndex: 22, cellIndex: 1 }], []]);
});

test("a shallow or numbered paragraph is not a cell overflow", () => {
  const sameIndent = groupTabularParagraphs([
    row(20, ["a", "1"], { indLeft: 6300 }),
    row(21, ["b", "2"], { indLeft: 6300 }),
    prose(22, "next block", { indLeft: 6300 }),
  ]);
  assert.deepEqual(sameIndent.map((s) => s.blockId), ["stbl_1", "p_22"]);

  const numbered = groupTabularParagraphs([
    row(20, ["a", "1"], { indLeft: 6300 }),
    row(21, ["b", "2"], { indLeft: 6300 }),
    prose(22, "next block", { indLeft: 10080, numbered: true }),
  ]);
  assert.deepEqual(numbered.map((s) => s.blockId), ["stbl_1", "p_22"]);
});

test("ragged rows pad to the widest row", () => {  const output = groupTabularParagraphs([
    row(23, ["CONTACT HOURS", ":  Lec: 2", "Lab: 3"]),
    row(24, ["PRE-REQUISITE", ":  IT 224"]),
  ]);
  assert.equal(output[0].cols, 3);
  assert.deepEqual(output[0].fullRows, [
    ["CONTACT HOURS", ":  Lec: 2", "Lab: 3"],
    ["PRE-REQUISITE", ":  IT 224", ""],
  ]);
});

test("a textbox paragraph is never a grid row", () => {
  const inShape = row(5, ["label", "value"]);
  inShape.inShape = true;
  const output = groupTabularParagraphs([inShape, row(6, ["label", "value"])]);
  assert.equal(output.filter((s) => s.synthetic).length, 0);
});

test("cell formats travel per row", () => {
  const first = row(1, ["a", "b"]);
  first.tabCellFormats = [{ align: "left", runs: [{ text: "a" }] }, { align: "center", runs: [] }];
  const output = groupTabularParagraphs([first, row(2, ["c", "d"])]);
  assert.equal(output[0].cellFormats[0][1].align, "center");
});

test("grid ids are separate from physical table ids", () => {
  assert.equal(isSyntheticTableBlockId("stbl_1"), true);
  assert.equal(isSyntheticTableBlockId("tbl_1"), false);
  assert.equal(isTableLikeBlockId("tbl_1"), true);
  assert.equal(isTableLikeBlockId("stbl_1"), true);
  assert.equal(isTableLikeBlockId("p_5"), false);
});
