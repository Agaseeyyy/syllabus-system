"use strict";

// The plan is pure geometry over layout facts, so these run without the engine.
// Run: node --test tests/docx-normalizer.test.js

const test = require("node:test");
const assert = require("node:assert/strict");

const { planLayoutEdits } = require("../src/modules/templates/docx/docx-normalizer");

const BODY_WIDTH = 10800;

function tableFact({ bodyIndex, indent = 0, columns, width, widthType = "dxa", floating = false, floatCentered = false, justify = null, fixedLayout = false }) {
  const gridSum = columns.reduce((sum, width2) => sum + width2, 0);
  return {
    bodyIndex,
    indentTwips: indent,
    columnWidthsTwips: [...columns],
    gridSumTwips: gridSum,
    widthTwips: width ?? gridSum,
    widthType,
    justify,
    hasFixedLayout: fixedLayout,
    floating,
    floatCentered,
  };
}

function panelFact({ anchorIndex, left = 0, width = 3000, height = 6000, verticalRelativeFrom = "page" }) {
  return {
    anchorIndex,
    behindDoc: true,
    widthTwips: width,
    heightTwips: height,
    leftTwips: left,
    horizontalRelativeFrom: "column",
    verticalRelativeFrom,
  };
}

function facts({ tables, drawings = [] }) {
  return { bodyWidthTwips: BODY_WIDTH, tables, drawings };
}

/** What the engine leaves behind: the planned delta folded onto the facts. */
function normalized(input, edits) {
  const byTable = new Map(edits.map((edit) => [edit.tableIndex, edit]));
  return facts({
    drawings: input.drawings,
    tables: input.tables.map((table, index) => {
      const edit = byTable.get(index);
      if (!edit) return table;
      const columns = edit.columnWidthsTwips ?? table.columnWidthsTwips;
      return {
        ...table,
        indentTwips: edit.indentTwips ?? table.indentTwips,
        columnWidthsTwips: [...columns],
        gridSumTwips: columns.reduce((sum, width) => sum + width, 0),
        widthTwips: edit.widthTwips ?? table.widthTwips,
        justify: edit.justify ?? table.justify,
        hasFixedLayout: edit.fixedLayout || table.hasFixedLayout,
        floating: edit.unfloat ? false : table.floating,
      };
    }),
  });
}

function planTwice(input) {
  const first = planLayoutEdits(input);
  const after = normalized(input, first.edits);
  return { after, second: planLayoutEdits(after) };
}

function geometry(factsInput) {
  return factsInput.tables.map((table) => ({
    indent: table.indentTwips,
    gridSum: table.gridSumTwips,
    width: table.widthTwips,
    floating: table.floating,
  }));
}

const SIDE_PANEL = panelFact({ anchorIndex: 0 });
const SIDE_TABLE = tableFact({ bodyIndex: 1, indent: 500, columns: [3000, 2000] });

test("a panel pinned to the page moves the narrow table that starts under it", () => {
  const input = facts({ tables: [SIDE_TABLE], drawings: [SIDE_PANEL] });
  const { after, second } = planTwice(input);
  // Cleared past the panel's right edge (3000) plus the standing gap.
  assert.deepEqual(geometry(after), [{ indent: 3120, gridSum: 5000, width: 5000, floating: false }]);
  assert.deepEqual(second.edits, []);
});

test("a graphic anchored to a paragraph is not a panel: the following table stays put", () => {
  const input = facts({
    tables: [SIDE_TABLE],
    drawings: [{ ...SIDE_PANEL, verticalRelativeFrom: "paragraph" }],
  });
  const { after, second } = planTwice(input);
  assert.deepEqual(geometry(after), [{ indent: 500, gridSum: 5000, width: 5000, floating: false }]);
  assert.deepEqual(second.edits, []);
});

test("a grid authored to span the text body is never moved beside a panel", () => {
  const input = facts({
    tables: [tableFact({ bodyIndex: 1, indent: 80, columns: [6000, 4700] })],
    drawings: [SIDE_PANEL],
  });
  const { after } = planTwice(input);
  assert.deepEqual(geometry(after), [{ indent: 80, gridSum: 10700, width: 10700, floating: false }]);
});

