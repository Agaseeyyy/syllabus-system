const { extractCells, extractRows } = require("./semantic-extractor");
const { replaceBlock, replaceNth } = require("./block-utils");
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

function replaceTableCellText(xml, blockId, rowIndex, cellIndex, value, options = {}) {
  if (!Number.isInteger(rowIndex) || !Number.isInteger(cellIndex)) return xml;

  return replaceBlock(xml, blockId, (tableXml) => {
    const rows = extractRows(tableXml);
    const rowXml = rows[rowIndex];
    if (!rowXml) return tableXml;

    const cells = extractCells(rowXml);
    const cellXml = cells[cellIndex];
    if (!cellXml) return tableXml;

    const nextCell = replaceTextRuns(cellXml, value, options);
    const nextRow = replaceNth(rowXml, cellXml, nextCell);
    return replaceNth(tableXml, rowXml, nextRow);
  });
}

function replaceTableCellTextClusters(xml, blockId, rowIndex, cellIndex, names) {
  if (!Number.isInteger(rowIndex) || !Number.isInteger(cellIndex)) return xml;

  return replaceBlock(xml, blockId, (tableXml) => {
    const rows = extractRows(tableXml);
    const rowXml = rows[rowIndex];
    if (!rowXml) return tableXml;

    const cells = extractCells(rowXml);
    const cellXml = cells[cellIndex];
    if (!cellXml) return tableXml;

    const nextCell = replaceTextClusters(cellXml, names.map((name) => `{${name}}`));
    const nextRow = replaceNth(rowXml, cellXml, nextCell);
    return replaceNth(tableXml, rowXml, nextRow);
  });
}

function replaceTableCellTextClusterValues(
  xml,
  blockId,
  rowIndex,
  cellIndex,
  variables,
) {
  if (!Number.isInteger(rowIndex) || !Number.isInteger(cellIndex)) return xml;

  return replaceBlock(xml, blockId, (tableXml) => {
    const rows = extractRows(tableXml);
    const rowXml = rows[rowIndex];
    if (!rowXml) return tableXml;

    const cells = extractCells(rowXml);
    const cellXml = cells[cellIndex];
    if (!cellXml) return tableXml;

    const nextCell = replaceTextClusterValues(cellXml, variables);
    const nextRow = replaceNth(rowXml, cellXml, nextCell);
    return replaceNth(tableXml, rowXml, nextRow);
  });
}

module.exports = {
  applyVariables,
};
