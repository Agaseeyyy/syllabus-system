"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { parseHtmlToParagraphs, parseHtmlToRuns } = require("../src/modules/templates/builder/html-parse");
const { serializeSectionsForLlm, buildImportSourceBlocks } = require("../src/modules/syllabus/import/extractor");
const { sanitizeMapped } = require("../src/modules/syllabus/import/mapper");
const { applyReplaceableRegions } = require("../src/modules/templates/analysis/derive/structure-phases");

test("replaceable regions derive their section from arbitrary template labels", () => {
  const result = { variables: [], replaceableRegions: [{ variableName: "laboratory_policy", variableLabel: "Laboratory Policy", anchorBlockId: "p_99", paragraphBlockIds: ["p_99", "p_100"] }] };
  applyReplaceableRegions(result);
  assert.equal(result.variables[0].name, "laboratory_policy");
  assert.equal(result.variables[0].source.sectionTitle, "Laboratory Policy");
});

test("source list metadata becomes editable list nodes with no literal marker", async () => {
  const blocks = buildImportSourceBlocks([{ id: "p_1", type: "paragraph", fullText: "7.\tOriginal item", runs: [{ text: "7.\tOriginal item", bold: true }], list: { kind: "ordered", level: 0, start: 7 } }]);
  assert.match(blocks[0].html, /<ol start="7" data-list-style="decimal"><li><p><strong>Original item<\/strong><\/p><\/li><\/ol>/);
  const contents = await sanitizeMapped({ renamed_body: blocks[0].html }, { variables: [{ name: "renamed_body", richText: true }], loops: [] });
  assert.match(contents.renamed_body, /<ol start="7"/);
  const [paragraph] = parseHtmlToParagraphs(contents.renamed_body);
  assert.equal(paragraph.list.kind, "ordered");
  assert.equal(paragraph.list.start, 7);
});

test("consecutive source list items combine and explicit numbering restarts remain", async () => {
  const result = await sanitizeMapped({ body: '<ol start="7"><li><p>A</p></li></ol>\n<ol start="8"><li><p>B</p></li></ol><ol start="1"><li><p>C</p></li></ol>' }, { variables: [{ name: "body", richText: true }], loops: [] });
  assert.equal((result.body.match(/<ol/g) || []).length, 2);
  assert.match(result.body, /<ol start="7"><li><p>A<\/p><\/li><li><p>B<\/p><\/li><\/ol>/);
});

test("HTML separator whitespace does not become a blank document paragraph", () => {
  const blocks = parseHtmlToParagraphs('<p>First</p>\n  <p>Second</p>\n');
  assert.equal(blocks.length, 2);
  assert.deepEqual(blocks.map(block => block.runs.map(run => run.text).join("")), ["First", "Second"]);
  assert.equal(parseHtmlToParagraphs("<p>First</p><p></p><p>Second</p>").length, 3);
});

test("paragraph formatting and inline typography survive HTML parsing", () => {
  const [block] = parseHtmlToParagraphs('<p style="margin-top:0pt;margin-bottom:2pt;line-height:1"><span style="font-size:9pt;font-family:Arial;color:rgb(12, 34, 56)">Text</span><br>Next line</p>');
  assert.deepEqual(block.spacing, { before: 0, after: 40, line: 240, lineRule: "auto" });
  assert.equal(block.runs[0].fontSize, 9);
  assert.equal(block.runs[0].fontFamily, "Arial");
  assert.equal(block.runs[0].color, "#0c2238");
  assert.equal(block.runs.map(run => run.text).join(""), "Text\nNext line");
  assert.equal(parseHtmlToRuns('<span style="font-family:&quot;Times New Roman&quot;">Text</span>')[0].fontFamily, "Times New Roman");
});

test("source cell paragraphs retain separate alignment and spacing", () => {
  const [table] = parseHtmlToParagraphs('<table><tr><td><p style="text-align:center;line-height:1;margin-bottom:0pt"><span style="font-size:8pt">Rating</span></p><p style="text-align:right">Second paragraph</p></td></tr></table>');
  const paragraphs = table.spans[0][0].paragraphs;
  assert.equal(paragraphs.length, 2);
  assert.equal(paragraphs[0].jc, "center");
  assert.equal(paragraphs[0].runs[0].fontSize, 8);
  assert.equal(paragraphs[1].jc, "right");
});

test("imported typography inherits editor defaults while spacing and bullet glyphs survive", async () => {
  const sections = [{ id: "p_1", type: "paragraph", fullText: "\uf0b7\tReference", align: "both", spacing: { before: 0, after: 0, line: 1, lineRule: "auto" }, runs: [{ text: "\uf0b7\tReference", fontSize: 10, fontFamily: "Arial", color: "#123456" }] }];
  const html = serializeSectionsForLlm(sections);
  const contents = await sanitizeMapped({ references: html }, { variables: [{ name: "references", richText: true }], loops: [] });
  assert.doesNotMatch(contents.references, /font-size:|font-family:|color:/);
  assert.match(contents.references, /margin-bottom:0pt/);
  assert.match(contents.references, /line-height:1/);
  assert.match(contents.references, /•/);
  assert.doesNotMatch(contents.references, /\uf0b7/);
  assert.equal(parseHtmlToRuns(contents.references)[0].fontSize, undefined);
});

test("loop cell references retain original formatting instead of generated plain text", async () => {
  const sections = [{ id: "tbl_1", type: "table", fullRows: [["Original"]], cellFormats: [[{ runs: [{ text: "Original", bold: true, fontSize: 9 }] }]] }];
  const sourceBlockMap = new Map(buildImportSourceBlocks(sections).map(block => [block.id, block]));
  const contents = await sanitizeMapped({ plan: [{ topic: { sourceCell: "tbl_1:r0:c0" } }] }, { variables: [], loops: [{ name: "plan", fields: [{ name: "topic", locked: false }] }] }, { sourceBlockMap });
  assert.match(contents.plan[0].topic, /<strong>Original<\/strong>/);
  assert.doesNotMatch(contents.plan[0].topic, /font-size:/);
});
