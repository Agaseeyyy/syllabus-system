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
const { carryOverExampleContent } = require("../src/modules/templates/template-analysis.service");

test("combined resources retain the explicit region across internal subgroup headings", () => {
  const { normalizeSectionVariableRanges } = require("../src/modules/templates/analysis/derive/structure-phases");
  const blocks = ["VI. COURSE RESOURCES", "A. Instructional Tools", "Compiler", "B. REFERENCES:", "Book citation", "VII. CLASSROOM POLICIES"]
    .map((fullText, index) => ({ blockId: `p_${index}`, type: "paragraph", fullText }));
  const source = { blockId: "p_0", endBlockId: "p_4", keepAnchor: true };
  const result = { variables: [{ name: "resources", label: "Course Resources", resourceContent: "mixed", source }], loops: [] };
  normalizeSectionVariableRanges(result, { sections: blocks });
  assert.deepEqual(result.variables[0].source, source);
  assert.equal(sections.collectVariableSourceText(source, blocks), "A. Instructional Tools\nCompiler\nB. REFERENCES:\nBook citation");
});

test("reanalysis does not restore a stale template row decision over a fresh period mapping", () => {
  const previous = { loops: [{ name: "opaque", source: { tableBlockId: "tbl_9", templateRowIndex: 1 },
    templateRows: [{ a: "Open" }, { a: "Close" }], requirementRowBindings: ["midterm", "template"] }] };
  const fresh = structuredClone(previous);
  fresh.loops[0].requirementRowBindings = ["midterm", "final"];
  carryOverExampleContent(fresh, previous);
  assert.deepEqual(fresh.loops[0].requirementRowBindings, ["midterm", "final"]);
});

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

test("requirement hydration records only source-merged period continuations", () => {
  const table = {
    blockId: "tbl_requirements",
    type: "table",
    fullRows: [
      ["Period", "Task", "Timeframe"],
      ["Midterm", "Project", "Week 7-9"],
      ["", "Deliverables", "Week 2-9"],
      ["", "Participation", "Week 2-9"],
      ["Final", "Project 2", "Week 17-18"],
      ["", "Deliverables 2", "Week 10-18"],
      ["", "Participation 2", "Week 10-18"],
    ],
    cellTopology: { rows: [
      [{}, {}, {}],
      [{ rowspan: 3 }, {}, {}],
      [{ continuation: true }, {}, {}],
      [{ continuation: true }, {}, {}],
      [{ rowspan: 3 }, {}, {}],
      [{ continuation: true }, {}, {}],
      [{ continuation: true }, {}, {}],
    ] },
  };
  const loop = {
    name: "course_requirements",
    binding: "course_requirements",
    valueSource: "calendar",
    source: { tableBlockId: "tbl_requirements", templateRowIndex: 1, rowSpan: 6 },
    requirementRowBindings: ["midterm", null, null, "final", null, null],
    fields: [
      { name: "period", binding: "requirement_period", cellIndex: 0 },
      { name: "task", binding: "requirement_tasks", cellIndex: 1 },
      { name: "timeframe", binding: "requirement_timeframe", cellIndex: 2 },
    ],
  };

  sections.hydrateLoopDefaults({ loops: [loop], variables: [], lockedFields: [] }, { sections: [table] });

  assert.deepEqual(loop.requirementRowBindings, ["midterm", "midterm", "midterm", "final", "final", "final"]);
  assert.deepEqual(loop.requirementPeriodContinuations, [false, true, true, false, true, true]);
  assert.deepEqual(loop.templateRows.map(row => row.timeframe), [
    "Week 7-9", "Week 2-9", "Week 2-9", "Week 17-18", "Week 10-18", "Week 10-18",
  ]);

  const unmerged = { ...table, cellTopology: { rows: table.cellTopology.rows.map(row => row.map(() => ({}))) } };
  sections.hydrateLoopDefaults({ loops: [loop], variables: [], lockedFields: [] }, { sections: [unmerged] });
  assert.deepEqual(loop.requirementPeriodContinuations, [false, false, false, false, false, false]);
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
