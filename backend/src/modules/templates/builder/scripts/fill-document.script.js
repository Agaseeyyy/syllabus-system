// Static Document Builder fill program for compiled Semantic Slots.
// Node ships data only: the CLI passes the fill plan as --argument JSON and it
// arrives as the global `Argument` (see templates/docx/docbuilder-runtime.js).
//
// Expected shape:
//   { templatePath, outputPath, defaultFontFamily,
//     scalars: [{ kind: "inline"|"block", tag, runs?|paragraphs? }],
//     loops:   [{ tag, rows: [{ cells: [{ colIdx, paragraphs }] }], protectedCols? }] }
//
// Marker strings MISSING_SLOT:<tag> and LEFTOVER_TOKENS:<csv> are the
// Node-side error contract (AppError 409 mapping); do not rename them.

var cfg = Argument;

builderJS.OpenFile(cfg.templatePath);
var doc = Api.GetDocument();

function addRunText(r, text) {
  var textLines = String(text || "").split("\n");
  for (var li = 0; li < textLines.length; li++) {
    if (li > 0) r.AddLineBreak();
    r.AddText(textLines[li]);
  }
}

function applyVertAlign(r, rData) {
  if (rData.superscript) { try { r.SetVertAlign("superscript"); } catch (_eSup) {} }
  if (rData.subscript) { try { r.SetVertAlign("subscript"); } catch (_eSub) {} }
}

// Template paragraphs often carry w:jc "both": justified body text in the
// source document. Rich-text values cannot express justification (the editor
// defaults to left), so a filled slot only keeps justify/distribute when the
// content explicitly asked for it — otherwise it downgrades to left.
function normalizeJustification(p, explicitJc) {
  if (explicitJc) { try { p.SetJc(explicitJc); } catch (_eSet) {} return; }
  var jc = "";
  try { jc = String(p.GetJc ? p.GetJc() : ""); } catch (_eGet) {}
  if (jc === "both" || jc === "distribute") { try { p.SetJc("left"); } catch (_eDown) {} }
}

// Emphasis policy: block/loop/table runs are truthiness-only (an authored
// style comes from the inherited context, not the value), while inline runs
// carry an explicit false to clear the host run's formatting, so they use
// `!== undefined`. This asymmetry is measured behaviour, not sloppiness.
// Caps/smallCaps are always cleared: the host style or TextPr may force
// uppercase, but the rich editor has no caps concept, so the value's own
// casing is the truth.
function makeTextRun(rData, fontFamily) {
  var r = Api.CreateRun();
  if (fontFamily) r.SetFontFamily(fontFamily);
  try { r.SetCaps(false); } catch (_eCaps) {}
  try { r.SetSmallCaps(false); } catch (_eSCaps) {}
  if (rData.bold) r.SetBold(true);
  if (rData.italic) r.SetItalic(true);
  if (rData.underline) r.SetUnderline(true);
  if (rData.strikeout) r.SetStrikeout(true);
  applyVertAlign(r, rData);
  addRunText(r, rData.text);
  return r;
}

function makeInlineRun(rData, textPr) {
  var r = Api.CreateRun();
  if (textPr) r.SetTextPr(textPr);
  try { r.SetCaps(false); } catch (_eCaps) {}
  try { r.SetSmallCaps(false); } catch (_eSCaps) {}
  if (rData.bold !== undefined) r.SetBold(rData.bold);
  if (rData.italic !== undefined) r.SetItalic(rData.italic);
  if (rData.underline !== undefined) r.SetUnderline(rData.underline);
  if (rData.strikeout) r.SetStrikeout(true);
  applyVertAlign(r, rData);
  addRunText(r, rData.text);
  return r;
}

function fillParagraph(p, pData, fontFamily) {
  normalizeJustification(p, pData.jc);
  if (pData.indentLeft) p.SetIndLeft(pData.indentLeft);
  if (pData.hangIndent) p.SetIndFirstLine(-pData.hangIndent);
  var runs = pData.runs || [];
  for (var ri = 0; ri < runs.length; ri++) {
    p.AddElement(makeTextRun(runs[ri] || {}, fontFamily));
  }
}