test("a table already clear of the panel is left alone", () => {
  const input = facts({
    tables: [tableFact({ bodyIndex: 1, indent: 3200, columns: [3000, 2000] })],
    drawings: [SIDE_PANEL],
  });
  const { after, second } = planTwice(input);
  assert.deepEqual(geometry(after), [{ indent: 3200, gridSum: 5000, width: 5000, floating: false }]);
  assert.deepEqual(second.edits, []);
});

test("only the flow table that follows the panel is a candidate", () => {
  const input = facts({
    tables: [
      tableFact({ bodyIndex: 1, indent: 3200, columns: [3000, 2000] }),
      tableFact({ bodyIndex: 2, indent: 500, columns: [3000, 2000] }),
    ],
    drawings: [SIDE_PANEL],
  });
  const { after } = planTwice(input);
  assert.deepEqual(geometry(after), [
    { indent: 3200, gridSum: 5000, width: 5000, floating: false },
    { indent: 500, gridSum: 5000, width: 5000, floating: false },
  ]);
});

test("moving a table leaves no room beside the panel, so it stays put", () => {
  const input = facts({
    tables: [tableFact({ bodyIndex: 1, indent: 0, columns: [4000, 3000] })],
    drawings: [panelFact({ anchorIndex: 0, left: 0, width: 16000 })],
  });
  const { after } = planTwice(input);
  assert.deepEqual(geometry(after), [{ indent: 0, gridSum: 7000, width: 7000, floating: false }]);
});

test("a floating table retains its authored wrapping while its width is normalized", () => {
  const input = facts({
    tables: [tableFact({ bodyIndex: 0, indent: 100, columns: [2400, 2400], floating: true })],
  });
  const { after, second } = planTwice(input);
  assert.deepEqual(geometry(after), [{ indent: 100, gridSum: 4800, width: 4800, floating: true }]);
  assert.deepEqual(second.edits, []);
});

test("a centered float retains its anchor instead of replacing it with justification", () => {
  const input = facts({
    tables: [
      tableFact({ bodyIndex: 0, columns: [2400, 2400], floating: true, floatCentered: true }),
    ],
  });
  const edits = planLayoutEdits(input).edits;
  assert.deepEqual(edits, [
    { tableIndex: 0, fixedLayout: true, widthTwips: 4800 },
  ]);
});

test("a floating table beside a drawing is not shifted using inline-table indentation", () => {
  const input = facts({
    tables: [tableFact({ bodyIndex: 1, indent: 500, columns: [3000, 2000], floating: true, fixedLayout: true })],
    drawings: [SIDE_PANEL],
  });
  const result = planLayoutEdits(input);
  assert.deepEqual(result.edits, []);
  assert.equal(result.report.needsAutoFix, false);
});

test("an oversized floating table is resized without dropping its anchor", () => {
  const input = facts({
    tables: [tableFact({ bodyIndex: 0, indent: 200, columns: [8000, 6000], width: 14000, floating: true })],
  });
  const { after, second } = planTwice(input);
  assert.deepEqual(after.tables[0].columnWidthsTwips, [6057, 4543]);
  assert.equal(after.tables[0].floating, true);
  assert.deepEqual(second.edits, []);
});

test("a grid wider than the text body is scaled down to fit", () => {
  const input = facts({
    tables: [tableFact({ bodyIndex: 0, indent: 200, columns: [8000, 6000], width: 14000 })],
  });
  const { after, second } = planTwice(input);
  assert.deepEqual(after.tables[0].columnWidthsTwips, [6057, 4543]);
  assert.deepEqual(geometry(after), [
    { indent: 200, gridSum: 10600, width: 10600, floating: false },
  ]);
  assert.deepEqual(second.edits, []);
});

test("an autofit table gets the fixed layout and width its grid already implies", () => {
  const input = facts({
    tables: [tableFact({ bodyIndex: 0, columns: [3000, 2000], width: 0, widthType: "auto" })],
  });
  const { after, second } = planTwice(input);
  assert.deepEqual(geometry(after), [{ indent: 0, gridSum: 5000, width: 5000, floating: false }]);
  assert.deepEqual(second.edits, []);
});

test("a table that already satisfies both layers produces no edits", () => {
  const input = facts({
    tables: [
      tableFact({ bodyIndex: 0, indent: 3120, columns: [3000, 2000], fixedLayout: true }),
    ],
    drawings: [SIDE_PANEL],
  });
  assert.deepEqual(planLayoutEdits(input).edits, []);
});
