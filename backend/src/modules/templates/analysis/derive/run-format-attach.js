"use strict";

// Rich-text format inheritance: reads the DOCX's own run formatting and
// alignment from the semantic structure and returns HTML for the locked
// fields that render in the rich text editor.

const { runsToHtml, paragraphsToHtml } = require("../../docx/run-format-html");

// Paragraph-level HTML for a paragraph block: runs inline + text-align.
// Empty string when the block has no usable text.
function paragraphToHtml(block) {
  if (!block || !Array.isArray(block.runs)) return "";
  const paragraphs = [block, ...(block.extraParagraphs ?? [])];
  if (paragraphs.some(paragraph => paragraph.list)) return paragraphsToHtml([block]);
  const html = runsToHtml(block.runs, {
    align: block.align,
    extraParagraphs: block.extraParagraphs,
  });
  return html || "";
}

module.exports = { paragraphToHtml };
