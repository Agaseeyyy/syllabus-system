const test = require("node:test");
const assert = require("node:assert/strict");
const AdmZip = require("adm-zip");
const { XMLParser } = require("fast-xml-parser");
const { normalizeDocxJustification } = require("../src/shared/utils/docx-justification");

test("justified exports preserve manual breaks and document contents without expanding their spacing", () => {
  const zip = new AdmZip();
  const document = '<w:document><w:p><w:r><w:t>Instructor Name</w:t><w:br/><w:t>Designation</w:t></w:r></w:p></w:document>';
  zip.addFile("word/document.xml", Buffer.from(document));
  zip.addFile("word/settings.xml", Buffer.from('<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:zoom w:percent="100"/><w:compat><w:compatSetting w:name="compatibilityMode" w:val="15"/></w:compat></w:settings>'));
  const normalized = normalizeDocxJustification(zip.toBuffer());
  const result = new AdmZip(normalized);
  const settings = new XMLParser({ ignoreAttributes: false }).parse(result.readAsText("word/settings.xml"))["w:settings"];
  assert.ok(Object.hasOwn(settings["w:compat"], "w:doNotExpandShiftReturn"));
  assert.equal(settings["w:zoom"]["@_w:percent"], "100");
  assert.equal(settings["w:compat"]["w:compatSetting"]["@_w:val"], "15");
  assert.equal(result.readAsText("word/document.xml"), document);
  assert.equal(normalizeDocxJustification(normalized), normalized);
});

test("exports enable a disabled compatibility flag without creating duplicates", () => {
  const zip = new AdmZip();
  zip.addFile("word/settings.xml", Buffer.from('<x:settings xmlns:x="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><x:compat><x:doNotExpandShiftReturn x:val="0"/></x:compat></x:settings>'));
  const result = new AdmZip(normalizeDocxJustification(zip.toBuffer()));
  const settings = new XMLParser({ ignoreAttributes: false }).parse(result.readAsText("word/settings.xml"))["x:settings"];
  assert.equal(settings["x:compat"]["x:doNotExpandShiftReturn"], "");
});

test("exports add compatibility settings when the document has none", () => {
  const zip = new AdmZip();
  zip.addFile("word/settings.xml", Buffer.from('<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"/>'));
  const result = new AdmZip(normalizeDocxJustification(zip.toBuffer()));
  const settings = new XMLParser().parse(result.readAsText("word/settings.xml"))["w:settings"];
  assert.ok(Object.hasOwn(settings["w:compat"], "w:doNotExpandShiftReturn"));
});
