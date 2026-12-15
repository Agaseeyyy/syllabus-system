// Static Document Builder fill program for compiled Semantic Slots.
// Node ships data only: the runtime passes the fill plan through the global
// `Argument` object (see templates/docx/docbuilder-runtime.js).
//
// Expected shape:
//   { templatePath, outputPath, defaultFontFamily,
//     annotationHighlights?: { sdg: "cyan", gad: "yellow", ai: "green" },
//     annotationLegend?: string (present only when the plan carries a mark),
//     scalars: [{ kind: "inline"|"block", tag, runs?|paragraphs? }],
//     loops:   [{ tag, rows: [{ cells: [{ colIdx, paragraphs }] }], preserveRows?, protectedCols? }] }
//
// Marker strings MISSING_SLOT:<tag> and LEFTOVER_TOKENS:<csv> are the
// Node-side error contract (AppError 409 mapping); do not rename them.

var cfg = Argument;

builderJS.OpenFile(cfg.templatePath);
var doc = Api.GetDocument();
var unnumberedLevel = doc.CreateNumbering("numbered").GetLevel(0);
unnumberedLevel.SetCustomType("none", "", "left");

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

function applyImportedTextStyle(r, rData) {
  if (rData.fontSize) r.SetFontSize(rData.fontSize * 2);
  if (rData.fontFamily) r.SetFontFamily(rData.fontFamily);
  if (/^#[a-f0-9]{6}$/i.test(rData.color || "")) {
    r.SetColor(Api.RGB(parseInt(rData.color.slice(1, 3), 16), parseInt(rData.color.slice(3, 5), 16), parseInt(rData.color.slice(5, 7), 16)));
  }
}

// Manual SDG/GAD/AI annotations: a run carries only the dimension key, and the
// Word highlight value (highlightColor enumeration) arrives in the payload.
// Missing map or key = no highlight, so an export with the layer off applies
// nothing even if a stale key survived.
function applyAnnotationHighlight(r, rData) {
  if (!rData.annotation || !cfg.annotationHighlights) return;
  var highlight = cfg.annotationHighlights[rData.annotation];
  if (!highlight) return;
  try { r.SetHighlight(highlight); } catch (_eHighlight) {
    // One refused highlight must never abort the whole fill, but it must not
    // vanish either: the runtime relays this line to the backend log.
    if (typeof console !== "undefined" && console.log) {
      console.log("ANNOTATION_HIGHLIGHT_FAILED:" + JSON.stringify({
        annotation: String(rData.annotation),
        highlight: String(highlight),
        reason: String((_eHighlight && _eHighlight.message) || _eHighlight)
      }));
    }
  }
}

// One-line key printed once, immediately above the first table that
// carries a highlight. The payload carries the legend text only when the
// plan has a mark, so an unmarked document never gets the line.
var annotationLegendInserted = false;
function dataHasAnnotation(data) {
  if (Array.isArray(data)) {
    for (var i = 0; i < data.length; i++) if (dataHasAnnotation(data[i])) return true;
    return false;
  }
  if (data && typeof data === "object") {
    if (typeof data.annotation === "string" && data.annotation) return true;
    for (var key in data) if (dataHasAnnotation(data[key])) return true;
  }
  return false;
}
function makeAnnotationLegendParagraph() {
  var p = Api.CreateParagraph();
  var r = Api.CreateRun();
  r.AddText(cfg.annotationLegend);
  try { r.SetFontSize(18); } catch (_eSize) {}
  try { r.SetColor(Api.RGB(0x59, 0x59, 0x59)); } catch (_eColor) {}
  try { p.SetJc("left"); } catch (_eJc) {}
  p.AddElement(r);
  return p;
}
function insertAnnotationLegendAboveTable(tbl) {
  if (!cfg.annotationLegend || annotationLegendInserted) return;
  try {
    var pos = tbl && tbl.GetPosInParent ? tbl.GetPosInParent() : null;
    if (typeof pos !== "number") return;
    doc.AddElement(pos, makeAnnotationLegendParagraph());
    annotationLegendInserted = true;
  } catch (_eLegend) {}
}

