const { extractCells, extractRows, scanDocxBody } = require("./semantic-extractor");
const {
  applyBlockEdits,
  blankParagraph,
  nthIndexOf,
  replaceBlock,
  replaceNth,
} = require("./block-utils");
const { replaceTextRuns, removeEmptyParagraphs } = require("./xml-text-replacer");
const {
  replaceTextClusterValues,
  replaceTextClusters,
} = require("./xml-text-replacer");

function applyVariables(xml, variables) {
  let result = xml;
  const variablesBySource = new Map();

  for (const variable of variables) {
    const source = variable.source;
    if (variable.defaultOnly) continue;
    if (!variable.name || !source) continue;

    // Section/range variable: replaces a whole block range with one tag
    // (e.g. a categorized references section the user fills with rich text).
    if (source.startBlockId && source.endBlockId) {
      result = replaceBlockRange(
        result,
        source.startBlockId,
        source.endBlockId,
        `{${variable.name}}`,
      );
      continue;
    }

    if (!source.blockId) continue;

    const key = [
      source.blockId,
      source.rowIndex ?? "",
      source.cellIndex ?? "",
    ].join(":");
    const existing = variablesBySource.get(key);
    if (existing) {
      existing.items.push(variable);
    } else {
      variablesBySource.set(key, {
        source,
        items: [variable],
      });
    }
  }

  for (const { source, items } of variablesBySource.values()) {
    const seen = new Set();
    const uniqueNames = items
      .map((item) => item.name)
      .filter((name) => {
        if (seen.has(name)) return false;
        seen.add(name);
        return true;
      });
    const tag = uniqueNames.map((name) => `{${name}}`).join(" ");
    if (source.blockId.startsWith("p_")) {
      const clusteredItems = items.filter((item) =>
        Number.isInteger(item.source?.clusterIndex),
      );
      if (clusteredItems.length > 0) {
        result = replaceParagraphTextClusterValues(
          result,
          source.blockId,
          clusteredItems,
        );
        continue;
      }

      result =
        uniqueNames.length > 1
          ? replaceParagraphTextClusters(result, source.blockId, uniqueNames)
          : replaceParagraphText(result, source.blockId, tag, {
              preserveLabel: true,
            });
    } else if (source.blockId.startsWith("tbl_")) {
      const clusteredItems = items.filter((item) =>
        Number.isInteger(item.source?.clusterIndex),
      );
      if (clusteredItems.length > 0) {
        result = replaceTableCellTextClusterValues(
          result,
          source.blockId,
          source.rowIndex,
          source.cellIndex,
          clusteredItems,
        );
        continue;
      }

      const cellEndIndex = items[0]?.source?.cellEndIndex;
      if (
        uniqueNames.length === 1 &&
        Number.isInteger(cellEndIndex) &&
        cellEndIndex > source.cellIndex
      ) {
        result = replaceTableCellRange(
          result,
          source.blockId,
          source.rowIndex,
          source.cellIndex,
          cellEndIndex,
          tag,
        );
        continue;
      }

      result =
        uniqueNames.length > 1
          ? replaceTableCellTextClusters(
              result,
              source.blockId,
              source.rowIndex,
              source.cellIndex,
              uniqueNames,
            )
          : replaceTableCellText(
              result,
              source.blockId,
              source.rowIndex,
              source.cellIndex,
              tag,
              { preserveLabel: true },
            );
    }
  }

  return result;
}

/**
 * Replaces a whole block range (inclusive) with a single tag placed in the
 * first block; every other block in the range is removed. Used for
 * rich-text section variables.
 */
function replaceBlockRange(xml, startBlockId, endBlockId, value) {
  const blocks = scanDocxBody(xml, { includeXml: true }).sections;
  const startIndex = blocks.findIndex(
    (block) => block.blockId === startBlockId,
  );
  const endIndex = blocks.findIndex((block) => block.blockId === endBlockId);
  if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) return xml;

  const range = blocks.slice(startIndex, endIndex + 1);
  if (range.some((block) => block.type !== "paragraph" || !block.xml)) return xml;

  const edits = [
    {
      index: startIndex,
      replacement: replaceTextRuns(blocks[startIndex].xml, value),
    },
  ];
  for (let i = startIndex + 1; i <= endIndex; i += 1) {
    edits.push({ index: i, replacement: blankParagraph(blocks[i].xml) });
  }

  return applyBlockEdits(xml, blocks, edits);
}

function replaceParagraphText(xml, blockId, value, options = {}) {
  return replaceBlock(xml, blockId, (blockXml) =>
    replaceTextRuns(blockXml, value, options),
  );
}

function replaceParagraphTextClusters(xml, blockId, names) {
  return replaceBlock(xml, blockId, (blockXml) =>
    replaceTextClusters(blockXml, names.map((name) => `{${name}}`)),
  );
}

function replaceParagraphTextClusterValues(xml, blockId, variables) {
  return replaceBlock(xml, blockId, (blockXml) =>
    replaceTextClusterValues(blockXml, variables),
  );
}

