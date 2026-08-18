"use strict";

const { extractText, extractRunText, normalizeText } = require("./text-formatter");

/**
 * Convert DOCX XML fragments to simplified HTML for the semantic
 * structure. The output is used both for live preview and for
 * round-tripping template fields back into OOXML.
 *
 * Note: `extractHtml` returns the normalized plain text (not HTML)
 * when the source XML has no formatting, indentation, or list
 * markup. Callers that always expect valid HTML should handle that
 * case (e.g. wrap the result in `<p>` tags themselves).
 */

function extractHtml(xml) {
  const paragraphs = xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) ?? [];
  if (paragraphs.length === 0) return "";

  const items = [];
  let currentList = null;

  for (const paragraph of paragraphs) {
    const inner = runsToHtml(paragraph);
    if (!inner) continue;

    const numPr = paragraph.match(/<w:numPr>[\s\S]*?<\/w:numPr>/);
    if (numPr) {
      const isBullet =
        /bullet/i.test(numPr[0]) ||
        /[\u2022\u2023\u25E6\u2043\u2219]/.test(inner);
      const listTag = isBullet ? "ul" : "ol";

      if (!currentList || currentList.tag !== listTag) {
        if (currentList) {
          items.push(
            `<${currentList.tag}>${currentList.items.join("")}</${currentList.tag}>`,
          );
        }
        currentList = { tag: listTag, items: [] };
      }
      currentList.items.push(`<li>${inner}</li>`);
    } else {
      if (currentList) {
        items.push(
          `<${currentList.tag}>${currentList.items.join("")}</${currentList.tag}>`,
        );
        currentList = null;
      }
      const style = extractIndentStyle(paragraph);
      items.push(style ? `<p style="${style}">${inner}</p>` : `<p>${inner}</p>`);
    }
  }

  if (currentList) {
    items.push(
      `<${currentList.tag}>${currentList.items.join("")}</${currentList.tag}>`,
    );
  }

  const html = items.join("");
  const text = normalizeText(extractText(xml));

  if (!html || !hasFormattingXml(xml)) {
    return text;
  }

  return html;
}

function extractIndentStyle(paragraphXml) {
  const indMatch = paragraphXml.match(/<w:ind\b[^>]*>/i);
  if (!indMatch) return "";

  const leftMatch = indMatch[0].match(/w:left="(\d+(?:\.\d+)?)"/i);
  if (!leftMatch) return "";

  const twips = Number.parseFloat(leftMatch[1]);
  if (!twips || twips <= 0) return "";

  const px = twips / 15;
  return `padding-left: ${Math.round(px * 10) / 10}px;`;
}

function runsToHtml(xml) {
  let html = "";
  const runRegex = /<w:r\b[\s\S]*?<\/w:r>/g;
  let match;

  while ((match = runRegex.exec(xml)) !== null) {
    const runXml = match[0];
    const text = extractRunText(runXml);
    if (!text) continue;

    const formatted = applyHtmlFormatting(escapeHtml(text), runXml);
    html += formatted.replace(/\n/g, "<br>");
  }

  return html;
}

function applyHtmlFormatting(value, runXml) {
  let next = value;
  if (/<w:b\b[^>]*\/>|<w:b\b[\s\S]*?<\/w:b>/.test(runXml)) {
    next = `<strong>${next}</strong>`;
  }
  if (/<w:i\b[^>]*\/>|<w:i\b[\s\S]*?<\/w:i>/.test(runXml)) {
    next = `<em>${next}</em>`;
  }
  if (/<w:u\b/.test(runXml)) {
    next = `<u>${next}</u>`;
  }
  if (/<w:strike\b/.test(runXml)) {
    next = `<s>${next}</s>`;
  }
  return next;
}

function hasFormattingXml(xml) {
  return /<w:(b|i|u|strike)\b|<w:br\b|<w:numPr\b|<w:ind\b/.test(xml);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function stripHtml(value) {
  return String(value).replace(/<br\s*\/?>/g, "\n").replace(/<[^>]+>/g, "");
}

module.exports = {
  extractHtml,
  extractIndentStyle,
  runsToHtml,
  applyHtmlFormatting,
  hasFormattingXml,
  escapeHtml,
  stripHtml,
};
