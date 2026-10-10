"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { parseHtmlToParagraphs } = require("../src/modules/templates/builder/html-parse");

test("synthetic list indentation ignores plain numeric syllabus values", () => {
  const paragraphs = parseHtmlToParagraphs(
    "<p>6 Hours</p><p>4 - Quality Education</p>"
  );

  assert.deepEqual(paragraphs.map(({ runs, indentLeft, hangIndent }) => ({
    text: runs.map((run) => run.text || "").join(""),
    indentLeft,
    hangIndent,
  })), [
    { text: "6 Hours", indentLeft: 0, hangIndent: undefined },
    { text: "4 - Quality Education", indentLeft: 0, hangIndent: undefined },
  ]);
});

test("synthetic list indentation remains for punctuated and outline markers", () => {
  const paragraphs = parseHtmlToParagraphs(
    "<p>1. Item</p><p>1.1 Nested item</p><p>2) Next item</p>"
  );

  assert.deepEqual(paragraphs.map(({ indentLeft, hangIndent }) => ({
    indentLeft,
    hangIndent,
  })), [
    { indentLeft: 1440, hangIndent: 360 },
    { indentLeft: 2160, hangIndent: 360 },
    { indentLeft: 1440, hangIndent: 360 },
  ]);
});
