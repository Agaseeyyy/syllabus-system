const fs = require("fs");
const PizZip = require("pizzip");
const { extractCells, extractRows, scanDocxBody } = require("./semantic-extractor");

const KEEP_EXISTING_FILL = Symbol("KEEP_EXISTING_FILL");

function preserveTemplateTableStyles(buffer, sourcePath, structure) {
  try {
    return preserveTemplateTableStylesUnsafe(buffer, sourcePath, structure);
  } catch {
    return buffer;
  }
}

function preserveTemplateTableStylesUnsafe(buffer, sourcePath, structure) {
  if (!sourcePath || !structure?.loops?.length) return buffer;

  const tableLoops = (structure.loops ?? []).filter(
    (loop) =>
      loop?.source?.tableBlockId &&
      Number.isInteger(loop?.source?.templateRowIndex),
  );
  if (tableLoops.length === 0) return buffer;

  const sourceContent = fs.readFileSync(sourcePath, "binary");
  const sourceXml = readDocumentXml(sourceContent);
  const stylesXml = readStylesXml(sourceContent);
  const tableStyleFills = extractTableStyleFills(stylesXml);
  const outputZip = new PizZip(buffer);
  const outputFile = outputZip.files["word/document.xml"];
  if (!sourceXml || !outputFile) return buffer;

  const sourceTables = scanDocxBody(sourceXml, { includeXml: true }).sections.filter(
    (section) => section.type === "table",
  );
  const outputXml = outputFile.asText();
  const outputTables = scanDocxBody(outputXml, { includeXml: true }).sections.filter(
    (section) => section.type === "table",
  );

  let nextXml = outputXml;

  const loopsByTable = new Map();
  for (const loop of tableLoops) {
    const blockId = loop.source.tableBlockId;
    if (!loopsByTable.has(blockId)) loopsByTable.set(blockId, []);
    loopsByTable.get(blockId).push(loop);
  }

  for (const [tableBlockId, loops] of loopsByTable.entries()) {
    const tableIndex = tableBlockIndex(tableBlockId);
    const sourceTable = sourceTables[tableIndex]?.xml;
    const outputTable = outputTables[tableIndex]?.xml;
    if (!outputTable || !nextXml.includes(outputTable)) continue;

    let styledTable = outputTable;
    for (const loop of loops) {
      if (sourceTable) {
        styledTable = applyLoopRowStyles(sourceTable, styledTable, loop, tableStyleFills);
      }
    }

    styledTable = applyVerticalMergeToLoopRows(styledTable);
    nextXml = replaceOnce(nextXml, outputTable, styledTable);
  }

  outputZip.file("word/document.xml", nextXml);
  return outputZip.generate({ type: "nodebuffer" });
}

function readDocumentXml(content) {
  const zip = new PizZip(content);
  return zip.files["word/document.xml"]?.asText();
}

function readStylesXml(content) {
  const zip = new PizZip(content);
  return zip.files["word/styles.xml"]?.asText();
}

function extractTableStyleFills(stylesXml) {
  const fills = new Map();
  if (!stylesXml) return fills;

  const styleRegex =
    /<w:style\b[^>]*\btype="table"[^>]*\bstyleId="([^"]+)"[^>]*>[\s\S]*?<\/w:style>/g;
  const fillRegex = /<w:tcPr\b[\s\S]*?<w:shd\b[^>]*w:fill="([^"]+)"/;

  for (const match of stylesXml.matchAll(styleRegex)) {
    const fill = match[1] && fillRegex.test(match[0]) ? match[0].match(fillRegex)[1] : undefined;
    if (fill) fills.set(match[1], fill.toUpperCase());
  }

  return fills;
}

function tableBlockIndex(blockId) {
  return Math.max(0, Number.parseInt(String(blockId).replace("tbl_", ""), 10) - 1);
}

