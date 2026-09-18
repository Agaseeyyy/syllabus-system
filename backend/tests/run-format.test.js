"use strict";

// runsToHtml unit tests + round trip through parseHtmlToRuns.
// Run: node --test tests/run-format.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const { runsToHtml, alignToCss } = require(
  path.resolve(__dirname, "..", "src", "modules", "templates", "docx", "run-format-html.js"),
);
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
