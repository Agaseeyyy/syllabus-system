"use strict";

const { extractText, normalizeText } = require("./text-formatter");
const { extractHtml } = require("./html-formatter");
const { MAX_TEXT_LENGTH } = require("../../utils/constants");

/**
 * Build a table section from a single `<w:tbl>` block.
 *
 * Always returns a section (even for tables without rows) so that
 * callers can preserve table positions in the semantic structure.
 */
function extractTable(blockXml, tableCount, position, options = {}) {
  const includeFullText = Boolean(options.includeFullText);
  const includeXml = Boolean(options.includeXml);
  const id = `tbl_${tableCount}`;

  const rows = extractRows(blockXml);
  const rowCells = rows.map((rowXml) => extractCells(rowXml));
  const tableRows = rowCells.map((cells) =>
    cells.map((cellXml) => normalizeText(extractText(cellXml))),
  );

  return {
    id,
    blockId: id,
    type: "table",
    rows: tableRows.length,
    cols: Math.max(0, ...tableRows.map((row) => row.length)),
    headerTexts: detectHeaderRow(tableRows).map(truncate),
    cellPreview: tableRows.slice(0, 5).map((row) => row.map(truncate)),
    fullRows: includeFullText ? tableRows : undefined,
    fullRowsHtml: includeFullText
      ? rowCells.map((cells) => cells.map(extractHtml))
      : undefined,
    repeatable: tableRows.length > 2,
    position,
    xml: includeXml ? blockXml : undefined,
  };
}

function extractRows(tableXml) {
  return tableXml.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) ?? [];
}

function extractCells(rowXml) {
  return rowXml.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) ?? [];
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

function truncate(text) {
  if (text.length <= MAX_TEXT_LENGTH) return text;
  return `${text.slice(0, MAX_TEXT_LENGTH)}...`;
}

module.exports = {
  extractTable,
  extractRows,
  extractCells,
};
