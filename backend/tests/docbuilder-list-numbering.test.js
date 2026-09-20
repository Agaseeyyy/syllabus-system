"use strict";

// A variable that swallows several authored paragraphs must not keep the survivor's
// list marker: it numbered items the write deletes. Run:
// node --test tests/docbuilder-list-numbering.test.js

const test = require("node:test");
const assert = require("node:assert/strict");

const { buildDocbuilderScript } = require("../src/modules/templates/builder/docbuilder");

const RUNTIME_HELPER = "function replaceListParagraphWithPlain(p)";
const CALL_SITE = "p = replaceListParagraphWithPlain(p) || p;";

function scriptFor(paragraphVariables) {
  return buildDocbuilderScript("/tmp/template.docx", "/tmp/out.docx", { paragraphVariables });
}

test("the numbering swap is emitted for a collapsed paragraph range", () => {
  const script = scriptFor([
    { paragraphIndex: 35, endParagraphIndex: 47, paragraphs: [{ runs: [{ text: "value" }] }] },
  ]);
  assert.ok(script.includes(RUNTIME_HELPER), "runtime helper must ship with the script");
  assert.equal(script.split(CALL_SITE).length - 1, 1);
});

test("a single-paragraph variable keeps its authored list marker", () => {
  const script = scriptFor([
    { paragraphIndex: 33, paragraphs: [{ runs: [{ text: "value" }] }] },
    { paragraphIndex: 34, endParagraphIndex: 34, paragraphs: [{ runs: [{ text: "value" }] }] },
  ]);
  assert.ok(script.includes(RUNTIME_HELPER));
  assert.ok(!script.includes(CALL_SITE), "no range is collapsed here");
});
