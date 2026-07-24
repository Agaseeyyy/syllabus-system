const fs = require("fs");
const path = require("path");
const PizZip = require("pizzip");
const { removeBlocks } = require("./block-utils");
const { applyLoops } = require("./loop-applicator");
const { generateTaggedStructure } = require("./structure");
const { applyVariables } = require("./variable-applicator");
const { escapeXml } = require("./xml-text-replacer");
const { TEMPLATE_COMPILED_SUFFIX } = require("../utils/constants");

async function applyTagsToDocx(filePath, classification) {
  const content = fs.readFileSync(filePath, "binary");
  const zip = new PizZip(content);
  const documentFile = zip.files["word/document.xml"];
  if (!documentFile) {
    throw new Error("DOCX is missing word/document.xml");
  }

  let xml = documentFile.asText();
  xml = applyVariables(xml, classification.variables ?? []);
  xml = normalizeTitleBlockAlignment(xml);
  xml = applyLoops(xml, classification.loops ?? []);
  xml = removeBlocks(xml, classification.removeBlocks ?? []);

  zip.file("word/document.xml", xml);
  return zip.generate({ type: "nodebuffer" });
}

function buildCompiledPath(originalPath) {
  const parsed = path.parse(originalPath);
  return path.join(parsed.dir, `${parsed.name}${TEMPLATE_COMPILED_SUFFIX}${parsed.ext}`);
}

function normalizeTitleBlockAlignment(xml) {
  const TAG_PATTERN = /\{course_name\}/;
  const paragraphs = xml.split(/(?=<w:p\b)/);

  let referenceLeft = null;
  let referenceHanging = null;

  for (let i = 0; i < paragraphs.length; i++) {
    const p = paragraphs[i];
    if (!TAG_PATTERN.test(p)) continue;

    const pprMatch = p.match(/<w:pPr>([\s\S]*?)<\/w:pPr>/);
    if (!pprMatch) continue;
    const pprContent = pprMatch[1];
    if (/<w:jc\s/.test(pprContent)) continue;

    if (referenceLeft === null) {
      for (let j = i - 1; j >= Math.max(0, i - 8); j--) {
        const neighbor = paragraphs[j];
        const texts = [];
        const textRe = /<w:t[^>]*>([^<]*)<\/w:t>/g;
        let tm;
        while ((tm = textRe.exec(neighbor)) !== null) texts.push(tm[1]);
        const neighborText = texts.join("").trim().toLowerCase();
        if (neighborText !== "syllabus" && neighborText !== "in") continue;

        const nppr = neighbor.match(/<w:pPr>([\s\S]*?)<\/w:pPr>/);
        if (!nppr) continue;
        const nProps = nppr[1];
        if (!/<w:jc\s+w:val="center"/.test(nProps)) continue;
        const leftMatch = nProps.match(/w:left="(\d+)"/);
        const hangMatch = nProps.match(/w:hanging="(\d+)"/);
        if (leftMatch) {
          referenceLeft = leftMatch[1];
          referenceHanging = hangMatch ? hangMatch[1] : null;
          break;
        }
      }
    }

    if (referenceLeft === null) continue;

    let newPpr = pprContent.replace(/<w:ind\s[^>]*\/?>/, (indentTag) => {
      let fixed = indentTag.replace(/w:left="[^"]*"/, `w:left="${referenceLeft}"`);
      if (referenceHanging) {
        fixed = fixed.replace(/w:firstLine="[^"]*"/, "");
        if (!/w:hanging=/.test(fixed)) {
          fixed = fixed.replace(/\/>/, ` w:hanging="${referenceHanging}"/>`);
        }
      }
      return fixed;
    });
    if (!/<w:jc\s/.test(newPpr)) {
      newPpr += '<w:jc w:val="center"/>';
    }

    paragraphs[i] = p.replace(/<w:pPr>([\s\S]*?)<\/w:pPr>/, `<w:pPr>${newPpr}</w:pPr>`);
    break;
  }

  return paragraphs.join("");
}

module.exports = {
  applyTagsToDocx,
  buildCompiledPath,
  generateTaggedStructure,
  escapeXml,
  normalizeTitleBlockAlignment,
};
