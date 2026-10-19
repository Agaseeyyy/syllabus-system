const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "../src/modules/templates/builder/scripts/fill-document.script.js"), "utf8");
const paragraphFunction = script.slice(script.indexOf("function fillParagraph("), script.indexOf("function createRichTable("));

test("generated list paragraphs suppress inherited gaps and retain explicit user spacing", () => {
  const context = vm.createContext({
    normalizeJustification() {},
    doc: { CreateNumbering: () => ({ GetLevel: () => ({ SetStart() {}, SetCustomType() {} }) }) },
  });
  vm.runInContext(paragraphFunction, context);
  for (const spacing of [undefined, { before: 100, after: 160 }]) {
    const applied = {};
    const paragraph = { SetIndLeft() {}, SetIndFirstLine() {}, SetNumbering() {},
      SetSpacingBefore(value) { applied.before = value; }, SetSpacingAfter(value) { applied.after = value; } };
    context.fillParagraph(paragraph, { list: { kind: "ordered" }, spacing }, "Arial", false);
    assert.deepEqual(applied, spacing ?? { before: 0, after: 0 });
  }
  const ordinarySpacing = {};
  context.fillParagraph({ SetIndLeft() {}, SetIndFirstLine() {}, SetSpacingBefore(value) { ordinarySpacing.before = value; },
    SetSpacingAfter(value) { ordinarySpacing.after = value; } }, {}, "Arial", false);
  assert.deepEqual(ordinarySpacing, {}, "ordinary paragraphs keep the document's paragraph style");
});
