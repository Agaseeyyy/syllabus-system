const test = require("node:test");
const assert = require("node:assert/strict");

const { parseHtmlToRuns, parseHtmlToParagraphs } = require("../src/modules/templates/builder/html-parse");

function annotationOf(runs) {
  return runs.map((run) => run.annotation ?? null);
}

function collectAnnotations(value, found = []) {
  if (typeof value === "string") return found;
  if (Array.isArray(value)) {
    for (const item of value) collectAnnotations(item, found);
    return found;
  }
  if (value && typeof value === "object") {
    if (typeof value.annotation === "string") found.push(value.annotation);
    for (const item of Object.values(value)) collectAnnotations(item, found);
  }
  return found;
}

test("parseHtmlToRuns reads the annotation dimension onto the run", () => {
  const runs = parseHtmlToRuns('<p><span data-annotation="gad">gendered</span> and <span data-annotation="sdg">climate</span></p>');
  assert.deepEqual(annotationOf(runs), ["gad", null, "sdg"]);
  // Formatting inside the mark is kept, not replaced.
  const marked = parseHtmlToRuns('<p><span data-annotation="gad"><strong>bold</strong></span></p>');
  assert.equal(marked[0].annotation, "gad");
  assert.equal(marked[0].bold, true);
});

test("annotations are read by default (internal export keeps them)", () => {
  for (const options of [undefined, {}, { annotations: true }]) {
    const runs = parseHtmlToRuns('<p><span data-annotation="ai">x</span></p>', options);
    assert.equal(runs[0].annotation, "ai", `options=${JSON.stringify(options)}`);
  }
});

test("annotations:false drops the mark without leaving a trace", () => {
  const html = '<p>a <span data-annotation="ai">x</span></p>';
  const runs = parseHtmlToRuns(html, { annotations: false });
  assert.deepEqual(runs.map((run) => run.text), ["a ", "x"]);
  for (const run of runs) {
    assert.equal("annotation" in run, false, "no annotation key survives a disabled export");
  }
  // The text itself is untouched: only the mark is dropped.
  assert.equal(runs.map((run) => run.text).join(""), "a x");
});

test("nested and adjacent marks resolve to one dimension per run", () => {
  const nested = parseHtmlToRuns('<p><span data-annotation="sdg">a<span data-annotation="ai">b</span>c</span></p>');
  assert.deepEqual(annotationOf(nested), ["sdg", "ai", "sdg"]);
  // An unmarked span inside a mark keeps the enclosing dimension.
  const inner = parseHtmlToRuns('<p><span data-annotation="gad">a<span>b</span>c</span></p>');
  assert.deepEqual(annotationOf(inner), ["gad", "gad", "gad"]);
  // Adjacent marks stay separate.
  const adjacent = parseHtmlToRuns('<p><span data-annotation="sdg">a</span><span data-annotation="ai">b</span></p>');
  assert.deepEqual(annotationOf(adjacent), ["sdg", "ai"]);
});

test("a mark split across strong/em keeps the dimension on every piece", () => {
  const runs = parseHtmlToRuns('<p><span data-annotation="ai"><strong>one</strong><em>two</em></span></p>');
  assert.deepEqual(annotationOf(runs), ["ai", "ai"]);
  assert.equal(runs[0].bold, true);
  assert.equal(runs[1].italic, true);
});

test("a marked span keeps its own styling attributes", () => {
  const runs = parseHtmlToRuns('<p><span style="color:#ff0000" data-annotation="sdg">red</span></p>');
  assert.equal(runs[0].annotation, "sdg");
  assert.equal(runs[0].color, "#ff0000");
});

test("malformed dimension keys are not annotations", () => {
  const runs = parseHtmlToRuns('<p><span data-annotation="9lives">x</span></p>');
  assert.equal("annotation" in runs[0], false);
});

test("a configured custom key carries on the run", () => {
  const runs = parseHtmlToRuns('<p><span data-annotation="dei">x</span></p>');
  assert.equal(runs[0].annotation, "dei");
});

