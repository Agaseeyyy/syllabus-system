"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { renderListParagraphs } = require("../src/modules/syllabus/import/list-format");
const { sanitizeMapped } = require("../src/modules/syllabus/import/mapper");
const { parseHtmlToParagraphs, scaleIndentsForTableCells } = require("../src/modules/templates/builder/html-parse");
const { toSemanticStructure } = require("../src/modules/templates/docx/native-document-adapter");

test("numbering indentation is inherited and direct paragraph indentation takes precedence", () => {
  const structure = toSemanticStructure({
    paraPr: { ind: { left: 0, firstLine: 0 } },
    content: [null, 993].map((left) => ({
      type: "paragraph",
      pPr: { numPr: { numId: "1", ilvl: 0 }, ...(left === null ? {} : { ind: { left } }) },
      content: [{ type: "run", content: ["Tools"] }],
    })),
    numbering: {
      num: { "1": { abstractNumId: "1" } },
      abstractNum: { "1": { lvl: [{ ilvl: 0, numFmt: { val: "upperLetter" }, lvlText: "%1.", pPr: { ind: { left: 1440, firstLine: -360 } } }] } },
    },
  });
  assert.deepEqual(structure.sections.map(({ list }) => [list.indentLeft, list.hanging]), [[72, 18], [49.65, 18]]);
});

test("separate source lists retain positions, styles and restarts through sanitization and export", async () => {
  const paragraphs = [
    { text: "Tools", list: { kind: "ordered", style: "alpha-upper", level: 0, start: 1, indentLeft: 49.65, hanging: 18 } },
    { text: "Tool", list: { kind: "ordered", style: "decimal", level: 0, start: 1, indentLeft: 70.9, hanging: 18 } },
    { text: "Resources", list: { kind: "ordered", style: "alpha-upper", level: 0, start: 2, indentLeft: 49.65, hanging: 18 } },
    { text: "Reference", list: { kind: "ordered", style: "decimal", level: 0, start: 1, indentLeft: 90, hanging: 18 } },
  ];
  const html = renderListParagraphs(paragraphs, ({ text }) => `<p>${text}</p>`);
  const { resources } = await sanitizeMapped({ resources: html }, { variables: [{ name: "resources", isEditable: true }] });
  const blocks = parseHtmlToParagraphs(resources);
  assert.deepEqual(blocks.map(({ indentLeft, hangIndent, list }) => [indentLeft, hangIndent, list.style, list.start]), [
    [993, 360, "alpha-upper", 1], [1418, 360, "decimal", 1], [993, 360, "alpha-upper", 2], [1800, 360, "decimal", 1],
  ]);
  assert.match(resources, /--list-indent:70.9pt/);
  assert.deepEqual(scaleIndentsForTableCells(structuredClone(blocks)), blocks);
});

test("nested source geometry uses relative HTML offsets and absolute export indentation", () => {
  const html = renderListParagraphs([
    { list: { kind: "ordered", level: 0, start: 1, indentLeft: 36, hanging: 18 } },
    { list: { kind: "ordered", level: 1, start: 1, indentLeft: 72, hanging: 18 } },
  ], () => "<p>Item</p>");
  assert.deepEqual(parseHtmlToParagraphs(html).map(({ indentLeft }) => indentLeft), [720, 1440]);
});

test("lists without source geometry retain existing defaults", () => {
  const html = renderListParagraphs([{ list: { kind: "ordered", level: 0, start: 1 } }], () => "<p>Item</p>");
  assert.doesNotMatch(html, /data-list-indent/);
  const blocks = parseHtmlToParagraphs(html);
  assert.equal(blocks[0].indentLeft, 1440);
  assert.equal(blocks[0].hangIndent, 360);
  assert.equal(scaleIndentsForTableCells(blocks)[0].indentLeft, 180);
});

test("invalid imported list spacing is discarded", async () => {
  const { resources } = await sanitizeMapped({ resources: '<ol data-list-indent="Infinity" data-list-hanging="-18" style="--list-indent:url(evil)"><li>Item</li></ol>' }, { variables: [{ name: "resources", isEditable: true }] });
  assert.doesNotMatch(resources, /data-list-indent|data-list-hanging|--list-indent/);
});

test("source outline punctuation survives import sanitization", async () => {
  const html = renderListParagraphs([{ text: "Child", list: { kind: "ordered", style: "outline", level: 1, start: 1, indentLeft: 72, hanging: 18, trailingDot: false } }], ({ text }) => `<p>${text}</p>`);
  const { resources } = await sanitizeMapped({ resources: html }, { variables: [{ name: "resources", isEditable: true }] });
  assert.match(resources, /data-list-trailing-dot="false"/);
  assert.equal(parseHtmlToParagraphs(resources)[0].list.trailingDot, false);
});