function createRichTable(rows, colPercentages) {
  if (!rows || !rows.length) return null;
  var fontFamily = cfg.defaultFontFamily;
  var nRows = rows.length;
  var nCols = 1;
  for (var i = 0; i < nRows; i++) {
    if (rows[i] && rows[i].length > nCols) nCols = rows[i].length;
  }
  // Office API 9.4: CreateTable(rows, cols) — the old (cols, rows) order
  // produced a transposed table and out-of-bounds GetRow calls.
  var tbl = Api.CreateTable(nRows, nCols);
  try { tbl.SetWidth("percent", 100); } catch (_eW) {}
  var borders = ["Top", "Left", "Bottom", "Right", "InsideH", "InsideV"];
  for (var bi = 0; bi < borders.length; bi++) {
    try { tbl["SetTableBorder" + borders[bi]]("single", 4, 0, 0, 0, 0); } catch (_eB) {}
  }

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
  var colWidthsTwips = [];
  for (var wi = 0; wi < colPcts.length; wi++) {
    colWidthsTwips.push(Math.max(720, Math.round(totalTableTwips * (colPcts[wi] / 100))));
  }

  for (var r = 0; r < nRows; r++) {
    var rowData = rows[r] || [];
    var rowEl = tbl.GetRow(r);
    if (!rowEl) continue;
    for (var c = 0; c < nCols; c++) {
      var cellVal = rowData[c] || [{ text: "" }];
      var cellEl = rowEl.GetCell(c);
      if (!cellEl) continue;
      try { cellEl.SetWidth("twips", colWidthsTwips[c]); } catch (_eW2) {}
      var content = cellEl.GetContent ? cellEl.GetContent() : null;
      if (!content) continue;
      var p0 = content.GetElement(0);
      if (p0 && p0.RemoveAllElements) p0.RemoveAllElements();
      var cellRuns = Object.prototype.toString.call(cellVal) === "[object Array]"
        ? cellVal
        : [{ text: String(cellVal) }];
      for (var cr = 0; cr < cellRuns.length; cr++) {
        var cv = cellRuns[cr] || {};
        var run = Api.CreateRun();
        if (fontFamily) run.SetFontFamily(fontFamily);
        try { run.SetCaps(false); } catch (_eCaps2) {}
        try { run.SetSmallCaps(false); } catch (_eSCaps2) {}
        if (cv.bold) run.SetBold(true);
        if (cv.italic) run.SetItalic(true);
        if (cv.underline) run.SetUnderline(true);
        if (cv.strikeout) run.SetStrikeout(true);
        applyVertAlign(run, cv);
        addRunText(run, cv.text);
        if (p0 && p0.AddElement) p0.AddElement(run);
      }
    }
  }
  return tbl;
}

// RemoveAllElements cannot truly empty a content container: one bare paragraph
// stays behind as its host and every pushed element lands after it, which reads
// as a blank line above the filled text. Drop those leading blanks, but never
// the last element - a container has to keep a paragraph.
function dropLeadingBlankParagraphs(content) {
  while (content.GetElementsCount() > 1) {
    var lead = content.GetElement(0);
    var leadType = lead && lead.GetClassType ? lead.GetClassType() : "";
    if (leadType !== "paragraph") break;
    var leadText = String(lead.GetText ? lead.GetText() : "");
    if (leadText.replace(/\s/g, "") !== "") break;
    if (lead.GetAllDrawingObjects && lead.GetAllDrawingObjects().length > 0) break;
    content.RemoveElement(0);
  }
}

function fillBlockScalar(scalar, sdts) {
  var content = sdts[0].GetContent();
  content.RemoveAllElements();
  var paragraphs = scalar.paragraphs || [];
  for (var pi = 0; pi < paragraphs.length; pi++) {
    var pData = paragraphs[pi];
    if (!pData) continue;
    if (pData.type === "pageBreak") {
      var pbP = Api.CreateParagraph();
      var pbR = Api.CreateRun();
      pbR.AddPageBreak();
      pbP.AddElement(pbR);
      content.Push(pbP);
      continue;
    }
    if (pData.type === "table") {
      var richTbl = createRichTable(pData.rows, pData.colPercentages);
      if (richTbl) content.Push(richTbl);
      continue;
    }
    var p = Api.CreateParagraph();
    fillParagraph(p, pData, cfg.defaultFontFamily);
    content.Push(p);
  }
  dropLeadingBlankParagraphs(content);
}

// Word and x2t ignore a page break inside a table cell. Add one after the host
// element in the body instead. Match hosts by GetPosInParent, not handle identity.
var bodyBreakPositions = {};

function isTable(el) {
  try { return !!(el && el.GetClassType && el.GetClassType() === "table"); } catch (_e) { return false; }
}