function replaceTableCell(xml, blockId, rowIndex, cellIndex, transform) {
  if (!Number.isInteger(rowIndex) || !Number.isInteger(cellIndex)) return xml;
  return replaceBlock(xml, blockId, (tableXml) => {
    const rows = extractRows(tableXml);
    const rowXml = rows[rowIndex];
    if (!rowXml) return tableXml;
    const cells = extractCells(rowXml);
    const cellXml = cells[cellIndex];
    if (!cellXml) return tableXml;
    const nextCell = removeEmptyParagraphs(transform(cellXml));

    let cellOccurrence = 1;
    for (let j = 0; j < cellIndex; j += 1) {
      if (cells[j] === cellXml) cellOccurrence += 1;
    }
    const cellAt = nthIndexOf(rowXml, cellXml, cellOccurrence);
    if (cellAt === -1) return tableXml;
    const nextRow = `${rowXml.slice(0, cellAt)}${nextCell}${rowXml.slice(
      cellAt + cellXml.length,
    )}`;

    // Tables can contain identical rows (e.g. repeated label/value pairs), so
    // target the row by its position instead of the first XML match.
    let occurrence = 1;
    for (let i = 0; i < rowIndex; i += 1) {
      if (rows[i] === rowXml) occurrence += 1;
    }
    const rowStart = nthIndexOf(tableXml, rowXml, occurrence);
    if (rowStart === -1) return tableXml;

    return `${tableXml.slice(0, rowStart)}${nextRow}${tableXml.slice(
      rowStart + rowXml.length,
    )}`;
  });
}

/**
 * Replaces a run of consecutive cells in one row with a single tag. The
 * covered cells are merged into one cell (gridSpan) so the value keeps the
 * original column width instead of wrapping inside a narrow cell, and empty
 * paragraph shells left behind by tag replacement are removed.
 */
function replaceTableCellRange(xml, blockId, rowIndex, cellIndex, cellEndIndex, value) {
  if (!Number.isInteger(rowIndex) || !Number.isInteger(cellIndex)) return xml;
  return replaceBlock(xml, blockId, (tableXml) => {
    const rows = extractRows(tableXml);
    const rowXml = rows[rowIndex];
    if (!rowXml) return tableXml;
    const cells = extractCells(rowXml);
    const end = Math.min(cellEndIndex, cells.length - 1);
    if (cellIndex > end) return tableXml;

    const spanCells = cells.slice(cellIndex, end + 1);
    let gridSpan = 0;
    for (const cellXml of spanCells) {
      const match = cellXml.match(/<w:gridSpan\s+w:val="(\d+)"/);
      gridSpan += match ? parseInt(match[1], 10) : 1;
    }

    const taggedCell = removeEmptyParagraphs(replaceTextRuns(spanCells[0], value));
    let mergedCell = taggedCell;
    if (gridSpan > 1) {
      if (mergedCell.includes("<w:gridSpan")) {
        mergedCell = mergedCell.replace(
          /<w:gridSpan\s+w:val="\d+"/,
          `<w:gridSpan w:val="${gridSpan}"`,
        );
      } else {
        mergedCell = mergedCell.replace(
          "<w:tcPr>",
          `<w:tcPr><w:gridSpan w:val="${gridSpan}"/>`,
        );
      }
    }

    const spanXml = spanCells.join("");
    const spanAt = rowXml.indexOf(spanXml);
    if (spanAt === -1) return tableXml;
    const nextRow = `${rowXml.slice(0, spanAt)}${mergedCell}${rowXml.slice(
      spanAt + spanXml.length,
    )}`;

    let occurrence = 1;
    for (let i = 0; i < rowIndex; i += 1) {
      if (rows[i] === rowXml) occurrence += 1;
    }
    const rowStart = nthIndexOf(tableXml, rowXml, occurrence);
    if (rowStart === -1) return tableXml;

    return `${tableXml.slice(0, rowStart)}${nextRow}${tableXml.slice(
      rowStart + rowXml.length,
    )}`;
  });
}

function replaceTableCellText(xml, blockId, rowIndex, cellIndex, value, options = {}) {
  return replaceTableCell(xml, blockId, rowIndex, cellIndex, (cellXml) =>
    replaceTextRuns(cellXml, value, options),
  );
}

function replaceTableCellTextClusters(xml, blockId, rowIndex, cellIndex, names) {
  return replaceTableCell(xml, blockId, rowIndex, cellIndex, (cellXml) =>
    replaceTextClusters(cellXml, names.map((name) => `{${name}}`)),
  );
}

function replaceTableCellTextClusterValues(xml, blockId, rowIndex, cellIndex, variables) {
  return replaceTableCell(xml, blockId, rowIndex, cellIndex, (cellXml) =>
    replaceTextClusterValues(cellXml, variables),
  );
}

module.exports = {
  applyVariables,
};
