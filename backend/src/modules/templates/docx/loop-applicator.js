const { extractCells, extractRows, scanDocxBody } = require("./semantic-extractor");
const {
  applyBlockEdits,
  blankParagraph,
  replaceBlock,
  replaceNth,
} = require("./block-utils");
const { replaceTextRuns, removeEmptyParagraphs, extractDominantRPr } = require("./xml-text-replacer");
const { isTemplateControlField, isTrueColumnHeaderRow } = require("../structure/field-helpers");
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
  // rows followed by course outcome rows), each owned by one loop. Process
  // each table's loops together in a single pass so we can decide, for every
  // source row, whether it survives — without the index-shift hazards of
  // editing the table iteratively.
  for (const tableLoops of loopsByTable.values()) {
    const sorted = [...tableLoops].sort(
      (a, b) => b.source.templateRowIndex - a.source.templateRowIndex,
    );
    result = collapseTableLoops(result, sorted);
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

function firstCellText(rowXml) {
  const cells = extractCells(rowXml);
  if (cells.length === 0) return "";
  // Trim the leading row/tc markup and collapse whitespace in cell 0.
  return (cells[0].replace(/<[^>]+>/g, " ").match(/\S+/g) || []).join(" ").trim();
}

function rowCellTexts(rowXml) {
  return extractCells(rowXml).map((cellXml) => {
    return (cellXml.match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g) ?? [])
      .map((match) => match.replace(/<[^>]+>/g, ""))
      .join("")
      .trim();
  });
}

// Collapse every loop on a single table into its final row set in one pass.
// A loop owns rows [blockHeader .. templateRowIndex], where blockHeader is the
// nearest preceding row whose first cell is non-empty (a section/column
// header). All other source rows are static sample content from the original
// course and must not freeze into every compiled copy — they are dropped so
// the template stays flexible for any course. Each loop tags its template row
// with the {#loop}/{loop} wrapper around the field cells.
function collapseTableLoops(xml, loops) {
  const blockId = loops[0].source.tableBlockId;
  return replaceBlock(xml, blockId, (tableXml) => {
    const rows = extractRows(tableXml);
    if (rows.length === 0) return tableXml;

    // Decide which source rows survive: the union of [header..template] for
    // every loop on the table. Structural header/title rows are kept intact.
    const keep = new Set();
    const taggedRows = new Map(); // rowIndex -> { loop, fieldsByCell, cells }
    const headerRows = new Set();

    for (const loop of loops) {
      const rowIndex = loop.source.templateRowIndex;
      const rowXml = rows[rowIndex];
      if (!rowXml) continue;

      const cells = extractCells(rowXml);
      if (cells.length === 0) continue;

      const gridToRaw = buildGridToRawMapping(cells);
      const fieldsByCell = new Map();
      const fieldCells = [];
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
          fieldCells.push(rawIdx);
        }
      }
      if (fieldsByCell.size === 0) continue;

      // Care-week conditional: a row below the template matching the
      // "care week" pattern becomes an optional variant row. When present,
      // the loop is wrapped in {#show_care_week}…{/show_care_week} so the
      // renderer can show/hide the whole block per row type.
      const applicableRules = getLoopConditionRules(loop);
      const complementField = applicableRules[0]?.complement;
      const variantRows = findConditionVariantRows(
        rows,
        rowIndex,
        applicableRules,
      );
      const hasVariants = variantRows.length > 0;
      // The care-week variant row is rendered exactly once, tagged, via
      // tagConditionRow in the template-row push below. Do NOT add its index
      // to `keep`, or the raw (untagged) sample row would also be pushed
      // through the kept-rows else-branch, duplicating the row with no tags.
      const variantInfo = hasVariants
        ? { rule: variantRows[0].rule, rowXml: variantRows[0].rowXml }
        : null;

      // Block header = nearest preceding row that is a title banner or true column header row.
      let headerRow = -1;
      for (let r = rowIndex - 1; r >= 0; r -= 1) {
        const cellTexts = rowCellTexts(rows[r]);
        const nonEmpty = cellTexts.filter((c) => c.length > 0);
        const isTitleBanner = nonEmpty.length <= 1 && Math.max(0, ...nonEmpty.map((c) => c.length)) > 20;
        const isHeader = isTrueColumnHeaderRow(cellTexts);

        if (firstCellText(rows[r]) && (isTitleBanner || isHeader)) {
          headerRow = r;
          break;
        }
      }

      if (headerRow >= 0) {
        keep.add(headerRow);
        headerRows.add(headerRow);
      }

      keep.add(rowIndex);

      taggedRows.set(rowIndex, {
        loop,
        fieldsByCell,
        cells,
        hasVariants,
        complementField,
        variantRowXml: variantInfo?.rowXml,
        variantRule: variantInfo?.rule,
      });
    }

    if (keep.size === 0) return tableXml;

    const keptRows = [];
    for (let i = 0; i < rows.length; i += 1) {
      if (!keep.has(i)) continue;
      const tagged = taggedRows.get(i);
      if (tagged) {
        keptRows.push(tagLoopTemplateRow(rows[i], tagged, rows, i));
        if (tagged.variantRowXml) {
          keptRows.push(
            tagConditionRow(
              tagged.variantRowXml,
              tagged.loop,
              tagged.variantRule,
              tagged.fieldsByCell,
            ),
          );
        }
      } else if (headerRows.has(i)) {
        // Header rows (both main table headers and sub-headers) contain structural titles/labels!
        // Keep them intact so no column titles or section headers are blanked or lost.
        keptRows.push(rows[i]);
      } else {
        keptRows.push(rows[i]);
      }
    }

    return replaceTableRows(tableXml, keptRows);
  });
}