// Filled fields use the same justified default as the editor. Explicit
// content alignment still takes precedence over that default.
function normalizeJustification(p, explicitJc) {
  try { p.SetJc(explicitJc || "both"); } catch (_eSet) {}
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
  applyImportedTextStyle(r, rData);
  applyAnnotationHighlight(r, rData);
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
  applyImportedTextStyle(r, rData);
  applyAnnotationHighlight(r, rData);
  addRunText(r, rData.text);
  return r;
}

function fillParagraph(p, pData, fontFamily, clearInheritedNumbering, templateTextPr) {
  normalizeJustification(p, pData.jc);
  var leftIndent = pData.indentLeft !== undefined ? pData.indentLeft : 0;
  var firstLineIndent = pData.hangIndent !== undefined ? -pData.hangIndent : 0;
  p.SetIndLeft(leftIndent);
  p.SetIndFirstLine(firstLineIndent);
  var spacing = pData.spacing || {};
  if (spacing.before !== undefined) p.SetSpacingBefore(spacing.before);
  if (spacing.after !== undefined) p.SetSpacingAfter(spacing.after);
  if (spacing.line !== undefined) p.SetSpacingLine(spacing.line, spacing.lineRule || "auto");
  var runs = pData.runs || [];
  var nativeList = !!pData.list;
  if (nativeList) {
    // A generated list should not acquire large paragraph gaps from the host
    // document's Normal style. Explicit user spacing still takes precedence.
    if (spacing.before === undefined) p.SetSpacingBefore(0);
    if (spacing.after === undefined) p.SetSpacingAfter(0);
    var numbering = doc.CreateNumbering(pData.list.kind === "bullet" ? "bullet" : "numbered");
    var listLevel = numbering.GetLevel(Math.min(8, pData.list.level || 0));
    var numberTypes = { "alpha-lower": "lowerLetter", "alpha-upper": "upperLetter", "roman-lower": "lowerRoman", "roman-upper": "upperRoman" };
    var bulletSymbols = { disc: "•", circle: "◦", square: "▪", dash: "–", check: "✓" };
    var levelToken = "%" + (Math.min(8, pData.list.level || 0) + 1) + ".";
    if (pData.list.kind === "bullet") listLevel.SetCustomType("bullet", bulletSymbols[pData.list.style] || "•", "left");
    else {
      var outlineAncestors = pData.list.style === "outline" ? pData.list.outlineAncestors || [] : [];
      var numberToken = outlineAncestors.length ? outlineAncestors.join(".") + "." + levelToken : levelToken;
      if (pData.list.style === "outline" && pData.list.trailingDot === false) numberToken = numberToken.replace(/\.$/, "");
      listLevel.SetCustomType(numberTypes[pData.list.style] || "decimal", numberToken, "left");
    }
    // Numbering glyphs have separate text properties from the paragraph runs.
    // Keep symbol fonts for bullets, but match numbered markers to their text.
    var markerFontFamily = (runs[0] && runs[0].fontFamily) || fontFamily;
    if (pData.list.kind !== "bullet" && markerFontFamily) {
      listLevel.GetTextPr().SetFontFamily(markerFontFamily);
    }
    listLevel.SetStart(pData.list.start || 1);
    p.SetNumbering(listLevel);
    if (leftIndent > 0) p.SetTabs([leftIndent], ["left"]);
    // Numbering styles carry their own indentation; use the cell-adjusted
    // paragraph indentation after assigning the semantic numbering.
    p.SetIndLeft(leftIndent);
    p.SetIndFirstLine(firstLineIndent);
  } else if (clearInheritedNumbering) {
    // Loop paragraphs are cloned from a template row. Clear any numbering on
    // that host paragraph when the imported value is plain text, or the
    // template's counter leaks into values such as N/A for CARE WEEK rows.
    p.SetNumbering(unnumberedLevel);
    p.SetIndLeft(leftIndent);
    p.SetIndFirstLine(firstLineIndent);
  }
  for (var ri = 0; ri < runs.length; ri++) {
    var runData = runs[ri] || {};
    if (nativeList && ri === 0) runData = Object.assign({}, runData, { text: String(runData.text || "").slice(pData.list.markerLength || 0) });
    p.AddElement(templateTextPr
      ? makeInlineRun(Object.assign({ bold: false, italic: false, underline: false }, runData), templateTextPr)
      : makeTextRun(runData, fontFamily));
  }
}

