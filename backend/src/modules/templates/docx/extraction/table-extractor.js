"use strict";

const { extractText, normalizeText } = require("./text-formatter");
const { extractHtml } = require("./html-formatter");
const { MAX_TEXT_LENGTH } = require("../../utils/constants");

/**
 * Build a table section from a single `<w:tbl>` block.
 *
 * Always returns a section (even for tables without rows) so that
 * callers can preserve table positions in the semantic structure.
 *
 * Grid columns are expanded from gridSpan so that headerTexts and
 * cellPreview always have a consistent column count matching the
 * underlying grid.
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

  const expandedRows = rowCells.map((cells) => expandGridSpanCells(cells));
  const expandedTextRows = expandedRows.map((row) =>
    row.map((cellXml) => normalizeText(extractText(cellXml))),
  );
  const rawCellGridSpans = rowCells.map((cells) =>
    cells.map((cellXml) => {
      const match = cellXml.match(/<w:gridSpan\s+w:val="(\d+)"/);
      return match ? parseInt(match[1], 10) : 1;
    }),
  );

  const cols = Math.max(0, ...expandedTextRows.map((row) => row.length));
  const headerRow = detectHeaderRow(expandedTextRows);

  return {
    id,
    blockId: id,
    type: "table",
    rows: expandedTextRows.length,
    cols,
    headerTexts: headerRow.map(truncate),
    cellPreview: expandedTextRows.slice(0, 5).map((row) => row.map(truncate)),
    fullRows: includeFullText ? expandedTextRows : undefined,
    fullRowsHtml: includeFullText
      ? expandedRows.map((row) => row.map(extractHtml))
      : undefined,
    rawCellGridSpans,
    repeatable: expandedTextRows.length > 2,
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

  const headerRegex = new RegExp(
    [
      "core values",
      "learning outcomes",
      "program educational",
      "program outcomes",
      "course outcomes",
      "duration",
      "assessment",
      "grading period",
      "criteria",
      "intended learning",
    ].join("|"),
    "i",
  );

  const candidates = wideRows.filter((row) =>
    row.some((cell) => headerRegex.test(cell)),
  );

  if (candidates.length === 0) return wideRows[0];

  return (
    candidates.find((row) => {
      const nonEmpty = row.filter((cell) => cell.trim().length > 0).length;
      return nonEmpty >= 2;
    }) ?? candidates[0]
  );
}

function truncate(text) {
  if (text.length <= MAX_TEXT_LENGTH) return text;
  return `${text.slice(0, MAX_TEXT_LENGTH)}...`;
}

function expandGridSpanCells(cells) {
  const expanded = [];
  for (const cellXml of cells) {
    const gridSpan = parseInt(
      (cellXml.match(/<w:gridSpan\s+w:val="(\d+)"/) || [, "1"])[1],
      10,
    );
    expanded.push(cellXml);
    for (let i = 1; i < gridSpan; i++) {
      const emptyCell = cellXml
        .replace(/<w:t[^>]*>[^<]*<\/w:t>/g, "")
        .replace(
          /<w:gridSpan\s+w:val="\d+"/,
          '<w:gridSpan w:val="1"',
        );
      expanded.push(emptyCell);
    }
  }
  return expanded;
}

module.exports = {
  extractTable,
  extractRows,
  extractCells,
};
