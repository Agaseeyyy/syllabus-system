const { extractCells, extractRows, scanDocxBody } = require("./semantic-extractor");
const { replaceBlock, replaceNth } = require("./block-utils");
const { replaceTextRuns } = require("./xml-text-replacer");

function applyLoops(xml, loops) {
  let result = xml;
  const blockLoops = [];

  for (const loop of loops) {
    const tableBlockId = loop.source?.tableBlockId;
    const rowIndex = loop.source?.templateRowIndex;
    if (!loop.name) continue;
    if (loop.defaultOnly) continue;

    if (tableBlockId && Number.isInteger(rowIndex)) {
      result = replaceLoopRow(result, tableBlockId, rowIndex, loop);
      continue;
    }

    if (loop.source?.startBlockId && loop.source?.endBlockId) {
      blockLoops.push(loop);
    }
  }

  blockLoops
    .sort(
      (a, b) =>
        blockOrder(b.source.startBlockId) - blockOrder(a.source.startBlockId),
    )
    .forEach((loop) => {
      result = replaceBlockLoop(result, loop);
    });

  return result;
}

function blockOrder(blockId) {
  return Number.parseInt(String(blockId ?? "").replace(/^\D+/, ""), 10) || 0;
}

function replaceTableRows(tableXml, rows) {
  const firstRow = tableXml.indexOf("<w:tr");
  const lastRowEnd = tableXml.lastIndexOf("</w:tr>");
  if (firstRow === -1 || lastRowEnd === -1) return tableXml;

  const end = lastRowEnd + "</w:tr>".length;
  return `${tableXml.slice(0, firstRow)}${rows.join("")}${tableXml.slice(end)}`;
}

function replaceLoopRow(xml, blockId, rowIndex, loop) {
  return replaceBlock(xml, blockId, (tableXml) => {
    const rows = extractRows(tableXml);
    const rowXml = rows[rowIndex];
    if (!rowXml) return tableXml;

    const cells = extractCells(rowXml);
    if (cells.length === 0) return tableXml;

    const fieldsByCell = new Map();
    for (const field of loop.fields ?? []) {
      if (
        !field?.name ||
        !Number.isInteger(field.cellIndex) ||
        field.cellIndex < 0 ||
        field.cellIndex >= cells.length
      ) {
        continue;
      }
      fieldsByCell.set(field.cellIndex, `{${field.name}}`);
    }
    if (fieldsByCell.size === 0) return tableXml;

    let nextRow = rowXml;
    const firstFieldCell = Math.min(...fieldsByCell.keys());
    const lastFieldCell = Math.max(...fieldsByCell.keys());

    cells.forEach((cellXml, cellIndex) => {
      let value = fieldsByCell.get(cellIndex) ?? "";
      if (cellIndex === firstFieldCell) value = `{#${loop.name}}${value}`;
      if (cellIndex === lastFieldCell) value = `${value}{/${loop.name}}`;
      if (!value) return;

      const taggedCell = replaceTextRuns(cellXml, value);
      const cleanedCell = removeEmptyParagraphs(taggedCell);
      nextRow = replaceNth(nextRow, cellXml, cleanedCell);
    });

    const keptRows = rows.slice(0, rowIndex);
    keptRows.push(nextRow);
    return replaceTableRows(tableXml, keptRows);
  });
}

function replaceBlockLoop(xml, loop) {
  const blocks = scanDocxBody(xml, { includeXml: true }).sections;
  const startIndex = blocks.findIndex(
    (block) => block.blockId === loop.source.startBlockId,
  );
  const endIndex = blocks.findIndex(
    (block) => block.blockId === loop.source.endBlockId,
  );
  if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) return xml;

  const range = blocks.slice(startIndex, endIndex + 1);
  if (range.some((block) => block.type !== "paragraph" || !block.xml)) return xml;

  const fieldName = firstContentFieldName(loop);
  if (!fieldName) return xml;

  const taggedValue = `{#${loop.name}}{${fieldName}}{/${loop.name}}`;
  let result = replaceNth(
    xml,
    range[0].xml,
    replaceTextRuns(range[0].xml, taggedValue),
  );

  for (const block of range.slice(1)) {
    result = replaceNth(result, block.xml, "");
  }

  return result;
}

function firstContentFieldName(loop) {
  return (loop.fields ?? []).find(
    (field) => field?.name && !String(field.name).startsWith("show_"),
  )?.name;
}

function removeEmptyParagraphs(xml) {
  return xml.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (paragraph) => {
    const textContent = paragraph.replace(
      /<w:tab\s*\/>/g,
      "\t",
    );
    const texts = [...textContent.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)];
    const visibleText = texts
      .map((match) => match[1])
      .join("")
      .trim();

    if (visibleText.length === 0) {
      return "";
    }

    // Strip leftover indentation from the placeholder paragraph so generated
    // content starts unindented; field-specific indentation is applied during
    // HTML-to-OOXML conversion (e.g. core_values lettered items).
    return paragraph.replace(/<w:ind\b[^/]*\/>\s*/g, "");
  });
}

module.exports = {
  applyLoops,
};
