// Static Document Builder layout applier. Node ships data only: the CLI
// passes { filePath, outputPath, edits } as --argument JSON and it arrives as
// the global `Argument` (see templates/docx/docbuilder-runtime.js).
//
// Applies planned table-layout edits and materializes label-header tab grids
// (docx/label-grid.js) into real borderless tables through the Document Builder
// object model.
//
// `SetWidth`/`SetWrappingStyle` are not obvious: the width measure takes the
// unit name first and only accepts "twips", "percent", "auto" or "nil" — any
// other string silently stores an auto width — and `SetWrappingStyle(true)` is
// what removes a table's position anchor.
//
// The JSON line on stdout ({ expected, applied, gridsApplied }) is the
// Node-side contract (applyLayoutEdits verifies every requested edit was
// reached).

var cfg = Argument;

builderJS.OpenFile(cfg.filePath);
var doc = Api.GetDocument();
var edits = cfg.edits;
var tableEdits = [];
var gridEdits = [];
for (var ei = 0; ei < edits.length; ei++) {
  if (edits[ei].kind === "materializeLabelGrid") gridEdits.push(edits[ei]);
  else tableEdits.push(edits[ei]);
}
var seen = 0;
var applied = [];
var findEdit = function (ordinal) {
  for (var e = 0; e < tableEdits.length; e++) {
    if (tableEdits[e].tableIndex === ordinal) return tableEdits[e];
  }
  return null;
};
var applyTo = function (table, ordinal, edit) {
  if (edit.unfloat) table.SetWrappingStyle(true);
  if (edit.justify) table.SetJc(edit.justify);
  if (typeof edit.widthTwips === "number") table.SetWidth("twips", edit.widthTwips);
  if (typeof edit.indentTwips === "number") table.SetTableInd(edit.indentTwips);
  if (edit.fixedLayout) table.SetTableLayout("fixed");
  if (edit.columnWidthsTwips) {
    for (var r = 0; r < table.GetRowsCount(); r++) {
      var row = table.GetRow(r);
      for (var c = 0; c < row.GetCellsCount() && c < edit.columnWidthsTwips.length; c++) {
        row.GetCell(c).SetWidth("twips", edit.columnWidthsTwips[c]);
      }
    }
  }
  applied.push(ordinal);
};
// The ordinal has to match ./probe-layout.script.js exactly, block-level content
// controls included, or an edit lands on the wrong table.
var walk = function (content) {
  for (var i = 0; i < content.GetElementsCount(); i++) {
    var el = content.GetElement(i);
    if (!el || !el.GetClassType) continue;
    var kind = el.GetClassType();
    if (kind === "table") {
      var ordinal = seen;
      seen++;
      var edit = findEdit(ordinal);
      if (edit) applyTo(el, ordinal, edit);
    } else if (kind === "blockLvlSdt" && el.GetContent) {
      walk(el.GetContent());
    }
  }
};
walk(doc);

// Grid materialization runs after the table walk on purpose: the walk counts
// table ordinals, and a materialized table inserted before the walk would
// shift every later ordinal.
var gridsApplied = [];
var BORDERS = ["Top", "Left", "Bottom", "Right", "InsideH", "InsideV"];

var writeCell = function (cell, cellDef) {
  var content = cell.GetContent();
  var paragraphs = cellDef.paragraphs || [];
  // Same pattern fill-document.script.js's fillBlockScalar verified on 9.4:
  // clear the container, push every line, then drop the bare paragraph
  // RemoveAllElements leaves behind as the container's host (pushed elements
  // land after it and it renders as a blank line above the text).
  content.RemoveAllElements();
  for (var pi = 0; pi < paragraphs.length; pi++) {
    var p = Api.CreateParagraph();
    if (!p) continue;
    try { p.SetJc(paragraphs[pi].align || "left"); } catch (_eJc) {}
    var runs = paragraphs[pi].runs || [];
    for (var ri = 0; ri < runs.length; ri++) {
      var run = Api.CreateRun();
      if (runs[ri].bold) run.SetBold(true);
      if (runs[ri].italic) run.SetItalic(true);
      if (typeof runs[ri].size === "number") {
        try { run.SetFontSize(runs[ri].size); } catch (_eSz) {}
      }
      if (runs[ri].family) {
        try { run.SetFontFamily(String(runs[ri].family)); } catch (_eFm) {}
      }
      run.AddText(String(runs[ri].text || ""));
      p.AddElement(run);
    }
    content.Push(p);
  }
  while (content.GetElementsCount() > 1) {
    var lead = content.GetElement(0);
    var leadType = lead && lead.GetClassType ? lead.GetClassType() : "";
    if (leadType !== "paragraph") break;
    if (String(lead.GetText ? lead.GetText() : "").replace(/\s/g, "") !== "") break;
    content.RemoveElement(0);
  }
};

