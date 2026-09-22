// Static Document Builder layout probe. Node ships data only: the CLI passes
// { filePath } as --argument JSON and it arrives as the global `Argument`
// (see templates/docx/docbuilder-runtime.js).
//
// Reads the table and side-panel geometry a layout decision needs, through the
// Document Builder object model rather than by parsing OOXML.
//
// `ToJSON()` on a table or drawing is the engine's own view of the OOXML
// properties, so widths arrive in twips and drawing offsets in EMU. The engine's
// `GetAllTables()` also reaches tables nested inside text boxes, which are sized
// by their box rather than by the page, so tables are collected from the body
// element stream instead and arrive in document order. Graphics are read the
// same way: only a graphic carried by a top-level paragraph stands in the page's
// flow, which is what a side panel has to do to collide with a table.
//
// Every non-blank top-level paragraph is also reported as a bodyParagraphs row, so
// the upload planner (docx/label-grid.js) can group tab-aligned rows into grids and
// materialize label-header ones into real tables. bodyIndex here is the 0-based
// top-level element index — the same convention as extract-blocks.script.js and the
// delete/insert positions in apply-layout.script.js.
//
// The single JSON line on stdout is the Node-side contract (readLayoutFacts).

var EMU_PER_TWIP = 635;

var cfg = Argument;

builderJS.OpenFile(cfg.filePath);
var doc = Api.GetDocument();
// GetFontSize() reports only an explicit w:sz (half-points); style-inherited
// runs return undefined, and a fresh CreateTable cell does not render at the
// body default size, so those runs need the document default as a fallback.
var defaultTextSize = 0;
try { defaultTextSize = doc.GetDefaultTextPr().GetFontSize() || 0; } catch (_eD) {}
var tables = [];
var drawings = [];
var position = 0;
var readTable = function (el, at) {
  var tj = JSON.parse(el.ToJSON().toString());
  var tp = tj.tblPr || {};
  var cols = [];
  var grid = tj.tblGrid || [];
  for (var g = 0; g < grid.length; g++) cols.push(grid[g].w || 0);
  // Under a fixed layout the cells, not the grid, are what the engine lays out with,
  // and the object model has no grid writer: after this module edits a table the grid
  // keeps the old widths while the cells carry the new ones. Read the measured widths
  // whenever they line up 1:1 with the grid, so a second pass sees an unchanged table.
  if (tp.tblLayout === "fixed" && el.GetRowsCount && el.GetRowsCount() > 0) {
    var row0 = el.GetRow(0);
    if (row0 && row0.GetCellsCount && row0.GetCellsCount() === cols.length) {
      var measured = [];
      for (var c = 0; c < cols.length; c++) {
        var tcw;
        try { tcw = JSON.parse(row0.GetCell(c).ToJSON().toString()).tcW; } catch (_e) { tcw = null; }
        if (!tcw || tcw.type !== "dxa" || typeof tcw.w !== "number") { measured = null; break; }
        measured.push(tcw.w);
      }
      if (measured) cols = measured;
    }
  }
  var gridSum = 0;
  for (var k = 0; k < cols.length; k++) gridSum += cols[k];
  return {
    bodyIndex: at,
    indentTwips: typeof tp.tblInd === "number" ? tp.tblInd : 0,
    columnWidthsTwips: cols,
    gridSumTwips: gridSum,
    widthTwips: tp.tblW ? tp.tblW.w : 0,
    widthType: tp.tblW ? tp.tblW.type : null,
    justify: tp.jc || null,
    hasFixedLayout: tp.tblLayout === "fixed",
    floating: tp.inline === false,
    floatCentered: Boolean(tp.tblpPr && tp.tblpPr.tblpXSpec === "center")
  };
};
var walk = function (content) {
  var count = content.GetElementsCount();
  for (var i = 0; i < count; i++) {
    var el = content.GetElement(i);
    position++;
    if (!el || !el.GetClassType) continue;
    var kind = el.GetClassType();
    if (kind === "paragraph" && el.GetAllDrawingObjects) {
      var inPara = el.GetAllDrawingObjects();
      for (var p = 0; p < inPara.length; p++) {
        drawings.push({ drawing: inPara[p], anchorIndex: position });
      }
    } else if (kind === "table") {
      tables.push(readTable(el, position));
    } else if (kind === "blockLvlSdt" && el.GetContent) {
      // A form block is a wrapper, not a layout boundary: its tables are page flow.
      walk(el.GetContent());
    }
  }
};
walk(doc);

// Tab-splitting mirrors readTabCells/walkRunsWithFmt in ./extract-blocks.script.js
// (sandbox scripts cannot share modules — keep both in step). The planner groups
// these rows through the same docx/tabular.js the analysis lane uses, so a split
// that disagreed would give the two lanes different views of one grid.
var TAB_CHAR = String.fromCharCode(9);
var TEXT_MAX = 400;
var RUN_MAX = 24;

function readTabRunFmt(run) {
  var fmt = { bold: false, italic: false };
  try { if (run.GetBold) fmt.bold = !!run.GetBold(); } catch (_eB) {}
  try { if (run.GetItalic) fmt.italic = !!run.GetItalic(); } catch (_eI) {}
  // Effective (style-inherited) size and family: a fresh CreateTable cell uses
  // the builder's table defaults, so without these the materialized lines
  // render smaller than the author's tab paragraphs did.
  try { if (run.GetFontSize) fmt.size = run.GetFontSize(); } catch (_eS) {}
  if (!fmt.size) fmt.size = defaultTextSize;
  try { if (run.GetFontFamily) fmt.family = run.GetFontFamily(); } catch (_eF) {}
  return fmt;
}

