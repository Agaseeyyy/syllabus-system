const fs = require("fs");
const path = require("path");
const PizZip = require("pizzip");
const { removeBlocks } = require("./block-utils");
const { applyLoops } = require("./loop-applicator");
const { generateTaggedStructure } = require("./structure");
const { applyVariables } = require("./variable-applicator");
const { escapeXml } = require("./xml-text-replacer");
const { TEMPLATE_COMPILED_SUFFIX } = require("../../../constants/template");

async function applyTagsToDocx(filePath, classification) {
  const content = fs.readFileSync(filePath, "binary");
  const zip = new PizZip(content);
  const documentFile = zip.files["word/document.xml"];
  if (!documentFile) {
    throw new Error("DOCX is missing word/document.xml");
  }

  let xml = documentFile.asText();
  xml = applyVariables(xml, classification.variables ?? []);
  xml = applyLoops(xml, classification.loops ?? []);
  xml = removeBlocks(xml, classification.removeBlocks ?? []);

  zip.file("word/document.xml", xml);
  return zip.generate({ type: "nodebuffer" });
}

function buildCompiledPath(originalPath) {
  const parsed = path.parse(originalPath);
  return path.join(parsed.dir, `${parsed.name}${TEMPLATE_COMPILED_SUFFIX}${parsed.ext}`);
}

module.exports = {
  applyTagsToDocx,
  buildCompiledPath,
  generateTaggedStructure,
  escapeXml,
};
