"use strict";

// runsToHtml unit tests + round trip through parseHtmlToRuns.
// Run: node --test tests/run-format.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const { runsToHtml, alignToCss, paragraphsToHtml } = require(
  path.resolve(__dirname, "..", "src", "modules", "templates", "docx", "run-format-html.js"),
);

test("matching typed outline children become editable nested lists without mutating source", () => {
  const { parseHtmlToParagraphs } = require("../src/modules/templates/builder/html-parse");
  const paragraphs = [
    { runs: [{ text: "7. Parent" }], list: { id: "7", kind: "ordered", style: "decimal", level: 0, start: 7, markerLength: 3, indentLeft: 72, hanging: 18 } },
    { indLeft: 99, runs: [{ text: "7." }, { text: "1. First", bold: true }] },
    { indLeft: 99, runs: [{ text: "7.2. Second" }] },
    { runs: [{ text: "8. Next" }], list: { id: "7", kind: "ordered", style: "decimal", level: 0, start: 8, markerLength: 3, indentLeft: 72, hanging: 18 } },
  ];
  const original = JSON.stringify(paragraphs);
  const html = paragraphsToHtml(paragraphs);
  assert.equal(JSON.stringify(paragraphs), original);
  assert.equal((html.match(/data-list-style="outline"/g) ?? []).length, 2);
  assert.match(html, /<strong>First<\/strong>/);
  const blocks = parseHtmlToParagraphs(html);
  assert.deepEqual(blocks.map(block => block.runs.map(run => run.text).join("")), ["7. Parent", "7.1. First", "7.2. Second", "8. Next"]);
});

test("typed child inference leaves isolated, unrelated and nonconsecutive numbers untouched", () => {
  const parent = { runs: [{ text: "7. Parent" }], list: { id: "7", kind: "ordered", style: "decimal", level: 0, start: 7, markerLength: 3 } };
  for (const texts of [["7.1. Alone"], ["8.1. Other", "8.2. Other"], ["7.1. First", "7.3. Gap"], ["3.14 is pi", "3.15 is not"]]) {
    const html = paragraphsToHtml([parent, ...texts.map(text => ({ runs: [{ text }] }))]);
    assert.doesNotMatch(html, /data-list-style="outline"/);
    for (const text of texts) assert.ok(html.includes(text));
  }
});

test("fresh template nested lists retain relative HTML spacing and absolute export spacing", () => {
  const { parseHtmlToParagraphs } = require("../src/modules/templates/builder/html-parse");
  const paragraphs = [
    { runs: [{ text: "1. Parent" }], list: { id: "1", kind: "ordered", style: "decimal", level: 0, start: 1, markerLength: 3, indentLeft: 54, hanging: 18 } },
    { runs: [{ text: "1.1 Child" }], list: { id: "1", kind: "ordered", style: "outline", level: 1, start: 1, markerLength: 4, indentLeft: 72, hanging: 18, trailingDot: false } },
    { runs: [{ text: "1.1.1. Grandchild" }], list: { id: "1", kind: "ordered", style: "outline", level: 2, start: 1, markerLength: 7, indentLeft: 90, hanging: 12 } },
    { runs: [{ text: "2. Parent" }], list: { id: "1", kind: "ordered", style: "decimal", level: 0, start: 2, markerLength: 3, indentLeft: 54, hanging: 18 } },
  ];
  const html = paragraphsToHtml(paragraphs);
  assert.match(html, /data-list-indent="54" data-list-hanging="18"/);
  assert.match(html, /data-list-trailing-dot="false"/);
  assert.match(html, /data-list-indent="18" data-list-hanging="12"/);
  assert.deepEqual(parseHtmlToParagraphs(html).map(block => [block.indentLeft, block.hangIndent]), [[1080, 360], [1440, 360], [1800, 240], [1080, 360]]);
});