function walkTabRuns(para, out) {
  var count = para.GetElementsCount ? para.GetElementsCount() : 0;
  for (var ri = 0; ri < count && out.length < RUN_MAX; ri++) {
    var el = para.GetElement(ri);
    if (!el || !el.GetClassType) continue;
    var kind = el.GetClassType();
    if (kind === "run" || kind === "text") {
      if (!el.GetText) continue;
      var t = String(el.GetText({ TabSymbol: TAB_CHAR }) || "");
      if (t !== "") {
        var fmt = readTabRunFmt(el);
        out.push({ text: t.length > TEXT_MAX ? t.slice(0, TEXT_MAX) : t, bold: fmt.bold, italic: fmt.italic, size: fmt.size, family: fmt.family });
      }
    } else if (kind === "hyperlink") {
      walkTabRuns(el, out);
    }
  }
  return out;
}

function readTabCells(para) {
  var walked = walkTabRuns(para, []);
  var raw = "";
  var offsets = [];
  for (var w = 0; w < walked.length; w++) {
    offsets.push(raw.length);
    raw += walked[w].text;
  }
  var cells = [];
  var formats = [];
  var start = 0;
  for (var k = 0; k <= raw.length; k++) {
    if (k !== raw.length && raw.charAt(k) !== TAB_CHAR) continue;
    var segment = raw.substring(start, k);
    if (segment.trim() !== "") {
      var segStart = start;
      var segEnd = k;
      var cellRuns = [];
      // Clipped to the segment, unlike extract-blocks' whole-run cellFormats:
      // the applier rebuilds cell paragraphs from these runs, so a run that
      // spans the tab must not carry its neighbour's text across.
      for (var r = 0; r < walked.length && cellRuns.length < RUN_MAX; r++) {
        var runStart = offsets[r];
        var runEnd = runStart + walked[r].text.length;
        var from = Math.max(runStart, segStart);
        var to = Math.min(runEnd, segEnd);
        if (to <= from) continue;
        var clip = walked[r].text.substring(from - runStart, to - runStart);
        if (clip === "") continue;
        cellRuns.push({ text: clip, bold: walked[r].bold, italic: walked[r].italic, size: walked[r].size, family: walked[r].family });
      }
      cells.push(segment.trim());
      var align = "";
      try { align = String(para.GetJc() || ""); } catch (_eJc) {}
      formats.push({ align: align, runs: cellRuns });
    }
    start = k + 1;
  }
  return { cells: cells, formats: formats };
}

var bodyParagraphs = [];
for (var pi = 0; pi < doc.GetElementsCount(); pi++) {
  var pel = doc.GetElement(pi);
  if (!pel || !pel.GetClassType || pel.GetClassType() !== "paragraph") continue;
  var ptext = "";
  try { ptext = String(pel.GetText() || ""); } catch (_eP) {}
  if (ptext.trim() === "") continue;
  var row = {
    bodyIndex: pi,
    indLeft: 0,
    numbered: false,
    text: ptext.length > TEXT_MAX ? ptext.slice(0, TEXT_MAX) : ptext
  };
  try {
    var pp = pel.GetParaPr ? pel.GetParaPr() : null;
    if (pp) {
      try { row.numbered = !!(pp.GetNumPr && pp.GetNumPr()); } catch (_eNum) {}
      try { var ind = pp.GetIndLeft ? pp.GetIndLeft() : 0; row.indLeft = typeof ind === "number" ? ind : 0; } catch (_eInd) {}
    }
  } catch (_ePP) {}
  var tab = readTabCells(pel);
  if (tab.cells.length >= 2) {
    row.tabCells = tab.cells;
    row.tabCellFormats = tab.formats;
  }
  bodyParagraphs.push(row);
}

var section = doc.GetFinalSection();
// GetPageMarginLeft/Right are documented for the 9.4 generation but absent
// from the installed build; section ToJSON carries the same pgMar the OOXML
// does, in twips.
var pgMar = JSON.parse(section.ToJSON().toString()).pgMar || {};
var bodyWidth = section.GetPageWidth() - (pgMar.left || 0) - (pgMar.right || 0);
for (var d = 0; d < drawings.length; d++) {
  // ToJSON throws engine-side on some drawing anchors in the installed build
  // (a catchable TypeError that does not poison the run, measured). Size still
  // reads via GetWidth/GetHeight in EMU, but behindDoc and the position sources
  // do not: an unintrospectable drawing is reported as in-flow, so the collision
  // layer never moves a table against a panel it cannot see.
  var dj;
  try { dj = JSON.parse(drawings[d].drawing.ToJSON().toString()); } catch (_eDj) { dj = null; }
  var extent = (dj && dj.extent) || {};
  var posH = (dj && dj.positionH) || {};
  var posV = (dj && dj.positionV) || {};
  var cx = extent.cx !== undefined ? extent.cx : drawings[d].drawing.GetWidth();
  var cy = extent.cy !== undefined ? extent.cy : drawings[d].drawing.GetHeight();
  drawings[d] = {
    anchorIndex: drawings[d].anchorIndex,
    behindDoc: dj ? dj.behindDoc === true : false,
    widthTwips: Math.floor((cx || 0) / EMU_PER_TWIP),
    heightTwips: Math.floor((cy || 0) / EMU_PER_TWIP),
    leftTwips: Math.floor((posH.posOffset || 0) / EMU_PER_TWIP),
    horizontalRelativeFrom: posH.relativeFrom || null,
    verticalRelativeFrom: posV.relativeFrom || null
  };
}
console.log(JSON.stringify({
  bodyWidthTwips: bodyWidth,
  tables: tables,
  drawings: drawings,
  bodyParagraphs: bodyParagraphs,
  streamLength: position
}));
builderJS.CloseFile();
