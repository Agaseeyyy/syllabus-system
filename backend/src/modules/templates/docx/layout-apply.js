const path = require("path");
const { runDocbuilderScript } = require("./docbuilder-runtime");

/**
 * Applies planned table-layout edits through the Document Builder object model.
 *
 * `SetWidth`/`SetWrappingStyle` are not obvious: the width measure takes the
 * unit name first and only accepts "twips", "percent", "auto" or "nil" — any
 * other string silently stores an auto width — and `SetWrappingStyle(true)` is
 * what removes a table's position anchor.
 */
function buildLayoutApplyScript(filePath, outputPath, edits) {
  const absoluteInput = path.resolve(filePath);
  const absoluteOutput = path.resolve(outputPath);
  return `builderJS.OpenFile(${JSON.stringify(absoluteInput)});
var doc = Api.GetDocument();
var edits = ${JSON.stringify(edits)};
var seen = 0;
var applied = [];
var findEdit = function (ordinal) {
  for (var e = 0; e < edits.length; e++) {
    if (edits[e].tableIndex === ordinal) return edits[e];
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
// The ordinal has to match ./layout-probe exactly, block-level content controls
// included, or an edit lands on the wrong table.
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
console.log(JSON.stringify({ expected: edits.length, applied: applied }));
builderJS.SaveFile("docx", ${JSON.stringify(absoluteOutput)});
builderJS.CloseFile();
`;
}

async function applyLayoutEdits(filePath, outputPath, edits) {
  const stdout = await runDocbuilderScript(buildLayoutApplyScript(filePath, outputPath, edits));
  const result = JSON.parse(
    String(stdout)
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.startsWith("{")) ?? "{}",
  );
  const missing = edits
    .map((edit) => edit.tableIndex)
    .filter((index) => !(result.applied ?? []).includes(index));
  if (missing.length) {
    throw new Error(`Layout edits could not be applied to tables ${missing.join(", ")}`);
  }
  return result;
}

module.exports = { buildLayoutApplyScript, applyLayoutEdits };
