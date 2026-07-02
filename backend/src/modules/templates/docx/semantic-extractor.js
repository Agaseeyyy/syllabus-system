const fs = require("fs");
const PizZip = require("pizzip");

const MAX_TEXT_LENGTH = 200;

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
      const text = normalizeText(extractText(block));
      if (!text) return [];
      return [
        {
          id: `p_${paragraphCount}`,
          blockId: `p_${paragraphCount}`,
          type: "paragraph",
          text: truncate(text),
          fullText: options.includeFullText ? text : undefined,
          textClusters: options.includeFullText ? extractTextClusters(block) : undefined,
          list: extractListInfo(block),
          position,
          xml: options.includeXml ? block : undefined,
        },
      ];
    }

    tableCount += 1;
    const rows = extractRows(block);
    const tableRows = rows.map((rowXml) =>
      extractCells(rowXml).map((cellXml) => normalizeText(extractText(cellXml))),
    );

    return [
      {
        id: `tbl_${tableCount}`,
        blockId: `tbl_${tableCount}`,
        type: "table",
        rows: tableRows.length,
        cols: Math.max(0, ...tableRows.map((row) => row.length)),
        headerTexts: detectHeaderRow(tableRows).map(truncate),
        cellPreview: tableRows.slice(0, 5).map((row) => row.map(truncate)),
        fullRows: options.includeFullText ? tableRows : undefined,
        repeatable: tableRows.length > 2,
        position,
        xml: options.includeXml ? block : undefined,
      },
    ];
  });

  return {
    sections,
    listGroups: buildListGroups(sections),
  };
}

function extractRows(tableXml) {
  return tableXml.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) ?? [];
}

function extractCells(rowXml) {
  return rowXml.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) ?? [];
}

function extractListInfo(paragraphXml) {
  const numPr = paragraphXml.match(/<w:numPr>[\s\S]*?<\/w:numPr>/)?.[0];
  if (!numPr) return undefined;

  const numId = numPr.match(/<w:numId\b[^>]*w:val="([^"]+)"/)?.[1];
  const level = numPr.match(/<w:ilvl\b[^>]*w:val="([^"]+)"/)?.[1];
  if (!numId) return undefined;

  return {
    numId,
    level: Number.parseInt(level ?? "0", 10),
  };
}

function buildListGroups(sections) {
  const groups = [];
  let current = null;

  for (const section of sections) {
    if (section.type !== "paragraph" || !section.list) {
      if (current) {
        groups.push(current);
        current = null;
      }
      continue;
    }

    const key = `${section.list.numId}:${section.list.level}`;
    if (!current || current.key !== key) {
      if (current) groups.push(current);
      current = {
        id: `list_${groups.length + 1}`,
        key,
        numId: section.list.numId,
        level: section.list.level,
        startBlockId: section.blockId,
        endBlockId: section.blockId,
        itemCount: 0,
        items: [],
      };
    }

    current.endBlockId = section.blockId;
    current.itemCount += 1;
    current.items.push({
      blockId: section.blockId,
      text: section.text,
      fullText: section.fullText,
    });
  }

  if (current) groups.push(current);

  return groups.filter((group) => group.itemCount > 1);
}

function extractText(xml) {
  const paragraphs = xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) ?? [];
  if (paragraphs.length > 1 || /^<w:(tc|tbl)\b/.test(xml)) {
    return paragraphs
      .map(extractRunText)
      .filter(Boolean)
      .join("\n");
  }

  return extractRunText(xml);
}

function extractRunText(xml) {
  let text = "";
  const tokenRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\b[^>]*\/>/g;
  let match;
  while ((match = tokenRegex.exec(xml)) !== null) {
    if (match[0].startsWith("<w:tab")) {
      text += "\t";
    } else if (match[0].startsWith("<w:br")) {
      text += "\n";
    } else {
      text += unescapeXml(match[1] ?? "");
    }
  }
  return text;
}

function extractTextClusters(xml) {
  const clusters = [];
  let current = "";
  const tokenRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\b[^>]*\/>/g;
  let match;

  while ((match = tokenRegex.exec(xml)) !== null) {
    if (match[0].startsWith("<w:tab")) {
      const text = normalizeText(current);
      if (text) clusters.push(text);
      current = "";
    } else if (match[0].startsWith("<w:br")) {
      current += "\n";
    } else {
      current += unescapeXml(match[1] ?? "");
    }
  }

  const text = normalizeText(current);
  if (text) clusters.push(text);

  return clusters;
}

function detectHeaderRow(rows) {
  if (rows.length === 0) return [];

  const wideRows = rows.filter((row) => row.length > 1);
  if (wideRows.length === 0) return rows[0];

  return (
    wideRows.find((row) =>
      row.some((cell) =>
        /core values|learning outcomes|program educational|program outcomes|course outcomes|duration|assessment|grading period|criteria/i.test(
          cell,
        ),
      ),
    ) ?? wideRows[0]
  );
}

function normalizeText(value) {
  return String(value ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n+ */g, "\n")
    .trim();
}

function truncate(text) {
  if (text.length <= MAX_TEXT_LENGTH) return text;
  return `${text.slice(0, MAX_TEXT_LENGTH)}...`;
}

function unescapeXml(value) {
  return String(value)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

module.exports = {
  extractSemanticStructure,
  scanDocxBody,
  extractRows,
  extractCells,
  extractText,
  extractTextClusters,
};