function createRichTable(rows, colPercentages, spans) {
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
  // Match the rich editor's cell padding (0.35rem/0.6rem at 96 DPI) so the
  // DOCX/PDF preview keeps the same internal table spacing as the field.
  try {
    tbl.SetTableCellMarginTop(84);
    tbl.SetTableCellMarginBottom(84);
    tbl.SetTableCellMarginLeft(144);
    tbl.SetTableCellMarginRight(144);
  } catch (_eMargin) {}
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
  var tableCells = [];
  for (var tr = 0; tr < nRows; tr++) tableCells.push([]);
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
      tableCells[r][c] = cellEl;
      try { cellEl.SetWidth("twips", colWidthsTwips[c]); } catch (_eW2) {}
      var content = cellEl.GetContent ? cellEl.GetContent() : null;
      if (!content) continue;
      var p0 = content.GetElement(0);
      var cellSpan = spans && spans[r] && spans[r][c];
      if (cellSpan && cellSpan.paragraphs) {
        for (var cp = 0; cp < cellSpan.paragraphs.length; cp++) {
          var paragraphData = cellSpan.paragraphs[cp];
          if (paragraphData.type) continue;
          var cellParagraph = cp === 0 ? p0 : Api.CreateParagraph();
          cellParagraph.RemoveAllElements();
          cellParagraph.SetSpacingBefore(0);
          cellParagraph.SetSpacingAfter(0);
          cellParagraph.SetSpacingLine(240, "auto");
          fillParagraph(cellParagraph, paragraphData, fontFamily);
          if (cellSpan.align && !paragraphData.jc) normalizeJustification(cellParagraph, cellSpan.align);
          if (cp > 0) content.Push(cellParagraph);
        }
        continue;
      }
      if (p0) normalizeJustification(p0, cellSpan && cellSpan.align);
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
        applyImportedTextStyle(run, cv);
        applyAnnotationHighlight(run, cv);
        addRunText(run, cv.text);
        if (p0 && p0.AddElement) p0.AddElement(run);
      }
    }
  }

  // Merge after populating every cell. This preserves each anchor cell's text
  // and gives empty covered cells to ONLYOFFICE as the merge targets.
  var mergeAnchors = [];
  for (var sr = 0; sr < nRows; sr++) {
    for (var sc = 0; sc < nCols; sc++) {
      var span = spans && spans[sr] && spans[sr][sc];
      if (span && ((span.colspan || 1) > 1 || (span.rowspan || 1) > 1)) {
        mergeAnchors.push({ row: sr, column: sc, rowspan: span.rowspan || 1, colspan: span.colspan || 1 });
      }
    }
  }
  mergeAnchors.sort(function(a, b) { return b.row - a.row || b.column - a.column; });
  for (var mi = 0; mi < mergeAnchors.length; mi++) {
    var anchor = mergeAnchors[mi];
    var cellsToMerge = [];
    for (var mr = anchor.row; mr < Math.min(nRows, anchor.row + anchor.rowspan); mr++) {
      for (var mc = anchor.column; mc < Math.min(nCols, anchor.column + anchor.colspan); mc++) {
        var mergeCell = tableCells[mr][mc];
        if (mergeCell) cellsToMerge.push(mergeCell);
      }
    }
    if (cellsToMerge.length > 1) {
      var mergedCell = tbl.MergeCells(cellsToMerge);
      if (!mergedCell) throw new Error("Could not merge imported table cells.");
      var mergedContent = mergedCell.GetContent();
      // Merging combines every covered cell's paragraph, including its empty
      // host. Those trailing hosts inflate headers by one line per column.
      while (mergedContent.GetElementsCount() > 1) {
        var lastIndex = mergedContent.GetElementsCount() - 1;
        var lastParagraph = mergedContent.GetElement(lastIndex);
        if (lastParagraph.GetClassType() !== "paragraph" || String(lastParagraph.GetText()).trim()) break;
        mergedContent.RemoveElement(lastIndex);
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
  var templateParagraph = scalar.drawing ? content.GetElement(0) : null;
  var templateRun = templateParagraph && templateParagraph.GetLastRunWithText ? templateParagraph.GetLastRunWithText() : null;
  var templateTextPr = templateRun && templateRun.GetTextPr ? templateRun.GetTextPr() : null;
  var templateCopy = templateParagraph && templateParagraph.Copy ? templateParagraph.Copy() : null;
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
      var richTbl = createRichTable(pData.rows, pData.colPercentages, pData.spans);
      if (richTbl) {
        if (cfg.annotationLegend && !annotationLegendInserted && dataHasAnnotation(pData.rows)) {
          content.Push(makeAnnotationLegendParagraph());
          annotationLegendInserted = true;
        }
        content.Push(richTbl);
      }
      continue;
    }
    var p = templateCopy ? templateCopy.Copy() : Api.CreateParagraph();
    p.RemoveAllElements();
    fillParagraph(p, pData, cfg.defaultFontFamily, false, templateTextPr);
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
    // The host paragraph keeps its own pPr. Preserve centered/right-aligned
    // metadata, but do not let inherited full justification stretch values
    // such as multiple email addresses after automatic wrapping.
    if (hostPara && scalar.align) {
      normalizeJustification(hostPara, scalar.align);
    } else if (hostPara && scalar.downgradeInheritedJustification) {
      var hostJc = "";
      try { hostJc = String(hostPara.GetJc ? hostPara.GetJc() : ""); } catch (_eGetJc) {}
      if (hostJc === "both" || hostJc === "distribute") {
        try { hostPara.SetJc("left"); } catch (_eSetLeft) {}
      }
    }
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
  if (loop.preserveRows && protoRow.GetIndex() + rowsData.length > tbl.GetRowsCount()) {
    throw new Error("PRESERVED_ROW_COUNT: Recompile this template before filling its managed rows.");
  }
  if (rowsData.length === 0) {
    protoCell.RemoveRow();
    return;
  }
  if (dataHasAnnotation(rowsData)) insertAnnotationLegendAboveTable(tbl);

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
    if (loop.preserveRows) {
      targetRow = tbl.GetRow(firstRowIndex + i);
    } else if (i === 0) {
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
      var fmtHost = loop.preserveRows ? cellContent.GetElement(0) : Object.prototype.hasOwnProperty.call(fmtHosts, cellInfo.colIdx)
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
        fillParagraph(p, pData, cfg.defaultFontFamily, true);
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

// A paragraph-anchored text box beside a floating table does not reserve the
// table's growing height. Put that specific geometry into normal document flow
// after filling, leaving the compiled template intact.
(function flowSidePanels() {
  var section = doc.GetFinalSection();
  var margins = JSON.parse(section.ToJSON().toString()).pgMar || {};
  var bodyWidth = section.GetPageWidth() - (margins.left || 0) - (margins.right || 0);
  for (var index = doc.GetElementsCount() - 1; index > 0; index--) {
    var table = doc.GetElement(index);
    var anchor = doc.GetElement(index - 1);
    if (table.GetClassType() !== "table" || anchor.GetClassType() !== "paragraph") continue;
    var properties = JSON.parse(table.ToJSON().toString()).tblPr || {};
    var position = properties.tblpPr || {};
    var width = properties.tblW || {};
    if (properties.inline !== false || width.type !== "dxa" || width.w <= 0 ||
        position.horzAnchor !== "text" || position.tblpXSpec !== "left") continue;
    var drawings = anchor.GetAllDrawingObjects();
    if (drawings.length !== 1 || !drawings[0].GetContent) continue;
    var drawing = drawings[0];
    var geometry = JSON.parse(drawing.ToJSON().toString());
    if (!geometry.graphic || geometry.graphic.type !== "shape") continue;
    var horizontal = geometry.positionH || {};
    var vertical = geometry.positionV || {};
    if (horizontal.relativeFrom !== "column" || horizontal.percent ||
        vertical.relativeFrom !== "paragraph" || geometry.drawingType !== "anchor") continue;
    var rightStart = Math.round(horizontal.posOffset / 635);
    if (!(rightStart > width.w + 20 && rightStart < bodyWidth) ||
        Math.abs(vertical.posOffset || 0) > 200 * 635) continue;
    var panel = drawing.GetContent();
    if (!panel || panel.GetElementsCount() === 0) continue;

    var group = Api.CreateTable(1, 3);
    group.SetWidth("twips", bodyWidth);
    group.SetTableLayout("fixed");
    group.SetWrappingStyle(true);
    group.SetTableInd(0);
    var sides = ["Top", "Left", "Bottom", "Right", "InsideH", "InsideV"];
    for (var border = 0; border < sides.length; border++) {
      group["SetTableBorder" + sides[border]]("none", 0, 0, 0, 0, 0);
    }
    group.SetTableCellMarginTop(0);
    group.SetTableCellMarginBottom(0);
    group.SetTableCellMarginLeft(0);
    group.SetTableCellMarginRight(0);
    // Keep the nested right border just inside the borderless host: x2t can
    // otherwise suppress it where both table edges share the same coordinate.
    var widths = [width.w + 20, rightStart - width.w - 20, bodyWidth - rightStart];
    for (var column = 0; column < widths.length; column++) {
      var cell = group.GetRow(0).GetCell(column);
      cell.SetWidth("twips", widths[column]);
      cell.SetVerticalAlign("top");
    }
    var left = group.GetRow(0).GetCell(0).GetContent();
    left.RemoveAllElements();
    var tableCopy = table.Copy();
    tableCopy.SetWrappingStyle(true);
    tableCopy.SetTableInd(0);
    left.Push(tableCopy);
    dropLeadingBlankParagraphs(left);
    var right = group.GetRow(0).GetCell(2).GetContent();
    right.RemoveAllElements();
    for (var elementIndex = 0; elementIndex < panel.GetElementsCount(); elementIndex++) {
      var element = panel.GetElement(elementIndex);
      right.Push(element.Copy());
    }
    dropLeadingBlankParagraphs(right);
    drawing.Delete();
    doc.RemoveElement(index);
    doc.AddElement(index, group);

    // The source's blank paragraphs reserved height for the former float.
    // Flow now reserves that height itself; retain only a compact separator.
    var separator = null;
    var nextIndex = index + 1;
    while (nextIndex < doc.GetElementsCount()) {
      var padding = doc.GetElement(nextIndex);
      if (padding.GetClassType() !== "paragraph" || String(padding.GetText()).trim() ||
          padding.GetAllDrawingObjects().length) break;
      var paragraphProperties = JSON.parse(padding.ToJSON().toString()).pPr || {};
      if (paragraphProperties.sectPr || paragraphProperties.pageBreakBefore) break;
      var emptyRunsOnly = true;
      for (var runIndex = 0; runIndex < padding.GetElementsCount(); runIndex++) {
        var paddingRun = padding.GetElement(runIndex);
        if (paddingRun.GetClassType() !== "run" || String(paddingRun.GetText())) {
          emptyRunsOnly = false;
          break;
        }
      }
      if (!emptyRunsOnly) break;
      if (!separator) {
        separator = padding;
        separator.SetSpacingBefore(0);
        separator.SetSpacingAfter(0);
        separator.SetSpacingLine(120, "exact");
        nextIndex++;
      } else {
        doc.RemoveElement(nextIndex);
      }
    }
  }
})();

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
