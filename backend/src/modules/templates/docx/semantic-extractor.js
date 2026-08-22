const { execFile } = require("child_process");
const { promisify } = require("util");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const { AppError } = require("../../../shared/utils/AppError");

const execFileAsync = promisify(execFile);
const DOCBUILDER_PATH = "/usr/bin/onlyoffice-documentbuilder";
const LIB_DIR = "/opt/onlyoffice/documentbuilder";

/**
 * Extracts semantic document structure (paragraphs, tables, rows, cells)
 * from a DOCX file using ONLYOFFICE DocumentBuilder native DOM APIs.
 */
async function extractSemanticStructure(filePath) {
  if (!filePath) {
    throw new AppError("No file path provided for structure extraction", 400);
  }

  const absolutePath = path.resolve(filePath);
  const tempScriptPath = path.join(
    os.tmpdir(),
    `extract-${Date.now()}-${Math.random().toString(36).slice(2)}.docbuilder`,
  );

  const docbuilderScript = `
builder.OpenFile(${JSON.stringify(absolutePath)});
var oDocument = Api.GetDocument();
var count = oDocument.GetElementsCount();

var sections = [];
var paragraphCount = 0;
var tableCount = 0;

for (var i = 0; i < count; i++) {
  var el = oDocument.GetElement(i);
  var classType = el.GetClassType ? el.GetClassType() : "";
  if (classType === "paragraph") {
    var text = el.GetText ? el.GetText() : "";
    var trimmed = text.trim();
    if (trimmed.length > 0) {
      paragraphCount++;
      var pId = "p_" + paragraphCount;
      // Detect Word auto-numbering: paragraph text starts with a number followed by tab/period (from numPr)
      var hasListFormat = /^\d+[\.\)]\t/.test(trimmed) || /^•\t/.test(trimmed);
      sections.push({
        id: pId,
        blockId: pId,
        type: "paragraph",
        text: trimmed.slice(0, 60),
        fullText: trimmed,
        hasListFormat: hasListFormat,
        position: i
      });
    }
  } else if (classType === "table") {
    tableCount++;
    var tblId = "tbl_" + tableCount;
    var rCount = el.GetRowsCount ? el.GetRowsCount() : 0;
    var fullRows = [];
    var maxCols = 0;
    for (var r = 0; r < rCount; r++) {
      var row = el.GetRow(r);
      var cCount = row.GetCellsCount ? row.GetCellsCount() : 0;
      if (cCount > maxCols) maxCols = cCount;
      var rowTexts = [];
      for (var c = 0; c < cCount; c++) {
        var cell = row.GetCell(c);
        var content = cell.GetContent ? cell.GetContent() : null;
        var cellText = "";
        if (content && content.GetElementsCount) {
          var epCount = content.GetElementsCount();
          for (var ep = 0; ep < epCount; ep++) {
            var pElem = content.GetElement(ep);
            if (pElem && pElem.GetText) {
              var pt = pElem.GetText();
              cellText += (cellText && pt ? "\\n" : "") + (pt || "");
            }
          }
        }
        rowTexts.push(cellText.trim());
      }
      fullRows.push(rowTexts);
    }
    var headerRow = fullRows.length > 0 ? fullRows[0] : [];
    sections.push({
      id: tblId,
      blockId: tblId,
      type: "table",
      rows: rCount,
      cols: maxCols,
      headerTexts: headerRow.map(function(t) { return t.slice(0, 60); }),
      cellPreview: fullRows.slice(0, 5).map(function(row) { return row.map(function(t) { return t.slice(0, 60); }); }),
      fullRows: fullRows,
      repeatable: rCount > 2,
      position: i
    });
  } else {
    // Check for shapes/textboxes that contain paragraphs (e.g., grading system heading inside textbox)
    try {
      if (el.GetClassType && (el.GetClassType() === "shape" || el.GetClassType() === "drawing")) {
        // Try to get content paragraphs from shape
        var shapeContent = el.GetContent ? el.GetContent() : null;
        if (shapeContent && shapeContent.GetElementsCount) {
          for (var s = 0; s < shapeContent.GetElementsCount(); s++) {
            var sEl = shapeContent.GetElement(s);
            if (sEl && sEl.GetClassType && sEl.GetClassType() === "paragraph") {
              var text = sEl.GetText ? sEl.GetText() : "";
              var trimmed = text.trim();
              if (trimmed.length > 0) {
                paragraphCount++;
                var pId = "p_" + paragraphCount;
                sections.push({
                  id: pId,
                  blockId: pId,
                  type: "paragraph",
                  text: trimmed.slice(0, 60),
                  fullText: trimmed,
                  position: i
                });
              }
            }
          }
        }
      }
    } catch(e) {}
  }
}

console.log("EXTRACT_RESULT_START" + JSON.stringify({ sections: sections }) + "EXTRACT_RESULT_END");
builder.CloseFile();
`;

  try {
    await fs.writeFile(tempScriptPath, docbuilderScript, "utf8");

    const { stdout, stderr } = await execFileAsync(
      DOCBUILDER_PATH,
      [tempScriptPath],
      {
        env: {
          ...process.env,
          LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH
            ? `${LIB_DIR}:${process.env.LD_LIBRARY_PATH}`
            : LIB_DIR,
        },
        maxBuffer: 20 * 1024 * 1024,
      },
    );

    const match = stdout.match(/EXTRACT_RESULT_START([\s\S]*?)EXTRACT_RESULT_END/);
    if (!match) {
      throw new AppError(
        `DocumentBuilder extraction failed: ${stderr || stdout || "No output"}`,
        500,
      );
    }

    return JSON.parse(match[1]);
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(`DocBuilder extractor error: ${err.message}`, 500);
  } finally {
    await fs.unlink(tempScriptPath).catch(() => {});
  }
}

module.exports = {
  extractSemanticStructure,
};