function resolveBodyBreakPos(ctl) {
  var para = null;
  try { para = ctl.GetParentParagraph ? ctl.GetParentParagraph() : null; } catch (_ePar) {}
  if (!para || !para.GetPosInParent) return null;
  var tbl = null;
  try { tbl = para.GetParentTable ? para.GetParentTable() : null; } catch (_eTbl) {}
  if (isTable(tbl)) {
    // Go up to the outermost table so the break lands below the whole layout
    // table, not below an inner one.
    var top = tbl;
    for (var guard = 0; guard < 32; guard++) {
      var parent = null;
      try { parent = top.GetParentTable ? top.GetParentTable() : null; } catch (_eUp) {}
      if (isTable(parent)) top = parent; else break;
    }
    var tp = null;
    try { tp = top.GetPosInParent(); } catch (_eTp) {}
    return (typeof tp === "number") ? tp : null;
  }
  var pp = null;
  try { pp = para.GetPosInParent(); } catch (_ePp) {}
  return (typeof pp === "number") ? pp : null;
}

function fillInlineScalar(scalar, sdts) {
  for (var si = 0; si < sdts.length; si++) {
    var ctl = sdts[si];
    var existingRun = ctl.GetElement(0);
    var textPr = existingRun ? existingRun.GetTextPr() : null;
    // Use the content control's parent paragraph. The seeded run's own
    // GetParentParagraph() returns a handle with no paragraph API.
    var hostPara = null;
    try { hostPara = ctl.GetParentParagraph ? ctl.GetParentParagraph() : null; } catch (_eHost) {}
    // Save the break position before the content swap. The content control stays
    // attached, so resolving it after the swap would also work.
    if (scalar.pageBreakAfter) {
      var pos = resolveBodyBreakPos(ctl);
      if (pos !== null) bodyBreakPositions[pos] = true;
    }
    ctl.RemoveAllElements();
    var runs = scalar.runs || [];
    // Push, not AddElement: on an inline SDT the engine's AddElement inserts
    // before its last element, so a multi-run value (name, line break, title)
    // lands rotated (measured on the installed build: A,B,C saved as B,C,A).
    // Push appends and consumes the leftover bare run from RemoveAllElements.
    for (var ri = 0; ri < runs.length; ri++) {
      ctl.Push(makeInlineRun(runs[ri], textPr));
    }
    // The host paragraph keeps its own pPr for justification. Caps live in
    // the run style. Normalize it through the content control's parent.
    if (hostPara) normalizeJustification(hostPara, scalar.align);
  }
}

var scalars = cfg.scalars || [];
for (var sci = 0; sci < scalars.length; sci++) {
  var scalar = scalars[sci];
  var sdts = doc.GetContentControlsByTag(scalar.tag);
  if (!sdts || sdts.length === 0) throw new Error("MISSING_SLOT:" + scalar.tag);
  if (scalar.kind === "block") fillBlockScalar(scalar, sdts);
  else fillInlineScalar(scalar, sdts);
}

// Insert from the highest saved position down. A break at index k shifts only
// the elements above k, so the lower positions stay valid for their own insert.
var breakPositions = Object.keys(bodyBreakPositions).map(Number).sort(function (a, b) { return b - a; });
for (var bpi = 0; bpi < breakPositions.length; bpi++) {
  var breakPos = breakPositions[bpi];
  if (breakPos < 0 || breakPos + 1 > doc.GetElementsCount()) continue;
  var breakPara = Api.CreateParagraph();
  var breakRun = Api.CreateRun();
  breakRun.AddPageBreak();
  breakPara.AddElement(breakRun);
  doc.AddElement(breakPos + 1, breakPara);
}