function applyLoopRowStyles(sourceTableXml, outputTableXml, loop, tableStyleFills) {
  const sourceRows = extractRows(sourceTableXml);
  const outputRows = extractRows(outputTableXml);
  const rowIndex = loop.source.templateRowIndex;
  const styleRowIndices = Array.isArray(loop.rendering?.styleRowIndices)
    ? loop.rendering.styleRowIndices
    : [rowIndex, rowIndex + 1];
  const styleRows = styleRowIndices
    .map((index) => sourceRows[index])
    .filter(Boolean);

  if (styleRows.length === 0 || outputRows.length <= rowIndex) {
    return outputTableXml;
  }

  const tableStyleId = sourceTableXml.match(/<w:tblStyle\b[^>]*w:val="([^"]+)"/)?.[1];
  const tableStyleFill = tableStyleFills?.get(tableStyleId);

  const rowFills = isRepeatRowLoop(loop, outputRows, rowIndex)
    ? getLoopRowFills(styleRows, tableStyleFill)
    : [];
  const nextRows = [...outputRows];
  const startIndex = rowIndex;
  for (let index = startIndex; index < nextRows.length; index += 1) {
    const styleRow = styleRows[(index - startIndex) % styleRows.length];
    nextRows[index] = applyRowStyle(styleRow, nextRows[index], {
      fill:
        rowFills.length > 0
          ? rowFills[(index - startIndex) % rowFills.length]
          : undefined,
    });
  }

  return replaceTableRows(outputTableXml, nextRows);
}

function applyRowStyle(styleRowXml, targetRowXml, options = {}) {
  const withRowProperties = replaceOrInsertRowProperties(
    targetRowXml,
    getRowProperties(styleRowXml),
  );
  const styleCells = extractCells(styleRowXml);
  const targetCells = extractCells(withRowProperties);
  let nextRow = withRowProperties;

  targetCells.forEach((targetCell, index) => {
    const styleCell = styleCells[index] ?? styleCells[styleCells.length - 1];
    const sameCellLayout = styleCells.length === targetCells.length;
    let styleProperties = sameCellLayout
      ? getCellProperties(styleCell)
      : getCellProperties(targetCell);
    if (!styleProperties) return;
    if (options.fill !== undefined) {
      styleProperties = setCellFill(styleProperties, options.fill);
    }

    nextRow = replaceOnce(
      nextRow,
      targetCell,
      replaceOrInsertCellProperties(targetCell, styleProperties),
    );
  });

  return nextRow;
}

function getLoopRowFills(rows, tableStyleFill) {
  const fills = rows.map((row) => getDominantRowFill(row, tableStyleFill));
  const uniqueFills = [...new Set(fills)];

  if (uniqueFills.length > 1) {
    return fills;
  }

  if (uniqueFills.length === 1 && !isWhiteFill(uniqueFills[0])) {
    return [uniqueFills[0], "FFFFFF"];
  }

  if (uniqueFills.length === 1 && isWhiteFill(uniqueFills[0])) {
    if (tableStyleFill && !isWhiteFill(tableStyleFill)) {
      return ["FFFFFF", tableStyleFill];
    }
    return [KEEP_EXISTING_FILL, "FFFFFF"];
  }

  return [];
}

function isRepeatRowLoop(loop, outputRows, rowIndex) {
  if (outputRows.length > rowIndex + 1) return true;
  if (loop.rendering?.rowMode === "single") return false;
  if (loop.rendering?.rowMode === "repeat") return true;
  return false;
}

function isWhiteFill(fill) {
  const normalized = String(fill ?? "").toUpperCase();
  return (
    normalized === "FFFFFF" ||
    normalized === "FFF" ||
    normalized === "AUTO" ||
    normalized === "NONE" ||
    normalized === ""
  );
}

