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
    doc: { CreateNumbering: () => ({ GetLevel: () => ({ SetStart() {}, SetCustomType() {}, GetTextPr: () => ({ SetFontFamily() {} }) }) }) },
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

test("outline export explicitly configures decimal markers and only outline ancestors", () => {
  const { parseHtmlToParagraphs } = require("../src/modules/templates/builder/html-parse");
  const cases = [
    { html: '<ol data-list-style="outline" start="2"><li><p>Parent</p><ol data-list-style="outline" data-list-trailing-dot="false"><li><p>Child</p></li></ol></li></ol>', expected: [["decimal", "%1.", 2], ["decimal", "2.%2", 1]] },
    { html: '<ol data-list-style="alpha-upper"><li><p>Heading</p><ol data-list-style="outline"><li><p>Tool</p></li><li><p>Next tool</p></li></ol></li></ol>', expected: [["upperLetter", "%1.", 1], ["decimal", "%2.", 1], ["decimal", "%2.", 2]] },
    { html: '<ol data-list-style="outline" start="3"><li><p>Parent</p><ol data-list-style="outline"><li><p>Child</p><ol data-list-style="outline"><li><p>Grandchild</p></li></ol></li></ol></li></ol>', expected: [["decimal", "%1.", 3], ["decimal", "3.%2.", 1], ["decimal", "3.1.%3.", 1]] },
    { html: '<ol data-list-style="alpha-upper"><li><p>Heading</p><ol data-list-style="decimal"><li><p>Tool</p></li></ol></li></ol>', expected: [["upperLetter", "%1.", 1], ["decimal", "%2.", 1]] },
  ];
  for (const { html, expected } of cases) {
    const applied = [];
    let marker;
    const context = vm.createContext({
      normalizeJustification() {},
      makeTextRun: (run) => run,
      doc: { CreateNumbering: () => ({ GetLevel: () => ({
        SetCustomType(format, token) { marker = [format, token]; },
        SetStart(start) { applied.push([...marker, start]); },
        GetTextPr: () => ({ SetFontFamily() {} }),
      }) }) },
    });
    vm.runInContext(paragraphFunction, context);
    for (const paragraph of parseHtmlToParagraphs(html)) {
      const tabs = [];
      context.fillParagraph({ SetIndLeft() {}, SetIndFirstLine() {}, SetNumbering() {}, SetSpacingBefore() {}, SetSpacingAfter() {}, AddElement() {}, SetTabs(positions, alignments) { tabs.push([Array.from(positions), Array.from(alignments)]); } }, paragraph, "Arial", false);
      assert.deepEqual(tabs, [[[paragraph.indentLeft], ["left"]]]);
    }
    assert.deepEqual(applied, expected);
  }
});
