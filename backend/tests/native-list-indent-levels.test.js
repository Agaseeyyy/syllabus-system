"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { toSemanticStructure } = require("../src/modules/templates/docx/native-document-adapter");

function paragraph(text, leftIndent, numId = "1") {
  return {
    type: "paragraph",
    pPr: {
      numPr: { numId, ilvl: 0 },
      ...(leftIndent == null ? {} : { ind: { left: leftIndent } }),
    },
    content: [{ type: "run", content: [text] }],
  };
}

test("native list indentation preserves nested levels when numPr stays at level zero", () => {
  const document = {
    content: [{
      type: "table",
      tblGrid: [{ w: 5000 }],
      content: [{
        type: "tblRow",
        content: [{
          type: "tblCell",
          content: [
            paragraph("Parent"),
            paragraph("Child", 1449),
            paragraph("Grandchild", 2160),
            paragraph("Next parent"),
          ],
        }],
      }],
    }],
    numbering: {
      num: { "1": { abstractNumId: "1" } },
      abstractNum: { "1": { lvl: [
        { ilvl: 0, numFmt: { val: "bullet" }, lvlText: "•", pPr: { ind: { left: 720 } } },
        { ilvl: 1, numFmt: { val: "bullet" }, lvlText: "◦", pPr: { ind: { left: 1440 } } },
        { ilvl: 2, numFmt: { val: "bullet" }, lvlText: "▪", pPr: { ind: { left: 2160 } } },
      ] } },
    },
  };

  const table = toSemanticStructure(document).sections[0];
  const formats = table.cellFormats[0][0];
  const paragraphs = [formats, ...formats.extraParagraphs];

  assert.deepEqual(paragraphs.map(({ list }) => list.level), [0, 1, 2, 0]);
  assert.deepEqual(paragraphs.map(({ list }) => list.style), ["disc", "disc", "disc", "disc"]);
});

test("inferred numeric nesting keeps the source numbering format", () => {
  const document = {
    content: [{
      type: "table",
      tblGrid: [{ w: 5000 }],
      content: [{
        type: "tblRow",
        content: [{
          type: "tblCell",
          content: [paragraph("Parent", null, "2"), paragraph("Indented child", 1440, "2")],
        }],
      }],
    }],
    numbering: {
      num: { "2": { abstractNumId: "2" } },
      abstractNum: { "2": { lvl: [
        { ilvl: 0, numFmt: { val: "decimal" }, lvlText: "%1.", pPr: { ind: { left: 720 } } },
        { ilvl: 1, numFmt: { val: "lowerLetter" }, lvlText: "%2)", pPr: { ind: { left: 1440 } } },
      ] } },
    },
  };

  const table = toSemanticStructure(document).sections[0];
  const formats = table.cellFormats[0][0];
  const paragraphs = [formats, ...formats.extraParagraphs];

  assert.deepEqual(paragraphs.map(({ list }) => ({ level: list.level, format: list.format, start: list.start })), [
    { level: 0, format: "decimal", start: 1 },
    { level: 1, format: "decimal", start: 2 },
  ]);
});