function isStructuralTitleText(text) {
  const clean = String(text ?? "").trim();
  if (!clean || clean.length > 50) return false;
  return /^(program|course|institutional)\s+(outcomes?|indicators?|objectives?)/i.test(clean);
}

function tagLoopTemplateRow(rowXml, { loop, fieldsByCell, cells, hasVariants, complementField }, allRows, rowIndex) {
  let nextRow = rowXml;
  const firstFieldCell = Math.min(...fieldsByCell.keys());
  const lastFieldCell = Math.max(...fieldsByCell.keys());
  const applicableRules = getLoopConditionRules(loop);
  complementField = complementField ?? applicableRules[0]?.complement;

  cells.forEach((cellXml, cellIndex) => {
    let value = fieldsByCell.get(cellIndex) ?? "";
    if (cellIndex === firstFieldCell) {
      const open = `{#${loop.name}}`;
      if (hasVariants && complementField) {
        value = `${open}{#${complementField}}${value}`;
      } else {
        value = `${open}${value}`;
      }
    }
    if (cellIndex === lastFieldCell) {
      if (hasVariants && complementField) {
        value = `${value}{/${complementField}}`;
      } else {
        value = `${value}{/${loop.name}}`;
      }
    }

    let cellText = (cellXml.match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g) ?? [])
      .map((m) => m.replace(/<[^>]+>/g, ""))
      .join("")
      .trim();

    if (!cellText && Array.isArray(allRows) && Number.isInteger(rowIndex) && rowIndex > 0) {
      for (let r = rowIndex - 1; r >= 0; r -= 1) {
        const precCells = extractCells(allRows[r]);
        if (precCells[cellIndex]) {
          const precText = (precCells[cellIndex].match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g) ?? [])
            .map((m) => m.replace(/<[^>]+>/g, ""))
            .join("")
            .trim();
          if (isStructuralTitleText(precText)) {
            cellText = precText;
            break;
          }
        }
      }
    }

    if (!value && !isStructuralTitleText(cellText)) return;

    let targetValue = value;
    let cleanCellXml = cellXml;
    if (isStructuralTitleText(cellText)) {
      targetValue = value ? `${cellText}\n${value}` : cellText;
      cleanCellXml = cleanCellXml.replace(/<w:color\b[^>]*w:val="ff0000"[^>]*\/>/gi, "");
    }

    const taggedCell = replaceTextRuns(cleanCellXml, targetValue, { escape: false });
    const cleanedCell = removeEmptyParagraphs(taggedCell);
    nextRow = replaceNth(nextRow, cellXml, cleanedCell);
  });

  return nextRow;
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
    const cellText = (cellXml.match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g) ?? [])
      .map((m) => m.replace(/<[^>]+>/g, ""))
      .join("")
      .trim();

    const isCareWeekText = /care\s*week/i.test(cellText);

    if (fieldsByCell.has(cellIndex) && !cellIsMerged(cellXml)) {
      let targetValue = fieldsByCell.get(cellIndex);
      if (isCareWeekText) {
        targetValue = "CARE Week";
      }
      cell = replaceTextRuns(cellXml, targetValue, { escape: false });
      cell = removeEmptyParagraphs(cell);
    } else if (isCareWeekText) {
      cell = replaceTextRuns(cellXml, "CARE Week", { escape: false });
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
  const rPr = extractDominantRPr(cellXml);
  const run = `<w:r>${rPr}<w:t xml:space="preserve">${tag}</w:t></w:r>`;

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
      replacement: replaceTextRuns(blocks[rangeStart].xml, taggedValue, { escape: false }),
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
        replacement: replaceTextRuns(block.xml, taggedValue, { escape: false }),
      });
    } else if (i === childStartIdx) {
      const tag = `{#${nested.name}}{${childFieldName}}`;
      const rPr = extractDominantRPr(block.xml);
      const run = `<w:r>${rPr}<w:t xml:space="preserve">${tag}</w:t></w:r>`;
      const taggedBlock = block.xml.includes("</w:p>")
        ? block.xml.replace("</w:p>", `${run}</w:p>`)
        : block.xml;
      edits.push({ index: blockIndex, replacement: taggedBlock });
    } else if (i === childEndIdx) {
      const tag = `{/${nested.name}}`;
      const rPr = extractDominantRPr(block.xml);
      const run = `<w:r>${rPr}<w:t xml:space="preserve">${tag}</w:t></w:r>`;
      const taggedBlock = block.xml.includes("</w:p>")
        ? block.xml.replace("</w:p>", `${run}</w:p>`)
        : block.xml;
      edits.push({ index: blockIndex, replacement: taggedBlock });
    } else if (i === range.length - 1) {
      const taggedValue = `{/${loop.name}}`;
      edits.push({
        index: blockIndex,
        replacement: replaceTextRuns(block.xml, taggedValue, { escape: false }),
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

module.exports = {
  applyLoops,
  collapseTableLoops,
};
