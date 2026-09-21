const path = require("path");
const { runDocbuilderScript } = require("./docbuilder-runtime");

const EMU_PER_TWIP = 635;

/**
 * Reads the table and side-panel geometry a layout decision needs, through the
 * Document Builder object model rather than by parsing OOXML.
 *
 * `ToJSON()` on a table or drawing is the engine's own view of the OOXML
 * properties, so widths arrive in twips and drawing offsets in EMU. The engine's
 * `GetAllTables()` also reaches tables nested inside text boxes, which are sized
 * by their box rather than by the page, so tables are collected from the body
 * element stream instead and arrive in document order. Graphics are read the same
 * way: only a graphic carried by a top-level paragraph stands in the page's flow,
 * which is what a side panel has to do to collide with a table.
 */
function buildLayoutProbeScript(filePath) {
  const absolutePath = path.resolve(filePath);
  return `builderJS.OpenFile(${JSON.stringify(absolutePath)});
var doc = Api.GetDocument();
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
        var tcw = null;
        try { tcw = JSON.parse(row0.GetCell(c).ToJSON().toString()).tcW; } catch (e) { tcw = null; }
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
var section = doc.GetFinalSection();
// GetPageMarginLeft/Right are documented for the 9.4 generation but absent
// from the installed build; section ToJSON carries the same pgMar the OOXML
// does, in twips.
var pgMar = JSON.parse(section.ToJSON().toString()).pgMar || {};
var bodyWidth = section.GetPageWidth() - (pgMar.left || 0) - (pgMar.right || 0);
for (var d = 0; d < drawings.length; d++) {
  // ToJSON throws engine-side on some drawing anchors in the installed build
  // (a catchable TypeError, proven not to poison the run). Size stays readable
  // via GetWidth/GetHeight in EMU, but behindDoc and the position sources do
  // not: an unintrospectable drawing is reported as in-flow, so the collision
  // layer never moves a table against a panel it cannot see.
  var dj = null;
  try { dj = JSON.parse(drawings[d].drawing.ToJSON().toString()); } catch (e) { dj = null; }
  var extent = (dj && dj.extent) || {};
  var posH = (dj && dj.positionH) || {};
  var posV = (dj && dj.positionV) || {};
  var cx = extent.cx !== undefined ? extent.cx : drawings[d].drawing.GetWidth();
  var cy = extent.cy !== undefined ? extent.cy : drawings[d].drawing.GetHeight();
  drawings[d] = {
    anchorIndex: drawings[d].anchorIndex,
    behindDoc: dj ? dj.behindDoc === true : false,
    widthTwips: Math.floor((cx || 0) / ${EMU_PER_TWIP}),
    heightTwips: Math.floor((cy || 0) / ${EMU_PER_TWIP}),
    leftTwips: Math.floor((posH.posOffset || 0) / ${EMU_PER_TWIP}),
    horizontalRelativeFrom: posH.relativeFrom || null,
    verticalRelativeFrom: posV.relativeFrom || null
  };
}
console.log(JSON.stringify({
  bodyWidthTwips: bodyWidth,
  tables: tables,
  drawings: drawings,
  streamLength: position
}));
builderJS.CloseFile();
`;
}

function toFacts(stdout) {
  const line = String(stdout)
    .split("\n")
    .map((s) => s.trim())
    .find((s) => s.startsWith("{"));
  if (!line) {
    throw new Error("Document Builder returned no layout facts");
  }
  return JSON.parse(line);
}

async function readLayoutFacts(filePath) {
  return toFacts(await runDocbuilderScript(buildLayoutProbeScript(filePath)));
}

module.exports = { buildLayoutProbeScript, readLayoutFacts };
