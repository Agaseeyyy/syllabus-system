"use strict";

/**
 * Text extraction helpers used by the semantic extractor.
 *
 * These are pure functions that consume DOCX XML fragments
 * (paragraphs, cells, tables) and return either a single
 * joined string or a list of text clusters.
 */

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

function normalizeText(value) {
  return String(value ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n+ */g, "\n")
    .trim();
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
  extractText,
  extractTextClusters,
  extractRunText,
  normalizeText,
  unescapeXml,
};
