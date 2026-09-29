"use strict";

// Contract tests for the constructive-alignment matrix: a fully-locked loop is
// rebuilt from the selected POs, and each row's paired indicator label has to
// follow the new row number. The indicator column often carries rich-text
// markup, so the label is not at the start of the string.
// Run: node --test tests/

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const helperPath = path.resolve(
  __dirname, "..", "src", "modules", "templates", "structure", "program-outcomes.js",
);
const { prefillSelectedProgramOutcomesInContents } = require(helperPath);

// The bound column is the anchor; without a binding the loop cannot be filled.
const structure = {
  variables: [],
  loops: [
    {
      name: "constructive_alignment_matrix",
      rendering: { rowMode: "repeat" },
      fields: [
        { name: "program_outcome", locked: true, binding: "program_outcomes" },
        { name: "program_indicator", locked: true },
      ],
    },
  ],
};

// The source table numbers its indicators by position, not by PO id: PO6 sits
// in row 1 labelled PI 1, and PO1 sits in row 2 labelled PI 2. Selecting PO1
// then PO2 swaps the two rows, so both paired labels have to move with them.
const templateRows = [
  {
    program_outcome: "PO6: Apply knowledge through the use of modern IT.",
    program_indicator: "<p style=\"text-align:justify\">PI 1: Utilizes contemporary IT frameworks.</p>",
  },
  {
    program_outcome: "PO1: Understand best practices and standards.",
    program_indicator: "<p style=\"text-align:justify\">PI 2: Demonstrates adherence to standards.</p>",
  },
];

const selected = [
  { id: "PO1", text: "Understand best practices and standards." },
  { id: "PO2", text: "Apply knowledge through the use of modern IT." },
];

function matrixFor(rows, outcomes) {
  return prefillSelectedProgramOutcomesInContents(
    { constructive_alignment_matrix: rows },
    structure,
    outcomes,
  ).constructive_alignment_matrix;
}

test("renumbers the paired rich-text labels as rows move, keeping their markup", () => {
  const rows = matrixFor(templateRows, selected);

  assert.equal(rows.length, 2);
  assert.equal(rows[0].program_outcome, "PO1: Understand best practices and standards.");
  assert.equal(
    rows[0].program_indicator,
    "<p style=\"text-align:justify\">PI 1: Demonstrates adherence to standards.</p>",
  );
  assert.equal(rows[1].program_outcome, "PO2: Apply knowledge through the use of modern IT.");
  assert.equal(
    rows[1].program_indicator,
    "<p style=\"text-align:justify\">PI 2: Utilizes contemporary IT frameworks.</p>",
  );
});

test("renumbers plain indicator labels", () => {
  const plain = templateRows.map((row) => ({
    ...row,
    program_indicator: row.program_indicator.replace(/<\/?[^>]+>/g, ""),
  }));
  const rows = matrixFor(plain, selected);

  assert.equal(rows[0].program_indicator, "PI 1: Demonstrates adherence to standards.");
  assert.equal(rows[1].program_indicator, "PI 2: Utilizes contemporary IT frameworks.");
});

test("leaves a label whose number is not the row's old position alone", () => {
  const sparse = templateRows.map((row) =>
    row.program_outcome.startsWith("PO1")
      ? { ...row, program_indicator: "<p style=\"text-align:justify\">PI 6: Demonstrates adherence to standards.</p>" }
      : row,
  );
  const rows = matrixFor(sparse, selected);

  // Label-sync guard: PO1 still renumbers from its own selection slot, but the
  // PI 6 on it is not that row's positional label, so it is not rewritten.
  assert.equal(rows[0].program_outcome, "PO1: Understand best practices and standards.");
  assert.equal(
    rows[0].program_indicator,
    "<p style=\"text-align:justify\">PI 6: Demonstrates adherence to standards.</p>",
  );
});

test("leaves a value that is not an indicator label alone", () => {
  const rows = matrixFor(
    templateRows.map((row) => ({
      ...row,
      program_indicator: row.program_outcome.startsWith("PO1")
        ? "No label here."
        : row.program_indicator,
    })),
    selected,
  );

  assert.equal(rows[0].program_indicator, "No label here.");
});