var materializeGrid = function (edit) {
  var anchor = edit.anchorBodyIndex;
  if (anchor >= doc.GetElementsCount()) {
    throw new Error("Label grid anchor " + anchor + " is past the end of the body");
  }
  var remove = (edit.removeBodyIndices || []).slice().sort(function (a, b) { return b - a; });
  for (var vi = 0; vi < remove.length; vi++) {
    var member = doc.GetElement(remove[vi]);
    if (!member || member.GetClassType() !== "paragraph") {
      throw new Error("Label grid member " + remove[vi] + " is not a paragraph (anchor " + anchor + ")");
    }
  }
  var cols = edit.cells[0].length;
  // The two installed binaries disagree on CreateTable's dimension order:
  // /opt/onlyoffice/documentbuilder-9.4 (the server's DOCBUILDER_PATH, and
  // what backend/.env points at) takes (rows, cols) per the 9.4 docs, while
  // the older /usr/bin/onlyoffice-documentbuilder takes (cols, rows). This
  // runs under 9.4 — same order as createRichTable in fill-document.script.js.
  var tbl = Api.CreateTable(edit.cells.length, cols);
  // Verify the created shape: the old binary reading (rows, cols) as
  // (cols, rows) transposes the grid and silently drops the overflow
  // columns, corrupting the stored file. Fail loudly instead.
  var madeRows = tbl.GetRowsCount ? tbl.GetRowsCount() : edit.cells.length;
  var madeCols = tbl.GetRow(0).GetCellsCount ? tbl.GetRow(0).GetCellsCount() : cols;
  if (madeRows !== edit.cells.length || madeCols !== cols) {
    throw new Error("Builder created " + madeRows + "x" + madeCols + " for a "
      + edit.cells.length + "x" + cols + " grid — DOCBUILDER_PATH points at a "
      + "binary whose CreateTable dimension order disagrees with this script. "
      + "Point it at the 9.4 build from backend/.env.");
  }
  // A dxa total, not percent 100: the Layer 1 pass rewrites a percent-width
  // table on every upload, and the cells already carry exact twip widths.
  if (edit.colWidthTwips > 0) {
    try { tbl.SetWidth("twips", edit.colWidthTwips * cols); } catch (_eW) {}
  } else {
    try { tbl.SetWidth("percent", 100); } catch (_eW0) {}
  }
  try { tbl.SetTableLayout("fixed"); } catch (_eL) {}
  for (var bi = 0; bi < BORDERS.length; bi++) {
    try { tbl["SetTableBorder" + BORDERS[bi]]("none", 0, 0, 255, 255, 255); } catch (_eB) {}
  }
  for (var r = 0; r < edit.cells.length; r++) {
    var row = tbl.GetRow(r);
    for (var c = 0; c < cols; c++) {
      var cell = row && row.GetCell ? row.GetCell(c) : null;
      if (!cell) continue;
      if (edit.colWidthTwips > 0) {
        try { cell.SetWidth("twips", edit.colWidthTwips); } catch (_eW2) {}
      }
      writeCell(cell, edit.cells[r][c] || { paragraphs: [] });
    }
  }
  // Deletions first, descending, then the table takes the anchor's slot: every
  // element after the deleted rows shifts up exactly as far as the insert shifts
  // it back, and the descending-anchor order keeps later grids' indices valid.
  for (var di = 0; di < remove.length; di++) doc.RemoveElement(remove[di]);
  doc.AddElement(anchor, tbl);
  gridsApplied.push(anchor);
};
gridEdits.sort(function (a, b) { return b.anchorBodyIndex - a.anchorBodyIndex; });
for (var gi = 0; gi < gridEdits.length; gi++) materializeGrid(gridEdits[gi]);

console.log(JSON.stringify({ expected: tableEdits.length, applied: applied, gridsApplied: gridsApplied }));
builderJS.SaveFile("docx", cfg.outputPath);
builderJS.CloseFile();
