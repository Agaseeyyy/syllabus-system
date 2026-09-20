// DOCX rendering through the ONLYOFFICE document builder (documentbuilder
// binary). The node side pre-computes block/run lists from HTML values
// (see ./html-parse), assembles one .docbuilder script that opens the
// template DOCX, applies variables/loops/removals through the Api.* API,
// and saves the filled DOCX. Callers convert the result to PDF via x2t
// (shared/lib/document-converter).

const { execFile } = require("child_process");
const { promisify } = require("util");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const AdmZip = require("adm-zip");
const { AppError } = require("../../../shared/utils/AppError");
const { getDocxDefaultFont } = require("../../../shared/utils/docx-font");

const execFileAsync = promisify(execFile);
const DOCBUILDER_PATH = process.env.DOCBUILDER_PATH || "/usr/bin/onlyoffice-documentbuilder";
const LIB_DIR = process.env.DOCBUILDER_LIB_DIR || "/opt/onlyoffice/documentbuilder";

const {
  parseHtmlToRuns,
  scaleIndentsForTableCells,
  parseHtmlToParagraphs,
  parseHtmlTableRows,
  tableBlockIndex,
  paragraphBlockIndex,
} = require("./html-parse");
const { SCRIPT_RUNTIME } = require("./script-runtime");
const { isSyntheticTableBlockId } = require("../docx/tabular");

// Page-break markers inside table cells are invalid in Word and ignored by
// the x2t PDF renderer: they are stripped from the cell content and honored as
// a body-level break paragraph instead. The marker's position in the cell
// decides the direction: FIRST block → break before the table; later block →
// break after it. Returns { before, after }.
function stripCellPageBreaks(cells) {
  let before = false;
  let after = false;
  for (const cellData of cells) {
    if (!Array.isArray(cellData.paragraphs)) continue;
    const hasBreak = cellData.paragraphs.some((p) => p && p.type === "pageBreak");
    if (!hasBreak) continue;
    if (cellData.paragraphs[0] && cellData.paragraphs[0].type === "pageBreak") {
      before = true;
    } else {
      after = true;
    }
    cellData.paragraphs = cellData.paragraphs.filter((p) => !(p && p.type === "pageBreak"));
  }
  return { before, after };
}

