const { extractCells, extractRows } = require("./semantic-extractor");
const { nthIndexOf, replaceBlock, replaceNth } = require("./block-utils");
const {
  replaceTextClusterValues,
  replaceTextClusters,
  replaceTextRuns,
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
    const nextCell = transform(cellXml);
    const nextRow = replaceNth(rowXml, cellXml, nextCell);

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
