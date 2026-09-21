const test = require("node:test");
const assert = require("node:assert");
const AdmZip = require("adm-zip");
const {
  neutralizeTableConditionalBold,
} = require("../src/shared/utils/docx-table-plain");

// A table style that bolds its first row and first column via conditional
// formatting — the "Grid Table 4 Accent 1" shape from the dean's form.
const STYLES = `<?xml version="1.0"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="table" w:styleId="900">
    <w:name w:val="Cond Bold"/>
    <w:tblStylePr w:type="firstRow"><w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr></w:tblStylePr>
    <w:tblStylePr w:type="firstCol"><w:rPr><w:b/></w:rPr></w:tblStylePr>
    <w:tblStylePr w:type="band1Horz"><w:tcPr><w:shd w:val="clear" w:fill="DBE5F1"/></w:tcPr></w:tblStylePr>
  </w:style>
  <w:style w:type="table" w:styleId="901">
    <w:name w:val="No Cond"/>
    <w:tblStylePr w:type="firstRow"><w:rPr><w:b w:val="false"/></w:rPr></w:tblStylePr>
  </w:style>
</w:styles>`;

function run(text, rPr = "") {
  return `<w:r>${rPr}<w:t>${text}</w:t></w:r>`;
}

function doc(body) {
  return `<?xml version="1.0"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`;
}

function makeDocx(documentXml, stylesXml = STYLES) {
  const zip = new AdmZip();
  zip.addFile("word/document.xml", Buffer.from(documentXml, "utf8"));
  zip.addFile("word/styles.xml", Buffer.from(stylesXml, "utf8"));
  return zip.toBuffer();
}

function outDoc(buffer) {
  const zip = new AdmZip(buffer);
  return zip.getEntry("word/document.xml").getData().toString("utf8");
}

const LOOK_ON = '<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/>';
const LOOK_OFF = '<w:tblLook w:val="0000" w:firstRow="0" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="0"/>';

function table(styleId, look, cells) {
  const rows = cells
    .map((row) => `<w:tr>${row.map((c) => `<w:tc><w:p>${c}</w:p></w:tc>`).join("")}</w:tr>`)
    .join("");
  return `<w:tbl><w:tblPr><w:tblStyle w:val="${styleId}"/>${look}</w:tblPr>${rows}</w:tbl>`;
}

test("plain runs in a conditionally-bold table gain explicit non-bold", () => {
  const xml = doc(
    table("900", LOOK_ON, [
      [run("Criteria"), run("Grade Source")],
      [run("Class Standing"), run("30%")],
    ]),
  );
  const out = outDoc(neutralizeTableConditionalBold(makeDocx(xml)));
  assert.match(out, /<w:rPr><w:b w:val="false"\/><\/w:rPr><w:t>Criteria<\/w:t>/);
  assert.match(out, /<w:rPr><w:b w:val="false"\/><\/w:rPr><w:t>Class Standing<\/w:t>/);
  assert.match(out, /<w:rPr><w:b w:val="false"\/><\/w:rPr><w:t>30%<\/w:t>/);
});

test("runs with explicit bold (true or false) are left untouched", () => {
  const authored = run("Deliverables:", '<w:rPr><w:b/></w:rPr>');
  const seeded = run("email", '<w:rPr><w:b w:val="false"/></w:rPr>');
  const xml = doc(table("900", LOOK_ON, [[authored, seeded]]));
  const out = outDoc(neutralizeTableConditionalBold(makeDocx(xml)));
  assert.match(out, /<w:rPr><w:b\/><\/w:rPr><w:t>Deliverables:/, "authored bold preserved");
  assert.ok(!/w:val="false"\/><w:b w:val="false"/.test(out), "no duplicate w:b");
  assert.match(out, /<w:rPr><w:b w:val="false"\/><\/w:rPr><w:t>email<\/w:t>/);
});

test("existing rPr keeps schema order: b goes after rStyle and rFonts", () => {
  const r = run("x", '<w:rPr><w:rStyle w:val="5"/><w:rFonts w:ascii="Arial"/><w:i/></w:rPr>');
  const xml = doc(table("900", LOOK_ON, [[r]]));
  const out = outDoc(neutralizeTableConditionalBold(makeDocx(xml)));
  assert.match(
    out,
    /<w:rPr><w:rStyle w:val="5"\/><w:rFonts w:ascii="Arial"\/><w:b w:val="false"\/><w:i\/><\/w:rPr>/,
  );
});

test("tables with look flags off or non-bold styles are unchanged", () => {
  const plain = table("900", LOOK_OFF, [[run("a")]]);
  const other = table("901", LOOK_ON, [[run("b")]]);
  const xml = doc(plain + other);
  const out = outDoc(neutralizeTableConditionalBold(makeDocx(xml)));
  assert.strictEqual(out, xml);
});

test("content outside tables is untouched", () => {
  const para = "<w:p>" + run("outside") + "</w:p>";
  const xml = doc(para + table("900", LOOK_ON, [[run("inside")]]));
  const out = outDoc(neutralizeTableConditionalBold(makeDocx(xml)));
  assert.match(out, /<w:p><w:r><w:t>outside<\/w:t><\/w:r><\/w:p>/);
});

test("nested tables inherit only their own table's treatment", () => {
  const inner = table("901", LOOK_ON, [[run("inner")]]);
  const innerCell = `<w:tc><w:p>${inner}</w:p></w:tc>`;
  const tbl =
    `<w:tbl><w:tblPr><w:tblStyle w:val="900"/>${LOOK_ON}</w:tblPr>` +
    `<w:tr><w:tc><w:p>${run("outer")}</w:p></w:tc>${innerCell}</w:tr></w:tbl>`;
  const out = outDoc(neutralizeTableConditionalBold(makeDocx(doc(tbl))));
  assert.match(out, /<w:rPr><w:b w:val="false"\/><\/w:rPr><w:t>outer<\/w:t>/);
  assert.match(out, /<w:r><w:t>inner<\/w:t><\/w:r>/, "runs in non-bold nested table untouched");
});
