"use strict";

// Regression tests for template example hydration. Example rows/content feed
// the generation prompt (TEMPLATE EXAMPLE ROWS), so a re-analysis that loses
// them degrades every future generation for that template. Hydration reads
// the classifier's cellIndex as given — a misassigned column is a re-ask
// concern, not something derivation may rewrite (the header-remap guess was
// deleted in Phase 5). What is locked here:
// 1. hydrateLoopDefaults never touches a valid field cellIndex.
// 2. carryOverExampleContent restores examples from the previous structure
//    when a fresh analysis hydrates nothing.

const test = require("node:test");
const assert = require("node:assert/strict");

const sections = require("../src/modules/templates/analysis/derive/sections");

const TABLE = {
  blockId: "tbl_1",
  type: "table",
  headerTexts: ["", "Program Outcomes", "", "Program Indicators"],
  fullRows: [
    ["", "PO1: Understand best practices.", "", "PI 1: Applies standards."],
    ["", "PO2: Analyze problems.", "", "PI 2: Breaks down problems."],
  ],
};

test("hydrateLoopDefaults keeps a correct cellIndex untouched", () => {
  const loop = {
    name: "loop_ok",
    source: { tableBlockId: "tbl_1", templateRowIndex: 0, rowSpan: 2 },
    fields: [
      { name: "program_outcome", cellIndex: 1 },
      { name: "program_indicator", cellIndex: 3 },
    ],
  };
  const result = { loops: [loop], variables: [], lockedFields: [] };
  sections.hydrateLoopDefaults(result, { sections: [TABLE] });

  assert.equal(loop.fields[0].cellIndex, 1, "valid column is not remapped");
  assert.equal(loop.exampleRows.length, 2);
});

test("carryOverExampleContent restores examples for matched entries", () => {
  const { carryOverExampleContent } = require("../src/modules/templates/template-analysis.service");

  const fresh = {
    variables: [{ name: "course_code" }, { name: "suggested_additional_references" }],
    loops: [
      { name: "learning_plan", source: { tableBlockId: "tbl_5", templateRowIndex: 1 } },
      { name: "new_loop", source: { tableBlockId: "tbl_9", templateRowIndex: 0 } },
    ],
  };
  const previous = {
    variables: [
      { name: "course_code" },
      { name: "suggested_additional_references", exampleContent: "1. Some book." },
    ],
    loops: [
      {
        name: "learning_plan",
        source: { tableBlockId: "tbl_5", templateRowIndex: 1 },
        exampleRows: [{ desired_learning_outcomes: "Demonstrate X" }],
      },
    ],
  };

  carryOverExampleContent(fresh, previous);

  assert.equal(fresh.loops[0].exampleRows.length, 1, "matched loop carries examples");
  assert.equal(fresh.loops[1].exampleRows, undefined, "unmatched loop stays empty");
  assert.equal(fresh.variables[1].exampleContent, "1. Some book.");
  assert.equal(fresh.variables[0].exampleContent, undefined, "no invented examples");
});
