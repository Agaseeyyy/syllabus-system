"use strict";

// The editor's page-break marker (<div data-page-break>) inside an inline
// slot cannot become an inline run — Word and x2t ignore a break inside a
// table cell. parseHtmlToRuns emits a { pageBreak: true } pseudo-run;
// buildFillArgument strips it and raises pageBreakAfter so the fill script
// inserts a body-level break below the slot's host. These tests cover the
// two pure-Node halves; the runtime insertion is verified by an export run.
// Run: node --test tests/inline-page-break.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const AdmZip = require("adm-zip");

const { parseHtmlToRuns } = require("../src/modules/templates/builder/html-parse");
const {
  buildFillArgument,
  buildDocumentWithDocbuilder,
} = require("../src/modules/templates/builder/docbuilder");

const MARKER = '<div data-page-break="true" class="tiptap-page-break"></div>';

test("parseHtmlToRuns emits a pageBreak pseudo-run between text, no stray newline", () => {
  const runs = parseHtmlToRuns(`Intro${MARKER}More`);

  assert.equal(runs.length, 3);
  assert.equal(runs[0].text, "Intro");
  assert.equal(runs[1].pageBreak, true);
  assert.equal(runs[1].text, undefined);
  assert.equal(runs[2].text, "More");
  // The marker frame must not also emit its empty-block boundary break.
  assert.equal(runs.some((r) => r.text === "\n"), false);
});

test("parseHtmlToRuns on a marker-only value returns just the pseudo-run", () => {
  const runs = parseHtmlToRuns(MARKER);

  assert.deepEqual(runs, [{ pageBreak: true }]);
});

test("parseHtmlToRuns leaves marker-free values untouched", () => {
  const runs = parseHtmlToRuns("Plain description text");

  assert.equal(runs.length, 1);
  assert.equal(runs[0].text, "Plain description text");
  assert.equal(runs.some((r) => r.pageBreak), false);
});

test("buildFillArgument strips the pseudo-run and raises pageBreakAfter on the inline scalar", () => {
  const options = {
    slots: {
      scalars: [{ name: "course_desc", tag: "s__course_desc", type: "inlineText" }],
      loops: [],
    },
    data: { course_desc: `Intro${MARKER}More` },
    defaultFontFamily: "Arial",
  };

  const argument = buildFillArgument("/tmp/compiled.docx", "/tmp/filled.docx", options);
  const scalar = argument.scalars.find((s) => s.tag === "s__course_desc");

  assert.equal(scalar.kind, "inline");
  assert.equal(scalar.pageBreakAfter, true);
  assert.equal(scalar.runs.some((r) => r.pageBreak === true), false);
  assert.deepEqual(scalar.runs.map((r) => r.text), ["Intro", "More"]);
});

test("buildFillArgument omits pageBreakAfter when the value carries no marker", () => {
  const options = {
    slots: {
      scalars: [{ name: "course_desc", tag: "s__course_desc", type: "inlineText" }],
      loops: [],
    },
    data: { course_desc: "No marker here" },
    defaultFontFamily: "Arial",
  };

  const argument = buildFillArgument("/tmp/compiled.docx", "/tmp/filled.docx", options);
  const scalar = argument.scalars.find((s) => s.tag === "s__course_desc");

  assert.equal(Object.prototype.hasOwnProperty.call(scalar, "pageBreakAfter"), false);
  assert.deepEqual(scalar.runs.map((r) => r.text), ["No marker here"]);
});

// A `<w:br w:type="page"/>` sitting outside every `<w:tbl>` (its prefix has an
// equal count of table open/close tags) is a body-level break, not one trapped
// in a cell. Returns true if such a break appears after the anchor text.
function hasBodyLevelPageBreakAfter(xml, anchor) {
  const from = xml.indexOf(anchor);
  if (from < 0) return false;
  const re = /<w:br\b[^>]*w:type="page"[^>]*\/?>/g;
  re.lastIndex = from;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const before = xml.slice(0, m.index);
    const opens = (before.match(/<w:tbl>/g) || []).length;
    const closes = (before.match(/<\/w:tbl>/g) || []).length;
    if (opens === closes) return true;
  }
  return false;
}

test("end-to-end: inline slot inside a table with the marker gets a body-level break below the table via ONLYOFFICE", async () => {
  const compiledPath = "/tmp/test-e2e-capstone-compiled.docx";
  if (!fs.existsSync(compiledPath)) return;
  const manifest = JSON.parse(
    new AdmZip(compiledPath).readAsText("customXml/syllabus-slots.json"),
  );
  // course_code is the inline slot nested in the course-info layout table —
  // the exact case where a cell-internal break is ignored by Word and x2t.
  const fillOptions = { slots: manifest.slots };
  const outline = [{ week: "Week 1", course_content: "Intro" }];

  const withMarker = await buildDocumentWithDocbuilder(
    compiledPath,
    { course_title: "E2E Inline Break", course_code: `CS-500${MARKER}`, course_outline_and_timeframe: outline },
    fillOptions,
  );
  const xmlMarker = new AdmZip(withMarker.buffer).readAsText("word/document.xml");
  assert.ok(xmlMarker.includes("CS-500"), "slot text still filled");
  assert.ok(
    hasBodyLevelPageBreakAfter(xmlMarker, "CS-500"),
    "marker yields a body-level page break inserted below the hosting table",
  );

  // Baseline: the same fill without the marker must not gain a break below the
  // table, proving the delta is caused by the marker (not a pre-existing break).
  const plain = await buildDocumentWithDocbuilder(
    compiledPath,
    { course_title: "E2E Inline Break", course_code: "CS-500", course_outline_and_timeframe: outline },
    fillOptions,
  );
  const xmlPlain = new AdmZip(plain.buffer).readAsText("word/document.xml");
  assert.equal(
    hasBodyLevelPageBreakAfter(xmlPlain, "CS-500"),
    false,
    "without the marker there is no break below the table",
  );
});
