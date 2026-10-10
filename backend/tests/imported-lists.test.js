"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { buildImportSourceBlocks } = require("../src/modules/syllabus/import/extractor");
const { sanitizeMapped } = require("../src/modules/syllabus/import/mapper");
const { parseHtmlToParagraphs } = require("../src/modules/templates/builder/html-parse");
const { attachParagraphLists } = require("../src/modules/templates/docx/paragraph-lists");
const AdmZip = require("adm-zip");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

test("native numbering inherits styles, respects start overrides and survives blank cell paragraphs", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "list-fixture-"));
  try {
    const zip = new AdmZip();
    zip.addFile("word/document.xml", Buffer.from('<w:document><w:body><w:p><w:pPr><w:pStyle w:val="CustomList"/></w:pPr></w:p><w:tbl><w:tr><w:tc><w:p/><w:p><w:pPr><w:pStyle w:val="CustomList"/><w:numPr><w:ilvl w:val="1"/></w:numPr></w:pPr></w:p><w:p><w:pPr><w:pStyle w:val="CustomList"/><w:numPr><w:ilvl w:val="1"/></w:numPr></w:pPr></w:p></w:tc></w:tr></w:tbl></w:body></w:document>'));
    zip.addFile("word/styles.xml", Buffer.from('<w:styles><w:style w:styleId="CustomList"><w:basedOn w:val="BaseList"/></w:style><w:style w:styleId="BaseList"><w:pPr><w:numPr><w:numId w:val="241"/><w:ilvl w:val="0"/></w:numPr></w:pPr></w:style></w:styles>'));
    zip.addFile("word/numbering.xml", Buffer.from('<w:numbering><w:abstractNum w:abstractNumId="61"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="upperRoman"/></w:lvl><w:lvl w:ilvl="1"><w:start w:val="2"/><w:numFmt w:val="lowerLetter"/></w:lvl></w:abstractNum><w:num w:numId="241"><w:abstractNumId w:val="61"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="7"/></w:lvlOverride></w:num></w:numbering>'));
    const file = path.join(directory, "different.docx");
    zip.writeZip(file);
    const sections = [{ type: "paragraph", bodyIndex: 0 }, { type: "table", cellFormats: [[{ runs: [], extraParagraphs: [{ runs: [{ text: "Child" }] }, { runs: [{ text: "Next" }] }] }]] }];
    attachParagraphLists(file, sections);
    assert.equal(sections[0].list.start, 7);
    assert.equal(sections[0].list.format, "upperRoman");
    const cell = sections[1].cellFormats[0][0];
    assert.equal(cell.list, undefined);
    assert.equal(cell.extraParagraphs[0].list.start, 2);
    assert.equal(cell.extraParagraphs[0].list.level, 1);
    assert.equal(cell.extraParagraphs[1].list.start, 3);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

for (const [name, texts, style, start] of [
  ["decimal", ["1. First", "2. Second"], "decimal", 1],
  ["non-one start", ["7) First", "8) Second"], "decimal", 7],
  ["lower letters", ["a) First", "b) Second"], "alpha-lower", 1],
  ["upper letters", ["A. First", "B. Second"], "alpha-upper", 1],
  ["lower roman", ["i. First", "ii. Second"], "roman-lower", 1],
  ["upper roman", ["IV. First", "V. Second"], "roman-upper", 4],
  ["parenthesized numbers", ["(1) First", "(2) Second"], "decimal", 1],
  ["parenthesized letters", ["(a) First", "(b) Second"], "alpha-lower", 1],
  ["dash bullets", ["- First", "- Second"], "dash", null],
]) {
  test(`typed ${name} in an arbitrary source table becomes a semantic list`, async () => {
    const paragraphs = texts.map((text) => ({ runs: [{ text, bold: true }] }));
    const blocks = buildImportSourceBlocks([{ id: "different_table_42", type: "table", fullRows: [[texts.join("\n")]], cellFormats: [[{ ...paragraphs[0], extraParagraphs: paragraphs.slice(1) }]] }]);
    const cell = blocks.find((block) => block.kind === "cell");
    const { body: html } = await sanitizeMapped({ body: cell.html }, { variables: [{ name: "body", richText: true }], loops: [] });
    assert.match(html, new RegExp(`data-list-style="${style}"`));
    if (start !== null) assert.match(html, new RegExp(`start="${start}"`));
    assert.equal((html.match(/<li>/g) || []).length, 2);
    assert.match(html, /<strong>First<\/strong>/);
    const paragraphsOut = parseHtmlToParagraphs(html);
    assert.equal(paragraphsOut.length, 2);
    assert.equal(paragraphsOut[0].list.style, style);
    assert.equal(paragraphsOut[0].list.start, start || 1);
  });
}

test("markers split across styled runs are removed without losing body formatting", () => {
  const blocks = buildImportSourceBlocks([{ id: "grid", type: "table", fullRows: [["1. First\n2. Second"]], cellFormats: [[{ runs: [{ text: "1", bold: true }, { text: ". " }, { text: "First", italic: true }], extraParagraphs: [{ runs: [{ text: "2. Second" }] }] }]] }]);
  const html = blocks.find((block) => block.kind === "cell").html;
  assert.match(html, /<em>First<\/em>/);
  assert.doesNotMatch(html, /<strong>1<\/strong>/);
});

test("hard-break lists keep wrapped continuation lines in their items", () => {
  const html = buildImportSourceBlocks([{ id: "grid", type: "table", fullRows: [["1. First\ncontinued\n2. Second"]] }]).find((block) => block.kind === "cell").html;
  assert.match(html, /First<br>continued/);
  assert.equal((html.match(/<li>/g) || []).length, 2);
});

test("mixed nested lists have no empty ancestor items", async () => {
  const texts = ["1. Parent", "  a) Child", "  b) Child two", "2. Next parent"];
  const formats = texts.map((text) => ({ runs: [{ text }] }));
  const html = buildImportSourceBlocks([{ id: "grid", type: "table", fullRows: [[texts.join("\n")]], cellFormats: [[{ ...formats[0], extraParagraphs: formats.slice(1) }]] }]).find((block) => block.kind === "cell").html;
  const { parseFragment } = await import("parse5");
  const root = parseFragment(html).childNodes[0];
  assert.equal(root.tagName, "ol");
  assert.equal(root.childNodes.length, 2);
  assert.equal(root.childNodes[0].childNodes[1].tagName, "ol");
  assert.equal(root.childNodes[0].childNodes[1].childNodes.length, 2);
});

test("isolated headings, years, decimal quantities and prose are not inferred as lists", () => {
  for (const text of ["1. Heading", "2025. Report\n2026. Report", "1.5 kg\n2.5 kg", "First sentence.\nSecond sentence."]) {
    const html = buildImportSourceBlocks([{ id: "grid", type: "table", fullRows: [[text]] }]).find((block) => block.kind === "cell").html;
    assert.doesNotMatch(html, /<(ol|ul)\b/);
  }
});

test("body paragraph sequences use the same typed-list detection as table cells", () => {
  const blocks = buildImportSourceBlocks(["1. First", "2. Second"].map((fullText, index) => ({ id: `body_${index}`, type: "paragraph", fullText })));
  assert(blocks.every((block) => /<ol\b/.test(block.html)));
});
