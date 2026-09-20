"use strict";

// Layer 2 sidebar guards: which tall graphic may move a table, and which table may be moved.
// Run: node --test tests/docx-normalizer.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const AdmZip = require("adm-zip");

const {
  normalizeDocxBuffer,
  analyzeDocxLayout,
} = require("../src/modules/templates/docx/docx-normalizer");

const TWIP = 635;
// pgSz 12240 with the parser's 720/720 margin assumption -> 10800 twips of text body.
const BODY_WIDTH = 10800;

function tableFragment({ indent, columns, text }) {
  const grid = columns.map((w) => `<w:gridCol w:w="${w}"/>`).join("");
  return [
    "<w:tbl><w:tblPr><w:tblW w:w=\"0\" w:type=\"auto\"/>",
    `<w:tblInd w:w="${indent}" w:type="dxa"/></w:tblPr>`,
    `<w:tblGrid>${grid}</w:tblGrid>`,
    `<w:tr><w:tc><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:tc></w:tr>`,
    "</w:tbl>",
  ].join("");
}

function graphicFragment({ relativeFrom, widthTwips, heightTwips }) {
  return [
    '<w:p><w:r><w:drawing><wp:anchor behindDoc="1" layoutInCell="1" allowOverlap="1">',
    `<wp:extent cx="${widthTwips * TWIP}" cy="${heightTwips * TWIP}"/>`,
    '<wp:positionH relativeFrom="column"><wp:posOffset>0</wp:posOffset></wp:positionH>',
    `<wp:positionV relativeFrom="${relativeFrom}"><wp:posOffset>0</wp:posOffset></wp:positionV>`,
    '<wp:wrapTight wrapText="bothSides"/></wp:anchor></w:r></w:p>',
  ].join("");
}

function documentFragment({ graphic, tables }) {
  return [
    '<w:document xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>',
    graphic ? graphicFragment(graphic) : "",
    ...tables.map((table) => tableFragment(table)),
    `<w:p><w:pPr><w:sectPr><w:pgSz w:w="${BODY_WIDTH + 1440}" w:h="15840"/>`,
    '<w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/>',
    "</w:sectPr></w:pPr></w:p></w:body></w:document>",
  ].join("");
}

function normalizedTables(input) {
  const zip = new AdmZip();
  zip.addFile("word/document.xml", Buffer.from(input, "utf8"));
  const { buffer, changed } = normalizeDocxBuffer(zip.toBuffer());
  const xml = new AdmZip(buffer).readAsText("word/document.xml");
  return {
    changed,
    tables: analyzeDocxLayout(xml).tables.map((table) => ({
      indent: table.indent,
      gridSum: table.gridSum,
      text: table.preview,
    })),
  };
}

const TALL_PANEL = { widthTwips: 3000, heightTwips: 6000 };
const SIDE_TABLE = { indent: 500, columns: [3000, 2000], text: "COURSE OUTCOMES" };

test("a panel pinned to the page moves the narrow table that starts under it", () => {
  const result = normalizedTables(
    documentFragment({ graphic: { ...TALL_PANEL, relativeFrom: "page" }, tables: [SIDE_TABLE] }),
  );
  // Cleared past the panel's right edge (3000) plus the standing gap.
  assert.deepEqual(result.tables, [{ indent: 3120, gridSum: 5000, text: "COURSE OUTCOMES" }]);
});

test("a graphic anchored to a paragraph is not a panel: the following table stays put", () => {
  const result = normalizedTables(
    documentFragment({ graphic: { ...TALL_PANEL, relativeFrom: "paragraph" }, tables: [SIDE_TABLE] }),
  );
  assert.deepEqual(result.tables, [{ indent: 500, gridSum: 5000, text: "COURSE OUTCOMES" }]);
});

test("a grid authored to span the text body is never moved beside a panel", () => {
  const result = normalizedTables(
    documentFragment({
      graphic: { ...TALL_PANEL, relativeFrom: "page" },
      tables: [{ indent: 80, columns: [6000, 4700], text: "INTENDED LEARNING OUTCOMES" }],
    }),
  );
  assert.deepEqual(result.tables, [
    { indent: 80, gridSum: 10700, text: "INTENDED LEARNING OUTCOMES" },
  ]);
});

test("a table already clear of the panel is left alone", () => {
  const result = normalizedTables(
    documentFragment({
      graphic: { ...TALL_PANEL, relativeFrom: "page" },
      tables: [{ ...SIDE_TABLE, indent: 3200 }],
    }),
  );
  assert.deepEqual(result.tables, [{ indent: 3200, gridSum: 5000, text: "COURSE OUTCOMES" }]);
});

test("only the flow table that follows the panel is a candidate", () => {
  const second = { ...SIDE_TABLE, text: "GRADING PERIOD" };
  const result = normalizedTables(
    documentFragment({
      graphic: { ...TALL_PANEL, relativeFrom: "page" },
      tables: [{ ...SIDE_TABLE, indent: 3200 }, second],
    }),
  );
  assert.deepEqual(result.tables, [
    { indent: 3200, gridSum: 5000, text: "COURSE OUTCOMES" },
    { indent: 500, gridSum: 5000, text: "GRADING PERIOD" },
  ]);
});