test("attribute-name case and padded values read the same as the shared reader", () => {
  // Same rules as readAnnotationKeys: case-insensitive name, trimmed value.
  const upper = parseHtmlToRuns('<p><span DATA-ANNOTATION="gad">x</span></p>');
  assert.equal(upper[0].annotation, "gad");
  const padded = parseHtmlToRuns('<p><span data-annotation=" SDG ">x</span></p>');
  assert.equal(padded[0].annotation, "sdg");
  const unquoted = parseHtmlToRuns("<p><span data-annotation=ai>x</span></p>");
  assert.equal(unquoted[0].annotation, "ai");
  // ... and the disabled export still drops all three shapes.
  for (const html of [
    '<p><span DATA-ANNOTATION="gad">x</span></p>',
    '<p><span data-annotation=" SDG ">x</span></p>',
  ]) {
    assert.equal(collectAnnotations(parseHtmlToRuns(html, { annotations: false })).length, 0);
  }
});

test("parseHtmlToParagraphs carries annotations through body paragraphs", () => {
  const blocks = parseHtmlToParagraphs('<p>plain</p><p><span data-annotation="gad">marked</span></p>');
  assert.deepEqual(collectAnnotations(blocks), ["gad"]);
  const off = parseHtmlToParagraphs('<p><span data-annotation="gad">marked</span></p>', { annotations: false });
  assert.deepEqual(collectAnnotations(off), []);
});

test("annotations inside table cells reach both cell render paths", () => {
  const table = '<table><tbody><tr><td><p><span data-annotation="ai">robot</span></p></td></tr></tbody></table>';
  const blocks = parseHtmlToParagraphs(table);
  assert.equal(blocks[0].type, "table");
  // rows -> run arrays (cell fallback path) and spans -> paragraphs (rich path)
  assert.deepEqual(annotationOf(blocks[0].rows[0][0]), ["ai"]);
  assert.deepEqual(annotationOf(blocks[0].spans[0][0].paragraphs[0].runs), ["ai"]);
  const off = parseHtmlToParagraphs(table, { annotations: false });
  assert.deepEqual(collectAnnotations(off), [], "public share drops marks in cells too");
});

test("a mark straddling <br> continues on the next line", () => {
  const html = '<span data-annotation="sdg">a<br>b</span>';
  const blocks = parseHtmlToParagraphs(html);
  assert.equal(blocks.length, 2);
  assert.deepEqual(
    blocks.map((block) => block.runs.map((run) => run.annotation ?? null)),
    [["sdg"], ["sdg"]],
    "both physical lines carry the dimension",
  );
  assert.deepEqual(blocks.map((block) => block.runs.map((run) => run.text).join("")), ["a", "b"]);
  // The same holds for a raw newline split and for the disabled export.
  assert.deepEqual(
    parseHtmlToParagraphs('<span data-annotation="ai">a\nb</span>').map((block) => block.runs.map((run) => run.annotation ?? null)),
    [["ai"], ["ai"]],
  );
  assert.deepEqual(collectAnnotations(parseHtmlToParagraphs(html, { annotations: false })), []);
  // Blank lines still produce their own paragraph.
  assert.equal(parseHtmlToParagraphs("a<br><br>b").length, 3);
});

test("lists keep annotations on the item text", () => {
  const html = '<ul><li><p><span data-annotation="sdg">item</span></p></li></ul>';
  const blocks = parseHtmlToParagraphs(html);
  assert.deepEqual(collectAnnotations(blocks), ["sdg"]);
});

test("existing SDG behaviour is untouched", () => {
  const sdgFooter = '<p data-sdg-focus="true"><strong>SDG Focus:</strong><br>(4) Quality Education</p>';
  const runs = parseHtmlToRuns(sdgFooter, { annotations: false });
  // <br> is a newline run in this parser (unchanged behaviour).
  assert.equal(runs.map((run) => run.text).join(""), "SDG Focus:\n(4) Quality Education");
  assert.equal(collectAnnotations(runs).length, 0);
  const blocks = parseHtmlToParagraphs(sdgFooter);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].runs.map((run) => run.text).join(""), "SDG Focus:\n(4) Quality Education");
});
