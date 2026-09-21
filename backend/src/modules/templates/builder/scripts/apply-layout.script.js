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
  for (var pi = 0; pi < paragraphs.length; pi++) {
    var p = pi === 0 ? content.GetElement(0) : Api.CreateParagraph();
    if (!p) continue;
    if (pi === 0 && p.RemoveAllElements) p.RemoveAllElements();
    try { p.SetJc(paragraphs[pi].align || "left"); } catch (_eJc) {}
    var runs = paragraphs[pi].runs || [];
    for (var ri = 0; ri < runs.length; ri++) {
      var run = Api.CreateRun();
      if (runs[ri].bold) run.SetBold(true);
      if (runs[ri].italic) run.SetItalic(true);
      run.AddText(String(runs[ri].text || ""));
      p.AddElement(run);
    }
    if (pi > 0) content.Push(p);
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
  // Measured on the installed build: Api.CreateTable(nCols, nRows) — the
  // 9.4-documentation (rows, cols) order transposes the fresh table here.
  var tbl = Api.CreateTable(cols, edit.cells.length);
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