function getDominantRowFill(rowXml, tableStyleFill) {
  const cells = extractCells(rowXml);
  const fills = cells
    .map((cell) => {
      const properties = getCellProperties(cell);
      const shading = properties.match(/<w:shd\b[^>]*\/>/)?.[0];
      if (!shading) return tableStyleFill ?? "FFFFFF";
      const fill = getCellFill(properties);
      return fill === "auto" ? "FFFFFF" : (fill || tableStyleFill || "FFFFFF");
    })
    .filter(Boolean);

  if (fills.length === 0) return tableStyleFill ?? "FFFFFF";

  const counts = new Map();
  for (const fill of fills) {
    counts.set(fill, (counts.get(fill) ?? 0) + 1);
  }

  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

function getCellFill(cellProperties) {
  return cellProperties.match(/<w:shd\b[^>]*w:fill="([^"]+)"/)?.[1];
}

function setCellFill(cellProperties, fill) {
  if (fill === KEEP_EXISTING_FILL) return cellProperties;
  const withoutFill = cellProperties.replace(/<w:shd\b[^>]*\/>/g, "");
  if (!fill) return withoutFill;
  const shading = `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>`;
  return withoutFill.replace("</w:tcPr>", `${shading}</w:tcPr>`);
}

function getRowProperties(rowXml) {
  return rowXml?.match(/<w:trPr\b[\s\S]*?<\/w:trPr>/)?.[0] ?? "";
}

function replaceOrInsertRowProperties(rowXml, rowProperties) {
  if (!rowProperties) return rowXml;
  if (/<w:trPr\b[\s\S]*?<\/w:trPr>/.test(rowXml)) {
    return rowXml.replace(/<w:trPr\b[\s\S]*?<\/w:trPr>/, rowProperties);
  }
  return rowXml.replace(/(<w:tr\b[^>]*>)/, `$1${rowProperties}`);
}

function getCellProperties(cellXml) {
  return cellXml?.match(/<w:tcPr\b[\s\S]*?<\/w:tcPr>/)?.[0] ?? "";
}

function replaceOrInsertCellProperties(cellXml, cellProperties) {
  // A cell's vMerge marks its role in a vertical merge region (restart /
  // continue). Row-style stamping must keep the filled table's own merge
  // structure — the style row's vMerge is dropped and the target's own
  // vMerge is preserved, otherwise header labels in merged columns get
  // misclassified and stop rendering.
  const targetMerge = cellXml.match(/<w:vMerge\b[^>]*\/>/)?.[0] ?? "";
  const properties = String(cellProperties ?? "").replace(
    /<w:vMerge\b[^>]*\/>\s*/g,
    "",
  );
  const withMerge = properties.includes("<w:tcW")
    ? properties.replace(/(<w:tcW\b[^>]*\/>)/, `$1${targetMerge}`)
    : properties.replace(/<w:tcPr\b[^>]*>/, (open) => `${open}${targetMerge}`);
  if (/<w:tcPr\b[\s\S]*?<\/w:tcPr>/.test(cellXml)) {
    return cellXml.replace(/<w:tcPr\b[\s\S]*?<\/w:tcPr>/, withMerge);
  }
  return cellXml.replace(/(<w:tc\b[^>]*>)/, `$1${withMerge}`);
}

function replaceTableRows(tableXml, rows) {
  const firstRow = tableXml.indexOf("<w:tr");
  const lastRowEnd = tableXml.lastIndexOf("</w:tr>");
  if (firstRow === -1 || lastRowEnd === -1) return tableXml;

  return `${tableXml.slice(0, firstRow)}${rows.join("")}${tableXml.slice(
    lastRowEnd + "</w:tr>".length,
  )}`;
}

function replaceOnce(value, search, replacement) {
  const index = value.indexOf(search);
  if (index === -1) return value;
  return `${value.slice(0, index)}${replacement}${value.slice(
    index + search.length,
  )}`;
}

function isStructuralTitleText(text) {
  const clean = String(text ?? "").trim();
  if (!clean || clean.length > 50) return false;
  return /^(program|course|institutional)\s+(outcomes?|indicators?|objectives?)/i.test(clean);
}