function fillLoopTable(loop) {
  var markers = doc.GetContentControlsByTag(loop.tag);
  if (!markers || markers.length === 0) throw new Error("MISSING_SLOT:" + loop.tag);
  var marker = markers[0];
  var protoCell = marker.GetParentTableCell ? marker.GetParentTableCell() : null;
  if (!protoCell) throw new Error("MISSING_SLOT:" + loop.tag + "(no parent cell)");
  var protoRow = protoCell.GetParentRow ? protoCell.GetParentRow() : null;
  var tbl = protoCell.GetParentTable ? protoCell.GetParentTable() : null;
  if (!tbl || !protoRow) throw new Error("MISSING_SLOT:" + loop.tag + "(no parent row/table)");
  try { if (marker.Delete) marker.Delete(); } catch (_eDel) {}

  var rowsData = loop.rows || [];
  if (rowsData.length === 0) {
    protoCell.RemoveRow();
    return;
  }

  var curAnchor = protoCell;
  // Snapshot one prototype paragraph per mapped column before anything is
  // written. Rows added below the prototype come back from AddRow with bare
  // paragraphs, so without this they fall back to the table style and render
  // centred. The snapshot is a detached copy with its runs stripped: pPr only.
  var fmtHosts = {};
  for (var hi = 0; hi < rowsData.length; hi++) {
    var hCells = rowsData[hi].cells;
    for (var hc = 0; hc < hCells.length; hc++) {
      var hCol = hCells[hc].colIdx;
      if (Object.prototype.hasOwnProperty.call(fmtHosts, hCol)) continue;
      var hCell = protoRow.GetCell(hCol);
      var hPara = hCell && hCell.GetContent ? hCell.GetContent().GetElement(0) : null;
      var snap = null;
      try {
        if (hPara && hPara.Copy) {
          snap = hPara.Copy();
          snap.RemoveAllElements();
        }
      } catch (_eSnap) {
        snap = null;
      }
      fmtHosts[hCol] = snap;
    }
  }

  var firstRowIndex = -1;
  try { if (protoRow.GetIndex) firstRowIndex = protoRow.GetIndex(); } catch (_eIdx) {}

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
      var fmtHost = Object.prototype.hasOwnProperty.call(fmtHosts, cellInfo.colIdx)
        ? fmtHosts[cellInfo.colIdx]
        : null;
      var templateParas = [];
      for (var ti = 0; ti < cellInfo.paragraphs.length; ti += 1) {
        var tData = cellInfo.paragraphs[ti];
        if (!tData || tData.type === "pageBreak") {
          templateParas.push(null);
          continue;
        }
        var clone = null;
        try {
          if (fmtHost && fmtHost.Copy) {
            clone = fmtHost.Copy();
            clone.RemoveAllElements();
          }
        } catch (_eClone) {
          clone = null;
        }
        templateParas.push(clone);
      }
      cellContent.RemoveAllElements();
      for (var pi = 0; pi < cellInfo.paragraphs.length; pi++) {
        var pData = cellInfo.paragraphs[pi];
        if (!pData || pData.type === "pageBreak") continue;
        var p = templateParas[pi] || Api.CreateParagraph();
        fillParagraph(p, pData, cfg.defaultFontFamily);
        cellContent.Push(p);
      }
      dropLeadingBlankParagraphs(cellContent);
    }
  }

  // AddRow copies the prototype's lone vMerge "restart", so every added row starts a
  // new merge. x2t paginates that shape wrong: it repeats the header row and drops
  // the first data row. Re-merge the label column as one restart+continue block.
  var protectedCols = loop.protectedCols || [];
  if (rowsData.length > 1 && firstRowIndex >= 0 && protectedCols.length) {
    for (var pc = 0; pc < protectedCols.length; pc++) {
      var pcol = protectedCols[pc];
      var colCells = [];
      var canMerge = true;
      for (var ri = 0; ri < rowsData.length; ri++) {
        var rrow = tbl.GetRow(firstRowIndex + ri);
        var rcell = rrow && rrow.GetCell(pcol);
        if (!rcell) {
          canMerge = false;
          break;
        }
        colCells.push(rcell);
      }
      if (canMerge) {
        try { tbl.MergeCells(colCells); } catch (_eMerge) {}
      }
    }
  }
}

var loops = cfg.loops || [];
for (var lpi = 0; lpi < loops.length; lpi++) {
  fillLoopTable(loops[lpi]);
}

(function checkLeftoverTokens() {
  // ApiDocument has no GetText() in the builder runtime: walk body
  // paragraphs plus every table-cell paragraph; token text inside SDTs is
  // reported by the enclosing paragraph.
  var ps = doc.GetAllParagraphs();
  var tbls = doc.GetAllTables ? doc.GetAllTables() : [];
  for (var ti = 0; ti < tbls.length; ti++) {
    var tbl = tbls[ti];
    var rc = tbl.GetRowsCount ? tbl.GetRowsCount() : 0;
    for (var ri = 0; ri < rc; ri++) {
      var row = tbl.GetRow(ri);
      var cc = row && row.GetCellsCount ? row.GetCellsCount() : 0;
      for (var ci = 0; ci < cc; ci++) {
        var cell = row.GetCell(ci);
        var cellContent = cell && cell.GetContent ? cell.GetContent() : null;
        if (cellContent && cellContent.GetAllParagraphs) {
          var cellPs = cellContent.GetAllParagraphs();
          for (var cp = 0; cp < cellPs.length; cp++) ps.push(cellPs[cp]);
        }
      }
    }
  }
  var left = [];
  for (var pi = 0; pi < ps.length; pi++) {
    var matches = null;
    try { matches = String(ps[pi].GetText() || "").match(/\{\{s__[^{}\n]*\}\}/g); } catch (_ePt) {}
    if (!matches) continue;
    for (var j = 0; j < matches.length; j++) {
      if (left.indexOf(matches[j]) === -1) left.push(matches[j]);
    }
  }
  if (left.length) throw new Error("LEFTOVER_TOKENS:" + left.join(","));
})();

builderJS.SaveFile("docx", cfg.outputPath);
builderJS.CloseFile();
