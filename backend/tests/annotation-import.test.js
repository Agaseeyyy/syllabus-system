const test = require("node:test");
const assert = require("node:assert/strict");

const { readAnnotationKeyFromHighlight } = require("@syllabus-system/shared");
const { toSemanticStructure } = require("../src/modules/templates/docx/native-document-adapter");
const { runsToHtml } = require("../src/modules/templates/docx/run-format-html");
const { buildImportSourceBlocks } = require("../src/modules/syllabus/import/extractor");

/** One highlighted run through the DOCX reader. */
function importRuns(rPr, text = "gendered") {
  const { sections } = toSemanticStructure({
    content: [{ type: "paragraph", content: [{ type: "run", rPr, content: [text] }] }],
  });
  return sections[0].runs;
}

test("only the three palette highlights map back to a dimension", () => {
  assert.equal(readAnnotationKeyFromHighlight("yellow"), "gad");
  assert.equal(readAnnotationKeyFromHighlight("green"), "ai");
  assert.equal(readAnnotationKeyFromHighlight("cyan"), "sdg");
  assert.equal(readAnnotationKeyFromHighlight(" YELLOW "), "gad", "word values are case-insensitive");
  for (const other of ["red", "magenta", "darkYellow", "darkCyan", "lightGray", "none", "", null, undefined, 1]) {
    assert.equal(readAnnotationKeyFromHighlight(other), null, `${JSON.stringify(other)} is not a dimension`);
  }
});

test("the DOCX reader carries the mapped highlight onto the run", () => {
  assert.equal(importRuns({ highlight: { val: "yellow" } })[0].annotation, "gad");
  assert.equal(importRuns({ highlight: { val: "green" } })[0].annotation, "ai");
  assert.equal(importRuns({ highlight: { val: "cyan" } })[0].annotation, "sdg");
  // Builder native JSON can also hand the value over as a bare string.
  assert.equal(importRuns({ highlight: "cyan" })[0].annotation, "sdg");
});

test("a configured custom dimension reads back from its palette highlight", () => {
  const dimensions = [
    { key: "sdg", color: "cyan" },
    { key: "gad", color: "yellow" },
    { key: "ai", color: "green" },
    { key: "dei", color: "magenta" },
  ];
  assert.equal(readAnnotationKeyFromHighlight("magenta", dimensions), "dei");
  const { sections } = toSemanticStructure(
    { content: [{ type: "paragraph", content: [{ type: "run", rPr: { highlight: { val: "magenta" } }, content: ["inclusive"] }] }] },
    { annotationDimensions: dimensions },
  );
  assert.equal(sections[0].runs[0].annotation, "dei");
  assert.match(runsToHtml(sections[0].runs), /<span data-annotation="dei">inclusive<\/span>/);
  // Without configured dimensions the same highlight stays unmapped.
  assert.equal(readAnnotationKeyFromHighlight("magenta"), null);
});

test("unmapped highlight values are dropped exactly as before", () => {
  for (const value of ["red", "magenta", "darkYellow", "darkBlue", "lightGray", "none"]) {
    const run = importRuns({ highlight: { val: value } })[0];
    assert.equal("annotation" in run, false, `${value} must not become an annotation`);
    assert.equal(run.text, "gendered");
  }
  assert.equal("annotation" in importRuns({})[0], false);
});

test("bold and the annotation coexist on one run", () => {
  const run = importRuns({ b: true, highlight: { val: "green" } })[0];
  assert.equal(run.bold, true);
  assert.equal(run.annotation, "ai");
});

test("both import serializers emit identical markup", () => {
  const runs = [
    { text: "gendered", bold: true, annotation: "gad" },
    { text: " and ", annotation: null },
    { text: "climate", italic: true, annotation: "sdg" },
  ];
  const fromRunsToHtml = runsToHtml(runs);
  const fromExtractor = buildImportSourceBlocks([
    { id: "p_1", type: "paragraph", fullText: "gendered and climate", runs },
  ])[0].html;
  // The extractor wraps the same inline markup in its paragraph element.
  assert.ok(fromExtractor.includes(fromRunsToHtml), `${fromExtractor} must contain ${fromRunsToHtml}`);
  assert.match(fromRunsToHtml, /^<span data-annotation="gad"><strong>gendered<\/strong><\/span>/);
  assert.match(fromRunsToHtml, /<span data-annotation="sdg"><em>climate<\/em><\/span>$/);

  const unmapped = [{ text: "plain", annotation: "9lives" }];
  assert.equal(runsToHtml(unmapped).includes("data-annotation"), false);
  assert.equal(
    buildImportSourceBlocks([{ id: "p_1", type: "paragraph", fullText: "plain", runs: unmapped }])[0].html.includes("data-annotation"),
    false,
  );
});

test("a second key is never nested over markup that already carries one", () => {
  const preMarked = { text: '<span data-annotation="sdg">x</span>', annotation: "gad" };
  const html = runsToHtml([preMarked]);
  assert.equal(html.includes('data-annotation="gad"'), false, "the inner explicit tag wins");
  assert.equal(html.includes("data-annotation"), true, "the original text is untouched");
  const extracted = buildImportSourceBlocks([{ id: "p_1", type: "paragraph", fullText: "x", runs: [preMarked] }])[0].html;
  assert.equal(extracted.includes('data-annotation="gad"'), false);
});
