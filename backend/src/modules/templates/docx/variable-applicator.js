const { extractCells, extractRows, scanDocxBody } = require("./semantic-extractor");
const {
  applyBlockEdits,
  nthIndexOf,
  replaceBlock,
} = require("./block-utils");
const {
  replaceTextRuns,
  removeEmptyParagraphs,
  escapeXml,
  extractDominantRPr,
  stripBoldFromXml,
  replaceTextClusterValues,
  replaceTextClusters,
} = require("./xml-text-replacer");

function applyVariables(xml, variables) {
  let result = xml;
  const variablesBySource = new Map();

  for (const variable of variables) {
    const source = variable.source;
    if (variable.defaultOnly) continue;
    if (!variable.name || !source?.blockId) continue;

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
 * Applies section/range variables (references, rubric sections) after all
 * other variables and loops have been applied. Ranges may contain tables:
 * the tag is placed in the first paragraph of the range (or in a new
 * paragraph inserted before it when the range starts with a table), and the
 * remaining blocks are blanked in place so block ids stay stable.
 * Ranges are processed bottom-up so an inserted tag paragraph never shifts
 * the ids of ranges still waiting to be applied.
 */
function applyRangeVariables(xml, variables) {
  const rangeVariables = (variables ?? []).filter(
    (variable) =>
      variable?.name &&
      !variable.defaultOnly &&
      variable.source?.startBlockId &&
      variable.source?.endBlockId,
  );
  if (rangeVariables.length === 0) return xml;

  const blocks = scanDocxBody(xml, { includeXml: true }).sections;
  const position = (blockId) =>
    blocks.findIndex((block) => block.blockId === blockId);

  // Resolve every range against a single scan. Duplicate or overlapping
  // ranges (an analysis pass can emit the same section twice) would blank
  // already-processed blocks with stale indices, so the first occurrence of
  // each distinct range is kept and later overlapping ranges are dropped.
  const resolved = rangeVariables
    .map((variable) => ({
      variable,
      startIndex: position(variable.source.startBlockId),
      endIndex: position(variable.source.endBlockId),
    }))
    .filter(
      ({ startIndex, endIndex }) =>
        startIndex !== -1 && endIndex !== -1 && endIndex >= startIndex,
    )
    .sort((a, b) => b.startIndex - a.startIndex);

  const applied = [];
  const scheduled = [];
  for (const entry of resolved) {
    const overlaps = applied.some(
      ([start, end]) => entry.startIndex <= end && entry.endIndex >= start,
    );
    if (overlaps) continue;
    applied.push([entry.startIndex, entry.endIndex]);
    scheduled.push(entry);
  }

  let result = xml;
  for (const { variable, startIndex, endIndex } of scheduled) {
    result = replaceBlockRange(
      result,
      startIndex,
      endIndex,
      `{${variable.name}}`,
    );
  }

  return result;
}

/**
 * Replaces a whole block range (inclusive) with a single tag. The tag is
 * placed in the first block when it is a paragraph; otherwise a new tag
 * paragraph is inserted before the range. Every other block in the range is
 * blanked in place (paragraphs and tables become empty shells).
 */
function replaceBlockRange(xml, startIndex, endIndex, value) {
  const blocks = scanDocxBody(xml, { includeXml: true }).sections;

  let result = xml;
  if (blocks[startIndex].type !== "paragraph") {
    result = insertTagParagraph(result, blocks, startIndex, value);
  }

  const edits = [];
  for (let i = startIndex; i <= endIndex; i += 1) {
    const block = blocks[i];
    if (!block?.xml) continue;
    if (i === startIndex && block.type === "paragraph") {
      edits.push({
        index: i,
        replacement: stripBoldFromXml(replaceTextRuns(block.xml, value)),
      });
    } else if (block.type === "table") {
      // Remove the table entirely. A blanked table keeps its borders and
      // renders as an empty box in Word; collapsing the range already moves
      // its content into the rich-text tag, so the shell is dead weight.
      edits.push({ index: i, replacement: "" });
    } else {
      edits.push({ index: i, replacement: "" });
    }
  }

  return applyBlockEdits(result, blocks, edits);
}

function insertTagParagraph(xml, blocks, blockIndex, value) {
  const blockXml = blocks[blockIndex]?.xml;
  if (!blockXml) return xml;

  let occurrence = 1;
  for (let i = 0; i < blockIndex; i += 1) {
    if (blocks[i]?.xml === blockXml) occurrence += 1;
  }
  const at = nthIndexOf(xml, blockXml, occurrence);
  if (at === -1) return xml;

  const pPrMatch = stripBoldFromXml(
    blockXml.match(/<w:pPr\b[\s\S]*?<\/w:pPr>/)?.[0] || "<w:pPr/>",
  );
  const rPr = stripBoldFromXml(extractDominantRPr(blockXml));
  const run = `<w:p>${pPrMatch}<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(
    value,
  )}</w:t></w:r></w:p>`;
  return `${xml.slice(0, at)}${run}${xml.slice(at)}`;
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

    const taggedCell = removeEmptyParagraphs(
      stripBoldFromXml(replaceTextRuns(spanCells[0], value)),
    );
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
  applyRangeVariables,
  applyVariables,
};
