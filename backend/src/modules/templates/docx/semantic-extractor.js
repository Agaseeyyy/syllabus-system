const fs = require("fs");
const PizZip = require("pizzip");

const { extractParagraph } = require("./extraction/paragraph-extractor");
const {
  extractTable,
  extractRows,
  extractCells,
} = require("./extraction/table-extractor");
const {
  extractText,
  extractTextClusters,
} = require("./extraction/text-formatter");
const { buildListGroups } = require("./extraction/list-group-builder");

async function extractSemanticStructure(filePath, options = {}) {
  const content = fs.readFileSync(filePath, "binary");
  const zip = new PizZip(content);
  const xml = zip.files["word/document.xml"].asText();

  return {
    ...scanDocxBody(xml, {
      includeFullText: Boolean(options.includeFullText),
      includeXml: false,
    }),
  };
}

function scanDocxBody(xml, options = {}) {
  const bodyMatch = xml.match(/<w:body[\s\S]*?>([\s\S]*?)<\/w:body>/);
  if (!bodyMatch) return { sections: [], listGroups: [] };

  const children = bodyMatch[1].match(/<w:(p|tbl)\b[\s\S]*?<\/w:\1>/g) ?? [];
  let paragraphCount = 0;
  let tableCount = 0;

  const sections = children.flatMap((block, position) => {
    if (block.startsWith("<w:p")) {
      paragraphCount += 1;
      const section = extractParagraph(block, paragraphCount, position, options);
      return section ? [section] : [];
    }

    tableCount += 1;
    return [extractTable(block, tableCount, position, options)];
  });

  return {
    sections,
    listGroups: buildListGroups(sections),
  };
}

module.exports = {
  extractSemanticStructure,
  scanDocxBody,
  extractRows,
  extractCells,
  extractText,
  extractTextClusters,
};
