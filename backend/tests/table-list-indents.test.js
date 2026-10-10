"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  parseHtmlToParagraphs,
  scaleIndentsForTableCells,
} = require("../src/modules/templates/builder/html-parse");

test("table list markers align to the cell edge and nested levels stay compact", () => {
  const paragraphs = parseHtmlToParagraphs(
    '<ol><li>Parent<ol><li>Child</li></ol></li><li>Next parent</li></ol>'
  );

  scaleIndentsForTableCells(paragraphs);

  assert.deepEqual(paragraphs.map(({ list, indentLeft, hangIndent }) => ({
    level: list.level,
    indentLeft,
    hangIndent,
  })), [
    { level: 0, indentLeft: 360, hangIndent: 360 },
    { level: 1, indentLeft: 720, hangIndent: 360 },
    { level: 0, indentLeft: 360, hangIndent: 360 },
  ]);
});