// A grid cell built from tab-separated paragraphs is rewritten inside its own
// run, so the value must be one plain line: the template's run formatting
// carries bold and font, and a tab segment cannot hold a paragraph or a table.
function plainTabularCellValue(value) {
  return String(value ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}



/**
 * Builds the ONLYOFFICE .docbuilder script string.
 */
function buildDocbuilderScript(templatePath, outputPath, options = {}) {
  const {
    searchReplacements = [],
    paragraphVariables = [],
    tableCellVariables = [],
    tabularCellVariables = [],
    removeBodyIndices = [],
    tableLoops = [],
    removeTableIndices = [],
    removeParagraphIndices = [],
    regionVariables = [],
    defaultFontFamily = "Arial",
  } = options;
  const lines = [];

  lines.push(`builder.OpenFile("${templatePath}");`);
  lines.push(`var oDocument = Api.GetDocument();`);
  lines.push(`var allDocParagraphs = [];`);
  lines.push(`for (var docPIdx = 0; docPIdx < oDocument.GetElementsCount(); docPIdx++) {`);
  lines.push(`  var pEl = oDocument.GetElement(docPIdx);`);
  lines.push(`  if (pEl.GetClassType && pEl.GetClassType() === "paragraph") {`);
  lines.push(`    var t = pEl.GetText ? pEl.GetText() : "";`);
  lines.push(`    if (t.trim().length > 0) allDocParagraphs.push(pEl);`);
  lines.push(`  }`);
  lines.push(`}`);

  // Global helper functions
  lines.push(SCRIPT_RUNTIME);

  // 1. Text Search & Replace for Variables and Placeholders
  for (const { search, replace } of searchReplacements) {
    if (!search || replace === undefined || replace === null) continue;
    const cleanSearch = JSON.stringify(String(search));
    const cleanReplace = JSON.stringify(String(replace));
    lines.push(`oDocument.SearchAndReplace({ searchString: ${cleanSearch}, replaceString: ${cleanReplace}, matchCase: false });`);
  }

  // 1.2 Direct Paragraph Variable Updates
  for (const pVar of paragraphVariables) {
    const { paragraphIndex, endParagraphIndex, paragraphs } = pVar;
    // Only a collapsed range strands a list marker: the survivor's numbering
    // belonged to the sibling items this write deletes.
    const collapsesRange = Number.isInteger(endParagraphIndex) && endParagraphIndex > paragraphIndex;
    lines.push(`
(function() {
  var p = findParagraphByIndex(oDocument, ${paragraphIndex});
  if (!p) return;
  ${collapsesRange ? `p = replaceListParagraphWithPlain(p) || p;` : ""}
  setParagraphContent(p, ${JSON.stringify(paragraphs)}, ${JSON.stringify(defaultFontFamily)});
  ${collapsesRange ? `
  for (var pIdx = ${paragraphIndex + 1}; pIdx <= ${endParagraphIndex}; pIdx++) {
    var nextP = findParagraphByIndex(oDocument, pIdx);
    if (nextP) {
      if (typeof nextP.Delete === "function") {
        nextP.Delete();
      } else if (nextP.RemoveAllElements) {
        nextP.RemoveAllElements();
      }
    }
  }
  ` : ""}
})();
`);
  }

  // 1.5 Direct Table Cell Variable Updates (Course Information, Signatures, etc.)
  for (const cellVar of tableCellVariables) {
    const { tableIndex, rowIndex, cellIndex, cellEndIndex, paragraphs } = cellVar;
    lines.push(`
(function() {
  var tbl = findTableByIndex(oDocument, ${tableIndex});
  if (!tbl) return;
  var row = rowAt(tbl, ${rowIndex});
  if (!row) return;
  // Clear spanned extra cells BEFORE the main write: when cells are merged
  // (gridSpan) GetCell(n) can resolve to the same physical cell and would
  // otherwise wipe the freshly written value.
  ${Number.isInteger(cellEndIndex) && cellEndIndex > cellIndex ? `
  for (var c = ${cellIndex + 1}; c <= ${cellEndIndex}; c++) {
    var extraCell = cellAt(row, c);
    if (extraCell && extraCell !== cellAt(row, ${cellIndex})) {
      setCellContent(extraCell, [[{ text: "" }]], ${JSON.stringify(defaultFontFamily)});
    }
  }
  ` : ""}
  var cell = cellAt(row, ${cellIndex});
  if (cell) {
    setCellContent(cell, ${JSON.stringify(paragraphs)}, ${JSON.stringify(defaultFontFamily)});
  }
  ${cellVar.pbBefore ? `insertTablePageBreak(oDocument, ${tableIndex}, "before");` : ""}
  ${cellVar.pbAfter ? `insertTablePageBreak(oDocument, ${tableIndex}, "after");` : ""}
})();
`);
  }

  // 1.6 Cells of a grid built from tab-separated paragraphs (Rev 2's course
  // information and sign-off block). Each fill addresses one body paragraph by
  // its index and rewrites only that segment's runs, so the row's tabs, its
  // other columns and the auto-number marker all stay as authored.
  for (const fill of tabularCellVariables) {
    lines.push(`
(function() {
  var p = paragraphAtBodyIndex(${fill.bodyIndex});
  if (!p) return;
  if (!fillTabularCell(p, ${fill.cellIndex}, ${JSON.stringify(fill.text)})) return;
  ${
    fill.continuations.length
      ? `// The cell's authored overflow was typed as its own paragraph; the value
  // above carries it, so the leftover is removed rather than repeated.
  ${JSON.stringify(fill.continuations)}.forEach(function (bodyIdx) {
    var overflow = paragraphAtBodyIndex(bodyIdx);
    if (overflow && overflow.Delete) overflow.Delete();
  });`
      : ""
  }
})();
`);
  }

  // 1.7 Residual author paragraphs: lines the analysis bound to nothing, which
  // would otherwise ship inside the reusable template. Addressed by body index
  // against the same snapshot the grid fills use, so a deletion cannot shift
  // another write onto the wrong paragraph.
  if (removeBodyIndices.length) {
    lines.push(`
(function() {
  ${JSON.stringify(removeBodyIndices)}.forEach(function (bodyIdx) {
    var residue = paragraphAtBodyIndex(bodyIdx);
    if (residue && residue.Delete) residue.Delete();
  });
})();
`);
  }

  // 2. Table Loops Population
  // Group table loops by tableIndex so split matrix tables (PO + CO) are processed sequentially in-place
  const tableLoopsByIndex = new Map();
  for (const loop of tableLoops) {
    if (!tableLoopsByIndex.has(loop.tableIndex)) {
      tableLoopsByIndex.set(loop.tableIndex, []);
    }
    tableLoopsByIndex.get(loop.tableIndex).push(loop);
  }

  for (const [tblIdx, loopsOnTable] of tableLoopsByIndex.entries()) {
    loopsOnTable.sort((a, b) => (a.startRowIndex || 0) - (b.startRowIndex || 0));
    const segmentsJson = JSON.stringify(
      loopsOnTable.map((l) => ({
        origStart: l.startRowIndex,
        origSpan: l.rowSpan || 0,
        rows: l.rows,
        protectedCols: l.protectedColIndices || [],
        labelRegions: l.labelRegions || [],
      })),
    );

    lines.push(`
(function() {
  var tbl = findTableByIndex(oDocument, ${tblIdx});
  if (!tbl) return;
  var pbMode = "";

  function removeRowAt(r) {
    var row = rowAt(tbl, r);
    if (!row) return;
    for (var c = 0; c < row.GetCellsCount(); c++) {
      var cell = cellAt(row, c);
      if (cell && cell.RemoveRow) {
        try { cell.RemoveRow(); return; } catch (e) {}
      }
    }
  }

  var segments = ${segmentsJson};
  var writeCursor = segments.length > 0 ? segments[0].origStart : 0;

  for (var s = 0; s < segments.length; s++) {
    var seg = segments[s];
    var rowPayloads = seg.rows || [];
    var protectedCols = seg.protectedCols || [];
    var labelRegions = seg.labelRegions || [];

    function isMergedContinuation(r, c) {
      for (var i = 0; i < labelRegions.length; i++) {
        var g = labelRegions[i];
        if (c === g.col && r > g.rowStart && r <= g.rowEnd) return true;
      }
      return false;
    }

    var startForThisSeg = writeCursor;
    var origSpan;
    if (seg.origSpan > 0) {
      origSpan = (s === segments.length - 1)
        ? Math.max(seg.origSpan, tbl.GetRowsCount() - startForThisSeg)
        : seg.origSpan;
    } else if (s < segments.length - 1) {
      origSpan = Math.max(0, segments[s + 1].origStart - seg.origStart);
    } else {
      origSpan = Math.max(0, tbl.GetRowsCount() - startForThisSeg);
    }

    // 1. Write payload rows in-place into [startForThisSeg, startForThisSeg + rowPayloads.length)
    for (var rIdx = 0; rIdx < rowPayloads.length; rIdx++) {
      var rowInfo = rowPayloads[rIdx];
      var absRow = startForThisSeg + rIdx;
      var targetRow = rowAt(tbl, absRow);
      if (!targetRow) {
        var prevRow = rowAt(tbl, absRow - 1);
        var anchorCell = cellAt(prevRow, 0);
        if (!anchorCell) {
          var lastRow = rowAt(tbl, tbl.GetRowsCount() - 1);
          anchorCell = cellAt(lastRow, 0);
        }
        targetRow = tbl.AddRow(anchorCell, false);
        if (!targetRow) break;
      }

      if (rowInfo && rowInfo.cells) {
        for (var c = 0; c < rowInfo.cells.length; c++) {
          var cellData = rowInfo.cells[c];
          var isProtected = false;
          for (var pc = 0; pc < protectedCols.length; pc++) {
            if (protectedCols[pc] === cellData.colIdx) { isProtected = true; break; }
          }
          if (isProtected) continue;
          if (isMergedContinuation(absRow, cellData.colIdx)) continue;
          var cell = cellAt(targetRow, cellData.colIdx);
          if (cell && cellData.paragraphs) {
            setCellContent(cell, cellData.paragraphs, ${JSON.stringify(defaultFontFamily)}, { forceLeftAlignment: true });
          }
        }
      }

      // Manual page break in a cell: "before" → table starts a new page,
      // "after" → what follows the table starts a new page.
      if (rowInfo.pbBefore) pbMode = "before";
      else if (rowInfo.pbAfter && pbMode !== "before") pbMode = "after";
    }

    // 2. If payload has fewer rows than original template span, delete the excess rows in this segment backwards from the bottom
    if (origSpan > rowPayloads.length) {
      for (var r = startForThisSeg + origSpan - 1; r >= startForThisSeg + rowPayloads.length; r--) {
        removeRowAt(r);
      }
    }

    // 3. Advance writeCursor for the next segment
    writeCursor = startForThisSeg + rowPayloads.length;
  }

  if (pbMode) insertTablePageBreak(oDocument, ${tblIdx}, pbMode);
})();
`);
  }

  // 0. Remove rubric/static tables that were marked for elimination (e.g., assessment rubrics)
  // These are tables that were detected as loops but should be eliminated because they are variable per course (richText HTML tables will replace them)
  lines.push(`
var _removeIndices = ${JSON.stringify(removeTableIndices)};
if (_removeIndices.length > 0) {
  // Sort descending to avoid index shifts when deleting
  var sortedRemove = _removeIndices.slice().sort(function(a,b){return b-a;});
  for (var t = 0; t < sortedRemove.length; t++) {
    var tblIdx = sortedRemove[t];
    var tblToRemove = findTableByIndex(oDocument, tblIdx);
    if (tblToRemove) {
      try {
        if (tblToRemove.Delete) tblToRemove.Delete();
        else if (tblToRemove.Remove) tblToRemove.Remove();
        else if (oDocument.RemoveElement) {
          // Fallback: find element position and remove
          for (var i = 0; i < oDocument.GetElementsCount(); i++) {
            if (oDocument.GetElement(i) === tblToRemove) { oDocument.RemoveElement(i); break; }
          }
        }
      } catch(e) {}
    }
  }
}
var _removePIndices = ${JSON.stringify(removeParagraphIndices)};
if (_removePIndices.length > 0) {
  var sortedPRemove = _removePIndices.slice().sort(function(a,b){return b-a;});
  for (var pi = 0; pi < sortedPRemove.length; pi++) {
    var pIdxToRem = sortedPRemove[pi];
    var pToRem = findParagraphByIndex(oDocument, pIdxToRem);
    if (pToRem) {
      try {
        if (pToRem.Delete) pToRem.Delete();
        else if (pToRem.RemoveAllElements) pToRem.RemoveAllElements();
      } catch(ePDel) {}
    }
  }
}
`);

    // 3. Region replacement (e.g. course_assessment_measures): delete the
  // region's rubric tables + free paragraphs, then insert the variable's rich
  // content (any mix of paragraphs and tables) right after the anchor heading.
  // Helpers are emitted unconditionally: paragraph-range variables containing
  // <table> blocks use them too.
  {
    lines.push(`
function findAbsIndexOfParagraphByText(doc, markerText) {
  for (var i = 0; i < doc.GetElementsCount(); i++) {
    var el = doc.GetElement(i);
    if (el.GetClassType && el.GetClassType() === "paragraph") {
      var t = "";
      try { t = el.GetText ? el.GetText() : ""; } catch(eMT) {}
      if (t === markerText) return i;
    }
  }
  return -1;
}

function buildRichTable(rowsData, fontFamily, colPercentages) {
  var nRows = rowsData.length;
  var nCols = 0;
  for (var r0 = 0; r0 < nRows; r0++) { if (rowsData[r0].length > nCols) nCols = rowsData[r0].length; }
  if (nRows <= 0 || nCols <= 0) return null;
  var tbl = Api.CreateTable(nCols, nRows); /* docbuilder 8.2: (cols, rows) */
  try { tbl.SetWidth("percent", 100); } catch(eW1) {}
  ["Top", "Left", "Bottom", "Right", "InsideH", "InsideV"].forEach(function(side) {
    try { tbl["SetTableBorder" + side]("single", 4, 0, 0, 0, 0); } catch(eB1) {}
  });
  var defaultColPercent = Math.floor(100 / nCols);
  var colPcts = [];
  if (colPercentages && colPercentages.length === nCols) {
    colPcts = colPercentages;
  } else {
    for (var cw = 0; cw < nCols; cw++) {
      colPcts.push(cw === nCols - 1 ? 100 - defaultColPercent * (nCols - 1) : defaultColPercent);
    }
  }
  var totalTableTwips = 9360;
  var colWidthsTwips = colPcts.map(function(pct) { return Math.max(720, Math.round(totalTableTwips * (pct / 100))); });
  for (var r1 = 0; r1 < nRows; r1++) {
    for (var c1 = 0; c1 < nCols; c1++) {
      var rowEl = rowAt(tbl, r1); if (!rowEl) continue;
      var cellEl = cellAt(rowEl, c1); if (!cellEl) continue;
      try { cellEl.SetWidth("twips", colWidthsTwips[c1]); } catch(eW2) {}
      var pEl = cellEl.GetContent().GetElement(0); if (!pEl) continue;
      try { pEl.RemoveAllElements(); } catch(eP1) {}
      var cellVal2 = (rowsData[r1] && rowsData[r1][c1]) || "";
      var cellRuns2 = Object.prototype.toString.call(cellVal2) === "[object Array]" ? cellVal2 : [{ text: String(cellVal2) }];
      for (var cr2 = 0; cr2 < cellRuns2.length; cr2++) {
        var cv2 = cellRuns2[cr2] || {};
        if (!cv2.text) continue;
        var rn2 = Api.CreateRun();
        if (fontFamily) rn2.SetFontFamily(fontFamily);
        if (cv2.bold) rn2.SetBold(true);
        if (cv2.italic) rn2.SetItalic(true);
        if (cv2.underline) rn2.SetUnderline(true);
        if (cv2.strikeout) rn2.SetStrikeout(true);
        rn2.AddText(cv2.text);
        try { pEl.AddElement(rn2); } catch(eR1) {}
      }
    }
  }
  return tbl;
}
`);
    // 3a. Delete ALL region tables in ONE globally-descending pass: per-region
  // deletion would shift table indices for subsequent regions.
  if (regionVariables.length > 0) {
  const allRegionTableIdx = [...new Set(regionVariables.flatMap((rv) => rv.tableIdx))].sort((a, b) => b - a);
  lines.push(`
(function() {
  var del = ${JSON.stringify(allRegionTableIdx)};
  del.sort(function(a, b) { return b - a; });
  for (var di = 0; di < del.length; di++) {
    var dt = findTableByIndex(oDocument, del[di]);
    if (dt) { try { if (dt.Delete) dt.Delete(); } catch(eD0) {} }
  }
})();
`);

  // 3b. Per region: delete replaced paragraphs (object refs, index-free) and
  // insert the field's content after the anchor heading.
  for (const rv of regionVariables) {
      const cfg = JSON.stringify({
        anchorIdx: rv.anchorIdx,
        deleteIdx: [...new Set(rv.deleteIdx)],
        tableIdx: [...new Set(rv.tableIdx)].sort((a, b) => b - a),
        blocks: rv.blocks,
      });
      lines.push(`
(function() {
  var cfg = ${cfg};
  var anchorP = null;
  if (typeof cfg.anchorIdx === "number" && cfg.anchorIdx >= 0) {
    anchorP = findParagraphByIndex(oDocument, cfg.anchorIdx);
  }
  if (!anchorP && cfg.tableIdx && cfg.tableIdx.length > 0) {
    anchorP = findParagraphBeforeTable(oDocument, cfg.tableIdx[0]);
  }
  if (!anchorP && allDocParagraphs.length > 0) {
    anchorP = allDocParagraphs[0];
  }
  if (!anchorP) return;
  for (var di = 0; di < cfg.deleteIdx.length; di++) {
    if (cfg.deleteIdx[di] === cfg.anchorIdx) continue;
    var dp = findParagraphByIndex(oDocument, cfg.deleteIdx[di]);
    if (dp) { try { if (dp.Delete) dp.Delete(); } catch(eD1) {} }
  }
  var cursor = anchorP;
  for (var bi = 0; bi < cfg.blocks.length; bi++) {
    var blk = cfg.blocks[bi];
    if (blk && blk.type === "table" && blk.rows && blk.rows.length) {
      var markerText = "__RSV_" + ${JSON.stringify(rv.name)} + "_" + bi + "__";
      var markerP = Api.CreateParagraph();
      var mRun = Api.CreateRun();
      mRun.AddText(markerText);
      markerP.AddElement(mRun);
      var insOk = null;
      try { insOk = cursor.InsertParagraph(markerP, "after", true); } catch(eI1) {}
      if (!insOk) break;
      var abs = findAbsIndexOfParagraphByText(oDocument, markerText);
      if (abs >= 0) {
        var newTbl = buildRichTable(blk.rows, ${JSON.stringify(defaultFontFamily)}, blk.colPercentages);
        if (newTbl) {
          try { oDocument.RemoveElement(abs); } catch(eI2) {}
          try { oDocument.AddElement(abs, newTbl); } catch(eI3) {}
          var follower = Api.CreateParagraph();
          try { oDocument.AddElement(abs + 1, follower); } catch(eI4) {}
          cursor = follower;
          continue;
        }
      }
      cursor = insOk;
    } else {
      var fresh = buildFreshParagraph(blk || [{ text: "" }], ${JSON.stringify(defaultFontFamily)}, null, null);
      var inserted = null;
      try { inserted = cursor.InsertParagraph(fresh, "after", true); } catch(eI5) {}
      if (!inserted) break;
      cursor = inserted;
    }
  }
})();
`);
    }
  }
  }

lines.push(`builder.SaveFile("docx", "${outputPath}");`);
  lines.push(`builder.CloseFile();`);

  return lines.join("\n");
}

/**
 * Resolves semantic slot definitions for a template.
 * Checks structure.slots first, then customXml/syllabus-slots.json inside the DOCX.
 */
function resolveSlotsFromTemplate(templatePath, structure) {
  if (structure?.slots && (structure.slots.scalars || structure.slots.loops)) {
    return structure.slots;
  }
  try {
    const zip = new AdmZip(templatePath);
    const entry = zip.getEntry("customXml/syllabus-slots.json");
    if (entry) {
      const manifest = JSON.parse(zip.readAsText(entry));
      if (manifest?.slots) return manifest.slots;
    }
  } catch (_e) {}
  return null;
}

/**
 * Builds a lean, declarative Document Builder script for compiled templates with semantic slots.
 */
function buildDeclarativeDocbuilderScript(templatePath, outputPath, options = {}) {
  const {
    slots = { scalars: [], loops: [] },
    data = {},
    lockedFields = {},
    defaultFontFamily = "Arial",
  } = options;

  const lines = [];
  lines.push(`builder.OpenFile(${JSON.stringify(templatePath)});`);
  lines.push(`var doc = Api.GetDocument();`);

  // 1. Fill scalar slots
  for (const scalar of slots.scalars || []) {
    const rawVal = data[scalar.name] ?? lockedFields[scalar.name] ?? "";
    const isBlock = scalar.type === "blockText";
    const tag = scalar.tag || (isBlock ? `s__block_${scalar.name}` : `s__${scalar.name}`);

    if (isBlock) {
      const paragraphs = parseHtmlToParagraphs(rawVal);
      lines.push(`
(function() {
  var sdts = doc.GetContentControlsByTag(${JSON.stringify(tag)});
  if (!sdts || sdts.length === 0) return;
  var bSdt = sdts[0];
  var content = bSdt.GetContent();
  content.RemoveAllElements();
  var paragraphs = ${JSON.stringify(paragraphs)};
  for (var pi = 0; pi < paragraphs.length; pi++) {
    var pData = paragraphs[pi];
    var p = Api.CreateParagraph();
    if (pData.indentLeft) p.SetIndLeft(pData.indentLeft);
    if (pData.hangIndent) p.SetIndFirstLine(-pData.hangIndent);
    var runs = pData.runs || [];
    for (var ri = 0; ri < runs.length; ri++) {
      var rData = runs[ri];
      var r = Api.CreateRun();
      r.SetFontFamily(${JSON.stringify(defaultFontFamily)});
      if (rData.bold) r.SetBold(true);
      if (rData.italic) r.SetItalic(true);
      if (rData.underline) r.SetUnderline(true);
      if (rData.strikeout) r.SetStrikeout(true);
      r.AddText(rData.text || "");
      p.AddElement(r);
    }
    content.Push(p);
  }
})();
`);
    } else {
      const runs = scalar.richText
        ? parseHtmlToRuns(String(rawVal ?? ""))
        : [{ text: String(rawVal ?? "") }];
      lines.push(`
(function() {
  var sdts = doc.GetContentControlsByTag(${JSON.stringify(tag)});
  for (var si = 0; si < sdts.length; si++) {
    var ctl = sdts[si];
    var existingRun = ctl.GetElement(0);
    var textPr = existingRun ? existingRun.GetTextPr() : null;
    ctl.RemoveAllElements();
    var runs = ${JSON.stringify(runs)};
    for (var ri = 0; ri < runs.length; ri++) {
      var rData = runs[ri];
      var r = Api.CreateRun();
      if (textPr) r.SetTextPr(textPr);
      if (rData.bold !== undefined) r.SetBold(rData.bold);
      if (rData.italic !== undefined) r.SetItalic(rData.italic);
      if (rData.underline !== undefined) r.SetUnderline(rData.underline);
      r.AddText(rData.text || "");
      ctl.AddElement(r);
    }
  }
})();
`);
    }
  }

  // 2. Fill loop slots
  for (const loop of slots.loops || []) {
    const tag = loop.tag || `s__loop_${loop.name}`;
    let rowsData = data[loop.name] ??
      data[loop.name.replace(/_and_timeframe$/, "")] ??
      data[loop.name.replace(/^course_/, "")];

    if (!Array.isArray(rowsData)) {
      const lower = loop.name.toLowerCase();
      for (const [k, v] of Object.entries(data)) {
        if (k.toLowerCase() === lower && Array.isArray(v)) {
          rowsData = v;
          break;
        }
      }
    }

    if (!Array.isArray(rowsData)) continue;

    const formattedRows = [];
    for (const rowItem of rowsData) {
      if (!rowItem || typeof rowItem !== "object") continue;
      const cells = [];

      // Check special care week banner
      if (rowItem.show_care_week || rowItem.row_type === "care_week" || String(rowItem.course_contents).trim() === "CARE WEEK") {
        cells.push({
          colIdx: 0,
          paragraphs: [{ runs: [{ text: rowItem.duration || rowItem.week || "CARE WEEK" }] }],
        });
        cells.push({
          colIdx: 1,
          paragraphs: [{ runs: [{ text: "CARE WEEK" }] }],
        });
      } else {
        for (const field of loop.fields || []) {
          if (!field?.name) continue;
          let cellRaw = rowItem[field.name];
          if (cellRaw === undefined) {
            if (field.name === "course_content" && rowItem.topics !== undefined) cellRaw = rowItem.topics;
            else if (field.name === "topics" && rowItem.course_content !== undefined) cellRaw = rowItem.course_content;
            else if (field.name === "week" && rowItem.duration !== undefined) cellRaw = rowItem.duration;
            else if (field.name === "duration" && rowItem.week !== undefined) cellRaw = rowItem.week;
            else cellRaw = "";
          }
          const colIdx = Number.isInteger(field.cellIndex) ? field.cellIndex : 0;
          const paragraphs = field.richText
            ? parseHtmlToParagraphs(cellRaw)
            : [{ runs: [{ text: String(cellRaw ?? "") }] }];
          cells.push({ colIdx, paragraphs });
        }
      }
      formattedRows.push({ cells });
    }

    lines.push(`
(function() {
  var markers = doc.GetContentControlsByTag(${JSON.stringify(tag)});
  if (!markers || markers.length === 0) return;
  var marker = markers[0];
  var protoCell = marker.GetParentTableCell ? marker.GetParentTableCell() : null;
  if (!protoCell) return;
  var protoRow = protoCell.GetParentRow ? protoCell.GetParentRow() : null;
  var tbl = protoCell.GetParentTable ? protoCell.GetParentTable() : null;
  if (!tbl || !protoRow) return;
  try { if (marker.Delete) marker.Delete(); } catch (_eDel) {}

  var rowsData = ${JSON.stringify(formattedRows)};
  if (rowsData.length === 0) {
    protoCell.RemoveRow();
    return;
  }

  var curAnchor = protoCell;
  for (var i = 0; i < rowsData.length; i++) {
    var rowData = rowsData[i];
    var targetRow;
    if (i === 0) {
      targetRow = protoRow;
    } else {
      targetRow = tbl.AddRow(curAnchor, false);
      curAnchor = targetRow.GetCell(0);
    }
    if (!targetRow) continue;
    for (var ci = 0; ci < rowData.cells.length; ci++) {
      var cellInfo = rowData.cells[ci];
      var cell = targetRow.GetCell(cellInfo.colIdx);
      if (!cell) continue;
      var cellContent = cell.GetContent();
      cellContent.RemoveAllElements();
      for (var pi = 0; pi < cellInfo.paragraphs.length; pi++) {
        var pData = cellInfo.paragraphs[pi];
        var p = Api.CreateParagraph();
        if (pData.indentLeft) p.SetIndLeft(pData.indentLeft);
        if (pData.hangIndent) p.SetIndFirstLine(-pData.hangIndent);
        var runs = pData.runs || [];
        for (var ri = 0; ri < runs.length; ri++) {
          var rData = runs[ri];
          var r = Api.CreateRun();
          r.SetFontFamily(${JSON.stringify(defaultFontFamily)});
          if (rData.bold) r.SetBold(true);
          if (rData.italic) r.SetItalic(true);
          if (rData.underline) r.SetUnderline(true);
          if (rData.strikeout) r.SetStrikeout(true);
          r.AddText(rData.text || "");
          p.AddElement(r);
        }
        cellContent.Push(p);
      }
    }
  }
})();
`);
  }

  lines.push(`builder.SaveFile("docx", ${JSON.stringify(outputPath)});`);
  lines.push(`builder.CloseFile();`);
  return lines.join("\n");
}

/**
 * Builds a filled DOCX document using ONLYOFFICE DocumentBuilder.
 *
 * @param {string} templatePath - Path to the DOCX template file
 * @param {Object} data - Structured syllabus contents (variables, loops, locked fields)
 * @param {Object} structure - Template structure schema (variables, loops, lockedFields)
 * @returns {Promise<{ buffer: Buffer }>}
 */
async function buildDocumentWithDocbuilder(templatePath, arg2, arg3 = {}) {
  if (!templatePath) {
    throw new AppError("Template path is required for document generation", 400);
  }

  let structure;
  let data;

  if (arg2 && (arg2.variables || arg2.loops || arg2.lockedFields)) {
    structure = arg2;
    data = arg3 || {};
  } else if (arg3 && (arg3.variables || arg3.loops || arg3.lockedFields)) {
    structure = arg3;
    data = arg2 || {};
  } else {
    data = arg2 || {};
    structure = arg3 || {};
  }

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "syllabus-docbuilder-"));
  const scriptPath = path.join(tempDir, "build.docbuilder");
  const outputPath = path.join(tempDir, "output.docx");

  try {
    const absPath = path.resolve(templatePath);
    const slots = resolveSlotsFromTemplate(absPath, structure);

    // If template has compiled semantic slots, run the declarative renderer
    if (slots) {
      let defaultFontFamily = "Arial";
      try {
        defaultFontFamily = (await getDocxDefaultFont(absPath)) || "Arial";
      } catch (_e) {
        defaultFontFamily = "Arial";
      }

      const script = buildDeclarativeDocbuilderScript(absPath, outputPath, {
        slots,
        data,
        lockedFields: structure.lockedFields || {},
        defaultFontFamily,
      });

      if (process.env.DEBUG_SCRIPT) {
        try { require("fs").writeFileSync(process.env.DEBUG_SCRIPT, script); } catch (e) {}
      }
      await fs.writeFile(scriptPath, script, "utf8");

      await execFileAsync(DOCBUILDER_PATH, [scriptPath], {
        env: { ...process.env, LD_LIBRARY_PATH: LIB_DIR },
        maxBuffer: 50 * 1024 * 1024,
      });

      const docxBuffer = await fs.readFile(outputPath);
      return { buffer: docxBuffer };
    }
    const searchReplacements = [];
    const paragraphVariables = [];
    const tableCellVariables = [];
    const tableLoops = [];
    const regionVariables = [];

    // Collect search replacements from variables
    for (const v of structure.variables || []) {
      const userValue = data[v.name] ?? v.defaultValue;
      if (userValue !== undefined && userValue !== null) {
        // Match explicit tags or defaults
        if (v.defaultValue) {
          searchReplacements.push({ search: v.defaultValue, replace: userValue });
        }
        searchReplacements.push({ search: `{{${v.name}}}`, replace: userValue });
        searchReplacements.push({ search: `{${v.name}}`, replace: userValue });
      }
    }

    // Collect search replacements from locked fields
    for (const lf of structure.lockedFields || []) {
      const userValue = data[lf.name] ?? lf.value;
      if (userValue !== undefined && userValue !== null) {
        searchReplacements.push({ search: `{{${lf.name}}}`, replace: userValue });
        searchReplacements.push({ search: `{${lf.name}}`, replace: userValue });
      }
    }

    // Direct key-value replacements in data payload
    for (const [key, val] of Object.entries(data || {})) {
      if (typeof val === "string" || typeof val === "number") {
        searchReplacements.push({ search: `{{${key}}}`, replace: val });
        searchReplacements.push({ search: `{${key}}`, replace: val });
      }
    }

    // Collect paragraph variables (skip region-replacement variables: they are
    // handled by their own pass below and must keep their anchor alive)
    for (const v of structure.variables || []) {
      const userValue = data[v.name] ?? v.defaultValue ?? "";
      if (userValue !== undefined && userValue !== null) {
        const sourceBlockId = v.source?.blockId;
        const sourceEndBlockId = v.source?.endBlockId;
        if (
          sourceBlockId &&
          String(sourceBlockId).startsWith("p_") &&
          !(Array.isArray(v.source?.regionTables) && v.source.regionTables.length > 0)
        ) {
          paragraphVariables.push({
            paragraphIndex: paragraphBlockIndex(sourceBlockId),
            endParagraphIndex: sourceEndBlockId?.startsWith("p_") ? paragraphBlockIndex(sourceEndBlockId) : undefined,
            paragraphs: parseHtmlToParagraphs(userValue),
          });
        }
      }
    }

    for (const lf of structure.lockedFields || []) {
      const userValue = data[lf.name] ?? lf.value;
      if (userValue !== undefined && userValue !== null && String(userValue).trim() !== "") {
        const sourceBlockId = lf.source?.blockId;
        const sourceEndBlockId = lf.source?.endBlockId;
        if (
          sourceBlockId &&
          String(sourceBlockId).startsWith("p_") &&
          !(Array.isArray(lf.source?.regionTables) && lf.source.regionTables.length > 0)
        ) {
          paragraphVariables.push({
            paragraphIndex: paragraphBlockIndex(sourceBlockId),
            endParagraphIndex: sourceEndBlockId?.startsWith("p_") ? paragraphBlockIndex(sourceEndBlockId) : undefined,
            paragraphs: scaleIndentsForTableCells(parseHtmlToParagraphs(userValue)),
          });
        }
      }
    }

    // Collect table cell variables (Course Information, Signatures, etc.)
    for (const v of structure.variables || []) {
      const userValue = data[v.name] ?? v.defaultValue ?? "";
      if (userValue !== undefined && userValue !== null) {
        const sourceBlockId = v.source?.blockId || v.source?.tableBlockId;
        if (
          sourceBlockId &&
          String(sourceBlockId).startsWith("tbl_") &&
          Number.isInteger(v.source?.rowIndex) &&
          Number.isInteger(v.source?.cellIndex)
        ) {
          const vParagraphs = scaleIndentsForTableCells(parseHtmlToParagraphs(userValue));
          const vPbPos = stripCellPageBreaks([{ paragraphs: vParagraphs }]);
          tableCellVariables.push({
            tableIndex: tableBlockIndex(sourceBlockId),
            rowIndex: v.source.rowIndex,
            cellIndex: v.source.cellIndex,
            cellEndIndex: v.source.cellEndIndex,
            paragraphs: vParagraphs,
            pbBefore: vPbPos.before,
            pbAfter: vPbPos.after,
          });
        }
      }
    }

    for (const lf of structure.lockedFields || []) {
      const userValue = data[lf.name] ?? lf.value;
      if (userValue !== undefined && userValue !== null && String(userValue).trim() !== "") {
        const sourceBlockId = lf.source?.blockId || lf.source?.tableBlockId;
        if (
          sourceBlockId &&
          String(sourceBlockId).startsWith("tbl_") &&
          Number.isInteger(lf.source?.rowIndex) &&
          Number.isInteger(lf.source?.cellIndex)
        ) {
          const lfParagraphs = scaleIndentsForTableCells(parseHtmlToParagraphs(userValue));
          const lfPbPos = stripCellPageBreaks([{ paragraphs: lfParagraphs }]);
          tableCellVariables.push({
            tableIndex: tableBlockIndex(sourceBlockId),
            rowIndex: lf.source.rowIndex,
            cellIndex: lf.source.cellIndex,
            cellEndIndex: lf.source.cellEndIndex,
            paragraphs: lfParagraphs,
            pbBefore: lfPbPos.before,
            pbAfter: lfPbPos.after,
          });
        }
      }
    }

    // Collect tab-built grid cells: variables and locked fields whose source is
    // a synthetic stbl_ block. The enrichment pass resolves the block's row into
    // the body index of the paragraph that owns it.
    const tabularCellVariables = [];
    for (const item of [...(structure.variables || []), ...(structure.lockedFields || [])]) {
      const sourceBlockId = item.source?.blockId || item.source?.tableBlockId;
      if (!isSyntheticTableBlockId(sourceBlockId)) continue;
      if (!Number.isInteger(item.source?.bodyIndex) || !Number.isInteger(item.source?.cellIndex)) continue;
      const userValue = data[item.name] ?? item.defaultValue ?? item.value ?? "";
      tabularCellVariables.push({
        bodyIndex: item.source.bodyIndex,
        cellIndex: item.source.cellIndex,
        text: plainTabularCellValue(userValue),
        continuations: Array.isArray(item.source.continuationBodyIndices)
          ? item.source.continuationBodyIndices.filter(Number.isInteger)
          : [],
      });
    }

    // Process table loops
    for (const loop of structure.loops || []) {
      if (!loop?.name) continue;
      const rowsData = data[loop.name];
      if (!Array.isArray(rowsData)) continue;

      // Check if rowsData has any non-empty content
      const hasContent = rowsData.some((rowItem) => {
        if (!rowItem || typeof rowItem !== "object") return false;
        return Object.values(rowItem).some(
          (val) => val !== undefined && val !== null && String(val).trim() !== "",
        );
      });
      if (!hasContent) continue;

      const sourceTableId = loop?.source?.tableBlockId ?? loop?.source?.tableIndex;
      const isNativeTable = sourceTableId && String(sourceTableId).startsWith("tbl_");

      if (!isNativeTable && sourceTableId && String(sourceTableId).startsWith("p_")) {
        const pIdx = paragraphBlockIndex(sourceTableId);
        const endPId = loop?.source?.endBlockId;
        const endPIdx = endPId && String(endPId).startsWith("p_") ? paragraphBlockIndex(endPId) : undefined;
        paragraphVariables.push({
          paragraphIndex: pIdx,
          endParagraphIndex: endPIdx,
          paragraphs: parseHtmlToParagraphs(rowsData),
        });
        continue;
      }

      const tableIndex = tableBlockIndex(loop?.source?.tableBlockId ?? loop?.source?.tableIndex ?? 0);
      const startRowIndex = Math.max(
        0,
        Number.isInteger(loop?.source?.templateRowIndex)
          ? loop.source.templateRowIndex
          : 0,
      );

      const fields = loop.fields || [];
      const formattedRows = [];

      for (const rowItem of rowsData) {
        if (!rowItem || typeof rowItem !== "object") continue;
        const cells = [];

        // Check if row is a merged CARE WEEK or special banner row
        if (rowItem.show_care_week || rowItem.row_type === "care_week" || String(rowItem.course_contents).trim() === "CARE WEEK") {
          cells.push({
            colIdx: 0,
            paragraphs: scaleIndentsForTableCells(parseHtmlToParagraphs(rowItem.duration || rowItem.week || "CARE WEEK")),
          });
          cells.push({
            colIdx: 1,
            paragraphs: parseHtmlToParagraphs("CARE WEEK"),
          });
        } else {
          for (let fIdx = 0; fIdx < fields.length; fIdx++) {
            const field = fields[fIdx];
            if (!field?.name) continue;
            if (field.name === "show_care_week" || field.name === "row_type") continue;

            const colIdx = Number.isInteger(field.cellIndex) ? field.cellIndex : fIdx;
            const rawCellValue = rowItem[field.name] ?? "";
            cells.push({
              colIdx,
              paragraphs: scaleIndentsForTableCells(parseHtmlToParagraphs(rawCellValue)),
            });
          }
        }

        const pbPos = stripCellPageBreaks(cells);
        formattedRows.push({ cells, pbBefore: pbPos.before, pbAfter: pbPos.after });
      }

      tableLoops.push({
        tableIndex,
        startRowIndex,
        rowSpan: Number(loop.source?.rowSpan) || 0,
        rows: formattedRows,
        removable: Boolean(loop.removable),
        // 4-col label/data matrices (exactly two fields on cols 1 & 3) must protect
        // cols 0 & 2 even when client round-trips dropped protectedColIndices —
        // otherwise writes land in vertically merged label cells and duplicate content.
        protectedColIndices: (() => {
          if (Array.isArray(loop.protectedColIndices) && loop.protectedColIndices.length > 0) {
            return loop.protectedColIndices;
          }
          const flds = fields.filter((f) => Number.isInteger(f.cellIndex));
          const cols = new Set(flds.map((f) => f.cellIndex));
          return flds.length === 2 && cols.has(1) && cols.has(3) ? [0, 2] : [];
        })(),
        labelRegions: Array.isArray(loop.geometry?.labelRegions) ? loop.geometry.labelRegions : [],
      });
    }

    let defaultFontFamily = "Arial";
    try {
      defaultFontFamily = (await getDocxDefaultFont(templatePath)) || "Arial";
    } catch (_e) {
      defaultFontFamily = "Arial";
    }

    const removeTableIndices = [];
    // Region-replacement variables own their tables; the generic removal pass
    // must not touch them or its live-recounted indices would shift.
    const regionOwnedTables = new Set();
    for (const v of structure.variables || []) {
      const src = v.source || {};
      if (!Array.isArray(src.regionTables) || src.regionTables.length === 0) continue;
      const anchorIdx = src.blockId && String(src.blockId).startsWith("p_")
        ? paragraphBlockIndex(src.blockId)
        : null;
      const userValue = data[v.name] ?? v.defaultValue ?? "";
      for (const tid of src.regionTables) regionOwnedTables.add(tableBlockIndex(tid));
      regionVariables.push({
        name: v.name,
        anchorIdx,
        deleteIdx: Array.isArray(src.replacedParagraphs)
          ? src.replacedParagraphs.map(paragraphBlockIndex)
          : [],
        tableIdx: src.regionTables.map(tableBlockIndex),
        blocks: parseHtmlToParagraphs(userValue),
      });
    }
    const removeParagraphIndices = [];
    for (const blockId of structure.removeBlocks || []) {
      if (String(blockId).startsWith("tbl_")) {
        const idx = tableBlockIndex(blockId);
        if (!regionOwnedTables.has(idx)) removeTableIndices.push(idx);
      } else if (String(blockId).startsWith("p_")) {
        removeParagraphIndices.push(paragraphBlockIndex(blockId));
      }
    }

    // Author content the mapping never bound (derived at analysis, see
    // enrich/residual.js). A dean can bind one of those lines later without the
    // mapping recomputing, so anything this build actually writes is never
    // removed even if the older list still names it.
    const writtenBodyIndices = new Set([
      ...tabularCellVariables.map((fill) => fill.bodyIndex),
      ...(structure.variables || []).map((v) => v.source?.bodyIndex),
    ]);
    const removeBodyIndices = (Array.isArray(structure.removeBodyIndices) ? structure.removeBodyIndices : [])
      .filter((i) => Number.isInteger(i) && !writtenBodyIndices.has(i))
      .sort((a, b) => b - a);

    // Defensive: overlapping paragraph-range variables double-render and corrupt
    // snapshot refs (second write hits deleted paragraphs). Keep the first.
    const keptParagraphVariables = [];
    for (const pv of paragraphVariables) {
      const s = pv.paragraphIndex;
      const e = Number.isInteger(pv.endParagraphIndex) ? pv.endParagraphIndex : pv.paragraphIndex;
      const clashes = keptParagraphVariables.some((k) => {
        const ks = k.paragraphIndex;
        const ke = Number.isInteger(k.endParagraphIndex) ? k.endParagraphIndex : k.paragraphIndex;
        return s <= ke && ks <= e;
      });
      if (!clashes) keptParagraphVariables.push(pv);
    }
    paragraphVariables.length = 0;
    paragraphVariables.push(...keptParagraphVariables);

    const script = buildDocbuilderScript(path.resolve(templatePath), outputPath, {
      searchReplacements,
      paragraphVariables,
      tableCellVariables,
      tabularCellVariables,
      removeBodyIndices,
      tableLoops,
      removeTableIndices,
      removeParagraphIndices,
      regionVariables,
      defaultFontFamily,
    });

    if (process.env.DEBUG_SCRIPT) { try { require("fs").writeFileSync(process.env.DEBUG_SCRIPT, script); } catch(e) { console.log("DBGFAIL " + e.message); } } /* DEBUG_SCRIPT_COPY */
    await fs.writeFile(scriptPath, script, "utf8");

    await execFileAsync(DOCBUILDER_PATH, [scriptPath], {
      env: { ...process.env, LD_LIBRARY_PATH: LIB_DIR },
      maxBuffer: 50 * 1024 * 1024,
    });

    const docxBuffer = await fs.readFile(outputPath);
    return { buffer: docxBuffer };
  } catch (err) {
    throw new AppError(`DocBuilder document compilation failed: ${err.message}`, 500);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

module.exports = {
  buildDocumentWithDocbuilder,
  buildDeclarativeDocbuilderScript,
  buildDocbuilderScript,
};
