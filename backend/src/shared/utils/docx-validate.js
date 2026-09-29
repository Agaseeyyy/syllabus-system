const AdmZip = require("adm-zip");
const { XMLValidator } = require("fast-xml-parser");
const { AppError } = require("./AppError");

const REQUIRED_PARTS = ["[Content_Types].xml", "_rels/.rels", "word/document.xml"];
// Uploads are capped at 10 MB compressed; guard zip bombs with a generous
// expansion budget so a valid large document still passes.
const MAX_EXPANDED_BYTES = 200 * 1024 * 1024;

function assertWellFormedXml(xml, partName) {
  const result = XMLValidator.validate(xml);
  if (result !== true) {
    throw new AppError(
      `"${partName}" is not valid XML (${result.err.msg} at line ${result.err.line}).`,
      400,
    );
  }
}

/**
 * Verifies a DOCX buffer is a real WordprocessingML package: readable zip,
 * required parts present, all key parts well-formed XML, and the document
 * part is an actual Word document. Throws AppError(400) on any violation.
 */
function assertValidDocxBuffer(buffer) {
  let zip;
  try {
    zip = new AdmZip(buffer);
  } catch {
    throw new AppError("The file could not be read as a .docx archive.", 400);
  }

  let expanded = 0;
  for (const entry of zip.getEntries()) {
    expanded += entry.header.size;
    if (expanded > MAX_EXPANDED_BYTES) {
      throw new AppError("The .docx archive expands beyond safe limits.", 400);
    }
  }

  for (const part of REQUIRED_PARTS) {
    if (!zip.getEntry(part)) {
      throw new AppError(`The file is missing ${part} and is not a Word document.`, 400);
    }
  }

  const contentTypes = zip.readAsText("[Content_Types].xml");
  assertWellFormedXml(contentTypes, "[Content_Types].xml");
  if (!contentTypes.includes("wordprocessingml")) {
    throw new AppError("The archive is not a Word (.docx) document.", 400);
  }

  assertWellFormedXml(zip.readAsText("_rels/.rels"), "_rels/.rels");

  const documentXml = zip.readAsText("word/document.xml");
  assertWellFormedXml(documentXml, "word/document.xml");

  // After well-formedness is proven, the first element must be (w:)document.
  const firstTag = documentXml.match(/<([A-Za-z_][^\s/>]*)/);
  if (!firstTag || !/(^|:)document$/.test(firstTag[1])) {
    throw new AppError("word/document.xml is not a WordprocessingML document.", 400);
  }
}

module.exports = { assertValidDocxBuffer };
