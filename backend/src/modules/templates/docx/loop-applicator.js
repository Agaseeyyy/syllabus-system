const { extractCells, extractRows, scanDocxBody } = require("./semantic-extractor");
const {
  applyBlockEdits,
  blankParagraph,
  replaceBlock,
  replaceNth,
} = require("./block-utils");
const { replaceTextRuns, escapeXml } = require("./xml-text-replacer");
const { isTemplateControlField } = require("../structure/field-helpers");
const { ROW_CONDITION_RULES } = require("../utils/constants");

function applyLoops(xml, loops) {
  let result = xml;
  const blockLoops = [];
  const loopsByTable = new Map();

  for (const loop of loops) {
    const tableBlockId = loop.source?.tableBlockId;
    const rowIndex = loop.source?.templateRowIndex;
    if (!loop.name) continue;
    if (loop.defaultOnly) continue;

    if (tableBlockId && Number.isInteger(rowIndex)) {
      if (!loopsByTable.has(tableBlockId)) {
        loopsByTable.set(tableBlockId, []);
      }
      loopsByTable.get(tableBlockId).push(loop);
      continue;
    }

    if (loop.source?.startBlockId && loop.source?.endBlockId) {
      blockLoops.push(loop);
    }
  }

  // A table can hold several sequential data blocks (e.g. program outcomes
  // rows followed by course outcome rows). Process each table's loops from
  // the highest row index down so earlier indices stay valid, and bound
  // every loop to its own row block (ending at the next block's sub-header
  // row) so the other blocks' rows survive.
  for (const tableLoops of loopsByTable.values()) {
    const sorted = [...tableLoops].sort(
      (a, b) => b.source.templateRowIndex - a.source.templateRowIndex,
    );
    for (let i = 0; i < sorted.length; i += 1) {
      const loop = sorted[i];
      const blockEnd =
        i === 0
          ? undefined
          : sorted[i - 1].source.templateRowIndex - 1;
      result = replaceLoopRow(
        result,
        loop.source.tableBlockId,
        loop.source.templateRowIndex,
        loop,
        blockEnd,
      );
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

function buildGridToRawMapping(cells) {
  const mapping = [];
  for (let i = 0; i < cells.length; i++) {
    const gridSpan = parseInt(
      (cells[i].match(/<w:gridSpan\s+w:val="(\d+)"/) || ["", "1"])[1],
      10,
    );
    for (let g = 0; g < gridSpan; g++) {
      mapping.push(i);
    }
  }
  return mapping;
}

function replaceTableRows(tableXml, rows) {
  const firstRow = tableXml.indexOf("<w:tr");
  const lastRowEnd = tableXml.lastIndexOf("</w:tr>");
  if (firstRow === -1 || lastRowEnd === -1) return tableXml;

  const end = lastRowEnd + "</w:tr>".length;
  return `${tableXml.slice(0, firstRow)}${rows.join("")}${tableXml.slice(end)}`;
}

function replaceLoopRow(xml, blockId, rowIndex, loop, blockEndRowIndex) {
  return replaceBlock(xml, blockId, (tableXml) => {
    const rows = extractRows(tableXml);
    const rowXml = rows[rowIndex];
    if (!rowXml) return tableXml;

    const cells = extractCells(rowXml);
    if (cells.length === 0) return tableXml;

    const gridToRaw = buildGridToRawMapping(cells);
    const fieldsByCell = new Map();
    for (const field of loop.fields ?? []) {
      if (
        !field?.name ||
        isTemplateControlField(field.name) ||
        !Number.isInteger(field.cellIndex) ||
        field.cellIndex < 0
      ) {
        continue;
      }
      const rawIdx = gridToRaw[field.cellIndex];
      if (rawIdx === undefined || rawIdx >= cells.length) continue;
      if (!fieldsByCell.has(rawIdx)) {
        fieldsByCell.set(rawIdx, `{${field.name}}`);
      }
    }
    if (fieldsByCell.size === 0) return tableXml;

    const applicableRules = getLoopConditionRules(loop);
    const blockRows = Number.isInteger(blockEndRowIndex)
      ? rows.slice(0, blockEndRowIndex)
      : rows;
    const variantRows = findConditionVariantRows(
      blockRows,
      rowIndex,
      applicableRules,
    );

    let nextRow = rowXml;
    const firstFieldCell = Math.min(...fieldsByCell.keys());
    const lastFieldCell = Math.max(...fieldsByCell.keys());
    const hasVariants = variantRows.length > 0;
    const complementField = applicableRules[0]?.complement;

    cells.forEach((cellXml, cellIndex) => {
      let value = fieldsByCell.get(cellIndex) ?? "";
      if (cellIndex === firstFieldCell) {
        if (hasVariants && complementField) {
          value = `{#${loop.name}}{#${complementField}}${value}`;
        } else {
          value = `{#${loop.name}}${value}`;
        }
      }
      if (cellIndex === lastFieldCell) {
        if (hasVariants && complementField) {
          value = `${value}{/${complementField}}`;
        } else {
          value = `${value}{/${loop.name}}`;
        }
      }
      if (!value) return;

      const taggedCell = replaceTextRuns(cellXml, value);
      const cleanedCell = removeEmptyParagraphs(taggedCell);
      nextRow = replaceNth(nextRow, cellXml, cleanedCell);
    });

    const keptRows = rows.slice(0, rowIndex);
    keptRows.push(nextRow);

    for (const variant of variantRows) {
      keptRows.push(
        tagConditionRow(variant.rowXml, loop, variant.rule, fieldsByCell),
      );
    }

    // Preserve any rows that belong to later blocks (sub-headers and their
    // data rows) instead of dropping the whole table tail.
    if (blockEndRowIndex !== undefined && blockEndRowIndex < rows.length) {
      keptRows.push(...rows.slice(blockEndRowIndex));
    }

    return replaceTableRows(tableXml, keptRows);
  });
}

function getLoopConditionRules(loop) {
  const fieldNames = new Set((loop.fields ?? []).map((f) => f.name));
  return ROW_CONDITION_RULES.filter((rule) => fieldNames.has(rule.field));
}

function findConditionVariantRows(rows, startIndex, rules) {
  const variants = [];
  for (const rule of rules) {
    for (let i = startIndex + 1; i < rows.length; i++) {
      if (isConditionRow(rows[i], rule.pattern)) {
        variants.push({ rowXml: rows[i], rule, rowIndex: i });
        break;
      }
    }
  }
  return variants;
}

function isConditionRow(rowXml, pattern) {
  const matches = [...rowXml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)];
  const text = matches.map((m) => m[1] ?? "").join("");
  return pattern.test(text);
}

function tagConditionRow(rowXml, loop, rule, fieldsByCell) {
  const cells = extractCells(rowXml);
  if (cells.length === 0) return rowXml;

  let nextRow = rowXml;
  const firstCellIndex = 0;
  const lastCellIndex = cells.length - 1;

  cells.forEach((cellXml, cellIndex) => {
    let cell = cellXml;

    if (fieldsByCell.has(cellIndex) && !cellIsMerged(cellXml)) {
      cell = replaceTextRuns(cellXml, fieldsByCell.get(cellIndex));
      cell = removeEmptyParagraphs(cell);
    }

    if (cellIndex === firstCellIndex) {
      cell = insertTagInCell(cell, `{#${rule.field}}`, "start");
    }
    if (cellIndex === lastCellIndex) {
      cell = insertTagInCell(cell, `{/${rule.field}}{/${loop.name}}`, "end");
    }

    if (cell !== cellXml) {
      nextRow = replaceNth(nextRow, cellXml, cell);
    }
  });

  return nextRow;
}

function cellIsMerged(cellXml) {
  return /<w:gridSpan\s+w:val="[2-9]\d*"\s*\/>/.test(cellXml);
}

function insertTagInCell(cellXml, tag, position) {
  const escapedTag = escapeXml(tag);
  const run = `<w:r><w:t xml:space="preserve">${escapedTag}</w:t></w:r>`;

  if (position === "start") {
    const match = cellXml.match(/<w:p\b[^>]*>/);
    if (match) {
      const index = (match.index ?? 0) + match[0].length;
      return cellXml.slice(0, index) + run + cellXml.slice(index);
    }
  } else {
    const index = cellXml.lastIndexOf("</w:p>");
    if (index !== -1) {
      return cellXml.slice(0, index) + run + cellXml.slice(index);
    }
  }

  return cellXml;
}

function insertFlatLoopTags(result, blocks, rangeStart, rangeEnd, loop) {
  const names = (loop.fields ?? [])
    .filter((field) => field?.name && !String(field.name).startsWith("show_"))
    .map((field) => field.name);
  if (names.length === 0) return result;

  const taggedValue = `{#${loop.name}}${names.map((n) => `{${n}}`).join(" ")}{/${loop.name}}`;
  const edits = [
    {
      index: rangeStart,
      replacement: replaceTextRuns(blocks[rangeStart].xml, taggedValue),
    },
  ];
  for (let i = rangeStart + 1; i <= rangeEnd; i += 1) {
    edits.push({ index: i, replacement: blankParagraph(blocks[i].xml) });
  }

  return applyBlockEdits(result, blocks, edits);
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

  const nestedLoops = loop.nestedLoops ?? [];
  if (nestedLoops.length === 0) {
    return insertFlatLoopTags(xml, blocks, startIndex, endIndex, loop);
  }

  const nested = nestedLoops[0];
  const childFieldName = firstContentFieldName(nested);
  if (!childFieldName) {
    return insertFlatLoopTags(xml, blocks, startIndex, endIndex, loop);
  }

  const childStartIdx = range.findIndex(
    (b) => b.blockId === nested.source?.startBlockId,
  );
  const childEndIdx = range.findIndex(
    (b) => b.blockId === nested.source?.endBlockId,
  );

  if (childStartIdx === -1 || childEndIdx === -1) {
    return insertFlatLoopTags(xml, blocks, startIndex, endIndex, loop);
  }

  const edits = [];
  for (let i = 0; i < range.length; i++) {
    const block = range[i];
    const blockIndex = startIndex + i;
    const inChildRange = i >= childStartIdx && i <= childEndIdx;

    if (i === 0) {
      const taggedValue = `{#${loop.name}}{${fieldName}}`;
      edits.push({
        index: blockIndex,
        replacement: replaceTextRuns(block.xml, taggedValue),
      });
    } else if (i === childStartIdx) {
      const tag = escapeXml(`{#${nested.name}}{${childFieldName}}`);
      const run = `<w:r><w:t xml:space="preserve">${tag}</w:t></w:r>`;
      const taggedBlock = block.xml.includes("</w:p>")
        ? block.xml.replace("</w:p>", `${run}</w:p>`)
        : block.xml;
      edits.push({ index: blockIndex, replacement: taggedBlock });
    } else if (i === childEndIdx) {
      const tag = escapeXml(`{/${nested.name}}`);
      const run = `<w:r><w:t xml:space="preserve">${tag}</w:t></w:r>`;
      const taggedBlock = block.xml.includes("</w:p>")
        ? block.xml.replace("</w:p>", `${run}</w:p>`)
        : block.xml;
      edits.push({ index: blockIndex, replacement: taggedBlock });
    } else if (i === range.length - 1) {
      const taggedValue = `{/${loop.name}}`;
      edits.push({
        index: blockIndex,
        replacement: replaceTextRuns(block.xml, taggedValue),
      });
    } else if (!inChildRange) {
      edits.push({ index: blockIndex, replacement: blankParagraph(block.xml) });
    }
  }

  return applyBlockEdits(xml, blocks, edits);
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

    let result = paragraph;

    result = result.replace(/<w:ind\b[^/]*\/>\s*/g, "");

    result = stripLoopTagNumPr(result);

    return result;
  });
}


// Strip inherited Word list numbering (numPr) from loop control tags so
// {#classroom_policies} doesn't render as "1. {#classroom_policies}" in Word.
function stripLoopTagNumPr(paragraph) {
  const texts = [...paragraph.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)];
  const visibleText = texts.map((m) => m[1] ?? "").join("").trim();
  const isLoopTagOnly = /^\{[#/]|^\{show_|^\{\/show_/.test(visibleText);
  if (!isLoopTagOnly) return paragraph;
  return paragraph.replace(/<w:numPr>[\s\S]*?<\/w:numPr>\s*/g, "");
}

module.exports = {
  applyLoops,
};
