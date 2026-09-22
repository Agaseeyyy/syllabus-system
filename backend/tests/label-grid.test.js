"use strict";

// The planner is pure text/geometry over probe facts, so these run without the
// engine. Run: node --test tests/label-grid.test.js

const test = require("node:test");
const assert = require("node:assert/strict");

const { isPureLabelCell, planLabelGridEdits } = require("../src/modules/templates/docx/label-grid");

const BODY_WIDTH = 9360;

function tabRow(bodyIndex, cells, { indLeft = 0, align = "left" } = {}) {
  return {
    bodyIndex,
    indLeft,
    numbered: false,
    text: cells.map((c) => c.text).join("\t"),
    tabCells: cells.map((c) => c.text),
    tabCellFormats: cells.map((c) => ({
      align,
      runs: [{ text: c.text, bold: Boolean(c.bold), italic: Boolean(c.italic) }],
    })),
  };
}

function plainRow(bodyIndex, text, { indLeft = 0, numbered = false } = {}) {
  return { bodyIndex, indLeft, numbered, text };
}

function facts(...paragraphs) {
  return { bodyWidthTwips: BODY_WIDTH, tables: [], drawings: [], bodyParagraphs: paragraphs };
}

test("pure label cells follow the compile-lane rule", () => {
  assert.equal(isPureLabelCell("Prepared:"), true);
  assert.equal(isPureLabelCell("Reviewed: "), true);
  assert.equal(isPureLabelCell("Approved—"), true);
  assert.equal(isPureLabelCell("COURSE CODE"), false);
  assert.equal(isPureLabelCell(":  Bachelor of Science in IT"), false);
  assert.equal(isPureLabelCell(""), false);
});

test("a label-header signature grid materializes into a 2-row table", () => {
  const edits = planLabelGridEdits(facts(
    plainRow(98, "In place of the blank paragraph the real doc has"),
    tabRow(99, [{ text: "Prepared:" }, { text: "Reviewed:" }, { text: "Approved:" }]),
    tabRow(101, [
      { text: "IAN P. BENITEZ, DIT", bold: true },
      { text: "ROSEL O. ONESA, MIT", bold: true },
      { text: "CHALLIZ D. OMOROG, DIT", bold: true },
    ]),
    tabRow(102, [{ text: "Instructor" }, { text: "Program Chair, BSIT" }, { text: "Dean" }]),
  ));

  assert.equal(edits.length, 1);
  const edit = edits[0];
  assert.equal(edit.kind, "materializeLabelGrid");
  assert.equal(edit.anchorBodyIndex, 99);
  assert.deepEqual(edit.removeBodyIndices, [102, 101, 99]);
  assert.equal(edit.colWidthTwips, Math.floor(BODY_WIDTH / 3));

  const [labelRow, valueRow] = edit.cells;
  assert.deepEqual(labelRow.map((cell) => cell.paragraphs.map((p) => p.runs.map((r) => r.text).join(""))),
    [["Prepared:"], ["Reviewed:"], ["Approved:"]]);
  assert.deepEqual(valueRow.map((cell) => cell.paragraphs.map((p) => p.runs.map((r) => r.text).join(""))),
    [
      ["IAN P. BENITEZ, DIT", "Instructor"],
      ["ROSEL O. ONESA, MIT", "Program Chair, BSIT"],
      ["CHALLIZ D. OMOROG, DIT", "Dean"],
    ]);
  assert.equal(valueRow[0].paragraphs[0].runs[0].bold, true);
  assert.equal(valueRow[0].paragraphs[1].runs[0].bold, false);
});

test("a course-information grid (row 0 not all labels) is left alone", () => {
  const edits = planLabelGridEdits(facts(
    tabRow(14, [{ text: "DEGREE PROGRAM", bold: true }, { text: ":  Bachelor of Science in IT" }]),
    tabRow(15, [{ text: "COURSE CODE", bold: true }, { text: ":  IT 316" }]),
    tabRow(16, [{ text: "COURSE NAME", bold: true }, { text: ":  NETWORKING 2" }]),
  ));
  assert.deepEqual(edits, []);
});

test("grid edits fold a continuation paragraph into its row's last cell", () => {
  const edits = planLabelGridEdits(facts(
    tabRow(50, [{ text: "Prepared:" }, { text: "Reviewed:" }]),
    tabRow(52, [{ text: "IAN P. BENITEZ" }, { text: "ROSEL O. ONESA" }]),
    plainRow(53, "additional signed name", { indLeft: 720 }),
  ));

  assert.equal(edits.length, 1);
  const edit = edits[0];
  assert.deepEqual(edit.removeBodyIndices, [53, 52, 50]);
  const valueRow = edit.cells[1];
  assert.equal(valueRow[1].paragraphs[0].runs.map((r) => r.text).join(""), "ROSEL O. ONESA additional signed name");
  assert.equal(valueRow[0].paragraphs[0].runs.map((r) => r.text).join(""), "IAN P. BENITEZ");
});

test("no tab rows means no edits (idempotence after materialization)", () => {
  assert.deepEqual(planLabelGridEdits(facts(
    plainRow(0, "Prepared:"),
    plainRow(1, "IAN P. BENITEZ"),
  )), []);
  assert.deepEqual(planLabelGridEdits(facts()), []);
  assert.deepEqual(planLabelGridEdits({ bodyWidthTwips: BODY_WIDTH }), []);
});

test("a single tab row never forms a grid", () => {
  const edits = planLabelGridEdits(facts(
    tabRow(99, [{ text: "Prepared:" }, { text: "Reviewed:" }, { text: "Approved:" }]),
  ));
  assert.deepEqual(edits, []);
});