test("native outline punctuation survives fresh analysis and export parsing", () => {
  const { toSemanticStructure } = require("../src/modules/templates/docx/native-document-adapter");
  const { parseHtmlToParagraphs } = require("../src/modules/templates/builder/html-parse");
  const { sections } = toSemanticStructure({
    content: [0, 1].map((level) => ({ type: "paragraph", pPr: { numPr: { numId: "1", ilvl: level } }, content: [{ type: "run", content: [level ? "Child" : "Parent"] }] })),
    numbering: {
      num: { "1": { abstractNumId: "1" } },
      abstractNum: { "1": { lvl: [
        { ilvl: 0, start: 2, numFmt: { val: "decimal" }, lvlText: "%1.", pPr: { ind: { left: 1080, firstLine: -360 } } },
        { ilvl: 1, start: 1, numFmt: { val: "decimal" }, lvlText: "%1.%2", pPr: { ind: { left: 1440, firstLine: -360 } } },
      ] } },
    },
  });
  assert.equal(sections[1].list.trailingDot, false);
  const blocks = parseHtmlToParagraphs(paragraphsToHtml(sections));
  assert.equal(blocks[1].list.trailingDot, false);
  assert.equal(blocks[1].indentLeft, 1440);
  assert.equal(blocks[1].hangIndent, 360);
  assert.match(blocks[1].runs[0].text, /^2\.1 Child/);
});

test("template list spacing changes retain numbering restarts without changing unannotated lists", () => {
  const paragraphs = [36, 54].map((indentLeft, index) => ({ runs: [{ text: `${index + 1}. Item` }], list: { id: "1", kind: "ordered", style: "decimal", level: 0, start: index + 1, markerLength: 3, indentLeft, hanging: 18 } }));
  const html = paragraphsToHtml(paragraphs);
  assert.match(html, /start="2"/);
  assert.equal((html.match(/data-list-indent=/g) || []).length, 2);
  assert.equal(paragraphsToHtml([{ runs: [{ text: "1. Item" }], list: { id: "1", kind: "ordered", level: 0, start: 1, markerLength: 3 } }]), '<ol data-list-style="decimal" class="list-style-decimal"><li>Item</li></ol>');
});
const { parseHtmlToRuns } = require(
  path.resolve(__dirname, "..", "src", "modules", "templates", "builder", "html-parse.js"),
);

// Input runs use vertAlign ("superscript"), parser output uses booleans.
function toVertAlign(run) {
  if (run.vertAlign) return run.vertAlign;
  if (run.superscript) return "superscript";
  if (run.subscript) return "subscript";
  return undefined;
}

function roundTrip(runs) {
  return parseHtmlToRuns(runsToHtml(runs)).map((r) => ({
    text: r.text,
    bold: Boolean(r.bold),
    italic: Boolean(r.italic),
    underline: Boolean(r.underline),
    strikeout: Boolean(r.strikeout),
    vertAlign: toVertAlign(r),
  }));
}

function normalized(runs) {
  return runs.map((r) => ({
    text: r.text,
    bold: Boolean(r.bold),
    italic: Boolean(r.italic),
    underline: Boolean(r.underline),
    strikeout: Boolean(r.strikeout),
    vertAlign: toVertAlign(r),
  }));
}

// 1. bold-only run
test("bold-only run wraps text in <strong>", () => {
  assert.equal(runsToHtml([{ text: "PO1:", bold: true }]), "<strong>PO1:</strong>");
});

// 2. multi-run PO line
test("multi-run PO line keeps runs separate", () => {
  const runs = [{ text: "PO1:", bold: true }, { text: " Understand best practices" }];
  assert.equal(runsToHtml(runs), "<strong>PO1:</strong> Understand best practices");
});

// 3. superscript
test("superscript run wraps text in <sup>", () => {
  const runs = [{ text: "1" }, { text: "st", vertAlign: "superscript" }];
  assert.equal(runsToHtml(runs), "1<sup>st</sup>");
});

test("subscript run wraps text in <sub>", () => {
  assert.equal(runsToHtml([{ text: "H", }, { text: "2", vertAlign: "subscript" }]), "H<sub>2</sub>");
});

// 4. align
test("align both wraps in a justified paragraph", () => {
  const html = runsToHtml([{ text: "body", }], { align: "both" });
  assert.equal(html, '<p style="text-align:justify">body</p>');
});