function setVMergeInCell(cellXml, val) {
  const tcPrMatch = cellXml.match(/<w:tcPr\b[\s\S]*?<\/w:tcPr>/);
  let tcPr = tcPrMatch ? tcPrMatch[0] : "<w:tcPr/>";

  if (/<w:vMerge\b/.test(tcPr)) {
    tcPr = tcPr.replace(/<w:vMerge\b[^/>]*\/?>/, `<w:vMerge w:val="${val}"/>`);
  } else {
    tcPr = tcPr.replace("</w:tcPr>", `<w:vMerge w:val="${val}"/></w:tcPr>`);
  }

  if (tcPrMatch) {
    return cellXml.replace(/<w:tcPr\b[\s\S]*?<\/w:tcPr>/, tcPr);
  }
  return cellXml.replace(/(<w:tc\b[^>]*>)/, `$1${tcPr}`);
}

function clearCellText(cellXml) {
  const tcPrMatch = cellXml.match(/<w:tcPr\b[\s\S]*?<\/w:tcPr>/);
  const tcPr = tcPrMatch ? tcPrMatch[0] : "<w:tcPr/>";
  return `<w:tc>${tcPr}<w:p/></w:tc>`;
}

function applyVerticalMergeToLoopRows(outputTableXml) {
  const outputRows = extractRows(outputTableXml);
  if (outputRows.length === 0) return outputTableXml;

  const nextRows = [...outputRows];
  const numRows = nextRows.length;

  let r = 0;
  while (r < numRows) {
    const cells = extractCells(nextRows[r]);
    const titleCellIndices = [];

    cells.forEach((cellXml, cIdx) => {
      const text = (cellXml.match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g) ?? [])
        .map((m) => m.replace(/<[^>]+>/g, ""))
        .join("")
        .trim();
      if (isStructuralTitleText(text)) {
        titleCellIndices.push({ cIdx, text });
      }
    });

    if (titleCellIndices.length === 0) {
      r += 1;
      continue;
    }

    const startR = r;
    let endR = startR;

    for (let checkR = startR + 1; checkR < numRows; checkR += 1) {
      const checkCells = extractCells(nextRows[checkR]);
      const matchesAllTitles = titleCellIndices.every(({ cIdx, text }) => {
        if (!checkCells[cIdx]) return false;
        const checkText = (checkCells[cIdx].match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g) ?? [])
          .map((m) => m.replace(/<[^>]+>/g, ""))
          .join("")
          .trim();
        return checkText === text || checkText === "";
      });

      if (matchesAllTitles) {
        endR = checkR;
      } else {
        break;
      }
    }

    for (let rowIdx = startR; rowIdx <= endR; rowIdx += 1) {
      const rowXml = nextRows[rowIdx];
      const rowCells = extractCells(rowXml);
      let updatedRowXml = rowXml;

      titleCellIndices.forEach(({ cIdx }) => {
        if (!rowCells[cIdx]) return;
        const targetCell = rowCells[cIdx];

        if (rowIdx === startR) {
          const cellWithVMerge = setVMergeInCell(targetCell, "restart");
          updatedRowXml = replaceOnce(updatedRowXml, targetCell, cellWithVMerge);
        } else {
          const cellWithVMerge = setVMergeInCell(targetCell, "continue");
          const clearedCell = clearCellText(cellWithVMerge);
          updatedRowXml = replaceOnce(updatedRowXml, targetCell, clearedCell);
        }
      });

      nextRows[rowIdx] = updatedRowXml;
    }

    r = endR + 1;
  }

  return replaceTableRows(outputTableXml, nextRows);
}

module.exports = {
  preserveTemplateTableStyles,
  applyLoopRowStyles,
  getLoopRowFills,
  getDominantRowFill,
  extractTableStyleFills,
  applyVerticalMergeToLoopRows,
};
