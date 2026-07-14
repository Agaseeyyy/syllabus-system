"use strict";

const { extractText, extractTextClusters, normalizeText } = require("./text-formatter");
const { extractHtml } = require("./html-formatter");
const { MAX_TEXT_LENGTH } = require("../../utils/constants");

/**
 * Build a paragraph section from a single `<w:p>` block.
 *
 * Returns `null` when the paragraph contains no normalized text
 * (so callers can skip it).
 */
function extractParagraph(blockXml, paragraphCount, position, options = {}) {
  const text = normalizeText(extractText(blockXml));
  if (!text) return null;

  const includeFullText = Boolean(options.includeFullText);
  const includeXml = Boolean(options.includeXml);
  const id = `p_${paragraphCount}`;

  return {
    id,
    blockId: id,
    type: "paragraph",
    text: truncate(text),
    fullText: includeFullText ? text : undefined,
    fullHtml: includeFullText ? extractHtml(blockXml) : undefined,
    textClusters: includeFullText ? extractTextClusters(blockXml) : undefined,
    list: extractListInfo(blockXml),
    position,
    xml: includeXml ? blockXml : undefined,
  };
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

function truncate(text) {
  if (text.length <= MAX_TEXT_LENGTH) return text;
  return `${text.slice(0, MAX_TEXT_LENGTH)}...`;
}

module.exports = {
  extractParagraph,
  extractListInfo,
};