test("align center/right/left map to their css value", () => {
  assert.equal(runsToHtml([{ text: "x", }], { align: "center" }), '<p style="text-align:center">x</p>');
  assert.equal(runsToHtml([{ text: "x", }], { align: "right" }), '<p style="text-align:right">x</p>');
  assert.equal(runsToHtml([{ text: "x", }], { align: "left" }), '<p style="text-align:left">x</p>');
});

// 5. no align
test("empty or undefined align produces inline html with no wrapper", () => {
  assert.equal(runsToHtml([{ text: "x", }]), "x");
  assert.equal(runsToHtml([{ text: "x", }], { align: "" }), "x");
  assert.equal(runsToHtml([{ text: "x", }], { align: undefined }), "x");
  assert.equal(runsToHtml([{ text: "x", }], { align: "bogus" }), "x");
  assert.equal(runsToHtml([{ text: "x", }], {}), "x");
  assert.equal(runsToHtml([{ text: "x", }], { align: "both" }).includes("<p"), true);
});

// 6. escaping
test("run text escapes & < > \" '", () => {
  assert.equal(
    runsToHtml([{ text: `a & b < c > d " e ' f` }]),
    "a &amp; b &lt; c &gt; d &quot; e &#39; f",
  );
});

test("escaped text never emits &nbsp;", () => {
  const html = runsToHtml([{ text: "a b", }], { align: "both" });
  assert.equal(html.includes("&nbsp;"), false);
});

// 7. empty input
test("empty or whitespace-only input returns empty string", () => {
  assert.equal(runsToHtml([]), "");
  assert.equal(runsToHtml(undefined), "");
  assert.equal(runsToHtml(null), "");
  assert.equal(runsToHtml([{ text: "   ", }]), "");
  assert.equal(runsToHtml([{ text: "" }, { text: "" }]), "");
  assert.equal(runsToHtml([], { align: "both" }), "");
});

test("a run with empty text contributes nothing", () => {
  assert.equal(runsToHtml([{ text: "", bold: true }, { text: "ok", }]), "ok");
});

// 8. round trip
test("round trip: bold PO line through parseHtmlToRuns", () => {
  const runs = [{ text: "PO1:", bold: true }, { text: " Understand best practices" }];
  assert.deepEqual(roundTrip(runs), normalized(runs));
});

test("round trip: all six marks at once", () => {
  const runs = [
    { text: "biu", bold: true, italic: true, underline: true },
    { text: "s", strikeout: true },
    { text: "sup", vertAlign: "superscript" },
    { text: "sub", vertAlign: "subscript" },
    { text: "plain" },
  ];
  assert.deepEqual(roundTrip(runs), normalized(runs));
});

test("round trip: escaped characters decode back to the original text", () => {
  const runs = [{ text: `x & < > " ' y`, bold: true }];
  assert.deepEqual(roundTrip(runs), normalized(runs));
});

test("round trip: whitespace-only spacing between runs survives", () => {
  const runs = [{ text: "a", bold: true }, { text: "   " }, { text: "b", italic: true }];
  assert.deepEqual(roundTrip(runs), normalized(runs));
});

// 9. combined marks + nesting order
test("bold + italic + underline on one run nest as strong > em > u", () => {
  assert.equal(
    runsToHtml([{ text: "x", bold: true, italic: true, underline: true }]),
    "<strong><em><u>x</u></em></strong>",
  );
});

test("every flag is represented in the nesting order strong > em > u > s > sup > sub", () => {
  const run = {
    text: "x",
    bold: true,
    italic: true,
    underline: true,
    strikeout: true,
    vertAlign: "superscript",
  };
  assert.equal(
    runsToHtml([run]),
    "<strong><em><u><s><sup>x</sup></s></u></em></strong>",
  );
});

test("alignToCss maps docx justification values and rejects unknown ones", () => {
  assert.equal(alignToCss("both"), "justify");
  assert.equal(alignToCss("center"), "center");
  assert.equal(alignToCss("right"), "right");
  assert.equal(alignToCss("left"), "left");
  assert.equal(alignToCss(""), null);
  assert.equal(alignToCss(undefined), null);
  assert.equal(alignToCss("justify"), null);
});
