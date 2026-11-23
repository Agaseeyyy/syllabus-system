const test = require("node:test");
const assert = require("node:assert/strict");
const AdmZip = require("adm-zip");
const { normalizeDocxSectionSpacing } = require("../src/shared/utils/docx-section-spacing");

function document(body) {
  const zip = new AdmZip();
  zip.addFile("word/document.xml", Buffer.from(`<w:document><w:body>${body}</w:body></w:document>`));
  zip.addFile("customXml/preserved.xml", Buffer.from("unchanged"));
  return zip.toBuffer();
}

function convert(body) {
  const result = normalizeDocxSectionSpacing(document(body));
  const output = new AdmZip(result);
  assert.equal(output.readAsText("customXml/preserved.xml"), "unchanged");
  assert.deepEqual(normalizeDocxSectionSpacing(result), result);
  return output.readAsText("word/document.xml");
}

const blank = (attributes = "") =>
  `<w:p>${attributes ? `<w:pPr>${attributes}</w:pPr>` : ""}</w:p>`;
const text = (value) => `<w:p><w:r><w:t>${value}</w:t></w:r></w:p>`;
const table = (cells = "<w:p/>") =>
  `<w:tbl><w:tr><w:tc>${cells}</w:tc></w:tr></w:tbl>`;

function blankParagraphs(xml) {
  return (xml.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) ?? []).filter(
    (paragraph) => !/<w:t(?:\s[^>]*)?>/.test(paragraph) && !/<w:(?:br|drawing|sectPr|numPr)\b/.test(paragraph),
  ).length;
}

test("collapses an authored blank run before a numbered heading into one fixed blank", () => {
  const heading = text("IX. COURSE ASSESSMENT MEASURES");
  const output = convert(`${table()}${blank() + blank() + blank() + blank() + blank()}${heading}`);

  assert.equal(blankParagraphs(output), 1);
  assert.ok(output.includes(
    '<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>',
  ));
  assert.ok(output.includes(heading));
});

test("normalizes the spacing of an existing single blank before a heading", () => {
  const output = convert(`${blank()}${text("V. LEARNING PLAN")}`);
  assert.equal(blankParagraphs(output), 1);
  assert.ok(output.includes(
    '<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>',
  ));
});

test("inserts spacing in schema order inside an existing pPr", () => {
  const properties = '<w:tabs/><w:ind w:left="360"/><w:rPr><w:sz w:val="20"/></w:rPr>';
  const output = convert(`${blank(properties)}${text("V. LEARNING PLAN")}`);

  assert.match(
    output,
    /<w:tabs\/><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"\/><w:ind w:left="360"\/>/,
  );
});

test("keeps cover, signature, and label spacing", () => {
  const cover = `${blank() + blank() + blank()}${text("SYLLABUS")}`;
  const names = `${blank() + blank() + blank()}${text("JONATHAN M. BALBUENA")}`;
  const labels = `${blank() + blank() + blank() + blank()}${text("Prepared: Reviewed: Approved:")}`;
  const output = convert(`${cover}${names}${labels}`);

  assert.equal(blankParagraphs(output), 10);
  assert.equal(output.includes("w:before=\"0\""), false);
});

test("treats an unnumbered all-caps heading as a heading only after a table", () => {
  const heading = text("COURSE RESOURCES");
  const afterTable = convert(`${table()}${blank() + blank() + blank() + blank()}${heading}`);
  assert.equal(blankParagraphs(afterTable), 1);

  const afterParagraph = convert(`${text("All students must wear the uniform.")}${blank() + blank() + blank() + blank()}${heading}`);
  assert.equal(blankParagraphs(afterParagraph), 4);
});

test("never removes paragraph breaks, drawings, or numbered empty paragraphs", () => {
  const pageBreak = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
  const drawing = '<w:p><w:r><w:drawing/></w:r></w:p>';
  const numbered = '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr></w:p>';
  const heading = text("X. CONTINUOUS QUALITY IMPROVEMENT MEASURES");
  const output = convert(`${blank()}${blank()}${pageBreak}${blank()}${drawing}${numbered}${blank()}${heading}`);

  assert.ok(output.includes(pageBreak));
  assert.ok(output.includes(drawing));
  assert.ok(output.includes(numbered));
});

test("leaves blank paragraphs inside tables untouched", () => {
  const cells = `${blank()}<w:p><w:r><w:t>Total</w:t></w:r></w:p>${blank()}`;
  const output = convert(`${table(cells)}${blank()}${text("IX. COURSE ASSESSMENT MEASURES")}`);
  assert.ok(output.includes(cells));
});

test("keeps a blank paragraph that draws a visible rule or band", () => {
  const ruled = '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1"/></w:pBdr></w:pPr></w:p>';
  const shaded = '<w:p><w:pPr><w:shd w:fill="D9E2F3"/></w:pPr></w:p>';
  const output = convert(`${ruled}${shaded}${blank()}${text("X. CONTINUOUS QUALITY IMPROVEMENT MEASURES")}`);

  assert.ok(output.includes(ruled));
  assert.ok(output.includes(shaded));
});

test("counts the blank a filled content control already leaves after its table", () => {
  const control = `<w:sdt><w:sdtContent>${table()}${blank()}</w:sdtContent></w:sdt>`;
  const output = convert(`${control}${blank()}${blank()}${blank()}${text("X. CONTINUOUS QUALITY IMPROVEMENT MEASURES")}`);

  assert.equal(blankParagraphs(output), 1);
  assert.ok(output.includes(`${table()}${blank()}`));
});

test("keeps the top-level blank when a content control ends with a table", () => {
  const control = `<w:sdt><w:sdtContent>${table()}</w:sdtContent></w:sdt>`;
  const output = convert(`${control}${blank()}${blank()}${blank()}${text("X. CONTINUOUS QUALITY IMPROVEMENT MEASURES")}`);

  assert.equal(blankParagraphs(output), 1);
  assert.ok(output.includes(control));
});

test("still recognizes an unnumbered heading after a table-ending content control", () => {
  const control = `<w:sdt><w:sdtContent>${table()}</w:sdtContent></w:sdt>`;
  const output = convert(`${control}${blank()}${blank()}${blank()}${text("COURSE RESOURCES")}`);

  assert.equal(blankParagraphs(output), 1);
});
