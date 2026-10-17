const test = require("node:test");
const assert = require("node:assert/strict");
const AdmZip = require("adm-zip");
const { applyKeepTogetherPagination } = require("../src/shared/utils/docx-pagination");

function convert(body) {
  const zip = new AdmZip();
  zip.addFile("word/document.xml", Buffer.from(`<w:document><w:body>${body}</w:body></w:document>`));
  zip.addFile("customXml/preserved.xml", Buffer.from("unchanged"));
  const result = applyKeepTogetherPagination(zip.toBuffer());
  const output = new AdmZip(result);
  assert.equal(output.readAsText("customXml/preserved.xml"), "unchanged");
  assert.deepEqual(applyKeepTogetherPagination(result), result);
  return output.readAsText("word/document.xml");
}

test("keeps floating positioning, heading spacing, and cell paragraphs unchanged", () => {
  const heading = '<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:spacing w:before="0"/></w:pPr><w:r><w:t>Renamed section</w:t></w:r></w:p>';
  const position = '<w:tblPr><w:tblpPr w:horzAnchor="text" w:tblpY="1"/></w:tblPr>';
  const cell = '<w:tc><w:p><w:pPr><w:keepLines w:val="0"/></w:pPr><w:r><w:t>Long paragraph</w:t></w:r></w:p></w:tc>';
  const output = convert(`${heading}<w:tbl>${position}<w:tr>${cell}</w:tr></w:tbl>`);
  assert.ok(output.includes(heading));
  assert.ok(output.includes(position));
  assert.ok(output.includes(cell));
  assert.equal(output.includes("<w:keepNext"), false);
  assert.equal((output.match(/<w:cantSplit\/>/g) ?? []).length, 1);
});

test("preserves explicit row splitting and authored repeating-header properties", () => {
  const properties = '<w:trPr><w:cantSplit w:val="0"/><w:tblHeader/><w:trHeight w:val="400"/></w:trPr>';
  const paragraph = '<w:p><w:pPr><w:keepNext/><w:keepLines/></w:pPr><w:r><w:t>Header</w:t></w:r></w:p>';
  const output = convert(`<w:tbl><w:tr>${properties}<w:tc>${paragraph}</w:tc></w:tr></w:tbl>`);
  assert.ok(output.includes(properties));
  assert.ok(output.includes(paragraph));
  assert.equal((output.match(/<w:cantSplit\b/g) ?? []).length, 1);
});

test("handles nested tables, text boxes, and self-closing row properties independently", () => {
  const inner = '<w:tbl><w:tr><w:trPr><w:cantSplit w:val="0"/></w:trPr><w:tc><w:p/></w:tc></w:tr></w:tbl>';
  const outer = `<w:tbl><w:tr><w:trPr/><w:tc><w:p/>${inner}</w:tc></w:tr></w:tbl>`;
  const textBox = '<w:p><w:r><w:drawing><w:txbxContent><w:tbl><w:tr><w:trPr w:custom="yes"/><w:tc><w:p/></w:tc></w:tr></w:tbl></w:txbxContent></w:drawing></w:r></w:p>';
  const output = convert(outer + textBox);
  assert.ok(output.includes('<w:trPr><w:cantSplit/></w:trPr>'));
  assert.ok(output.includes('<w:trPr><w:cantSplit w:val="0"/></w:trPr>'));
  assert.ok(output.includes('<w:trPr w:custom="yes"><w:cantSplit/></w:trPr>'));
  assert.equal((output.match(/<w:cantSplit\b/g) ?? []).length, 3);
  assert.equal(output.includes("<w:keepLines"), false);
});
