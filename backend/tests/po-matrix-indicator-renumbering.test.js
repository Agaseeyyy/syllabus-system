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

const structure = {
  variables: [],
  loops: [
    {
      name: "constructive_alignment_matrix",
      rendering: { rowMode: "repeat" },
      fields: [
        { name: "program_outcome", locked: true },
        { name: "program_indicator", locked: true },
      ],
    },
  ],
};

// Template numbering is sparse relative to the selection: PO2 is row 6 in the
// source table, so its indicator arrives labelled PI 6.
const templateRows = [
  {
    program_outcome: "PO1: Understand best practices and standards.",
    program_indicator: "<p style=\"text-align:justify\">PI 1: Demonstrates adherence to standards.</p>",
  },
  {
    program_outcome: "PO6: Apply knowledge through the use of modern IT.",
    program_indicator: "<p style=\"text-align:justify\">PI 6: Utilizes contemporary IT frameworks.</p>",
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

test("renumbers a rich-text indicator label without touching its markup", () => {
  const rows = matrixFor(templateRows, selected);

  assert.equal(rows.length, 2);
  assert.equal(rows[1].program_outcome, "PO2: Apply knowledge through the use of modern IT.");
  assert.equal(
    rows[1].program_indicator,
    "<p style=\"text-align:justify\">PI 2: Utilizes contemporary IT frameworks.</p>",
  );
});

test("renumbers a plain indicator label", () => {
  const plain = templateRows.map((row) => ({ ...row, program_indicator: row.program_indicator.replace(/<\/?[^>]+>/g, "") }));
  const rows = matrixFor(plain, selected);

  assert.equal(rows[1].program_indicator, "PI 2: Utilizes contemporary IT frameworks.");
});

test("leaves a value that is not an indicator label alone", () => {
  const rows = matrixFor(
    templateRows.map((row, i) => ({ ...row, program_indicator: i === 1 ? "No label here." : row.program_indicator })),
    selected,
  );

  assert.equal(rows[1].program_indicator, "No label here.");
});
