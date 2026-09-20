// Declarative DOCX filling through ONLYOFFICE Document Builder using compiled Semantic Slots.
const { execFile } = require("child_process");
const { promisify } = require("util");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const AdmZip = require("adm-zip");
const { AppError } = require("../../../shared/utils/AppError");
const { getDocxDefaultFont } = require("../../../shared/utils/docx-font");
const { parseHtmlToRuns, parseHtmlToParagraphs } = require("./html-parse");

const execFileAsync = promisify(execFile);
const DOCBUILDER_PATH = process.env.DOCBUILDER_PATH || "/usr/bin/onlyoffice-documentbuilder";
const LIB_DIR = process.env.DOCBUILDER_LIB_DIR || "/opt/onlyoffice/documentbuilder";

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
    let slots = resolveSlotsFromTemplate(absPath, structure);

    if (!slots && structure && (structure.variables || structure.loops)) {
      const { buildSlotManifest } = require("./template-compiler");
      const manifest = buildSlotManifest(structure);
      if (manifest?.slots?.scalars?.length || manifest?.slots?.loops?.length) {
        slots = manifest.slots;
      }
    }

    if (!slots) {
      throw new AppError("Template does not contain compiled semantic slots", 400);
    }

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
  } catch (err) {
    throw new AppError(`DocBuilder document compilation failed: ${err.message}`, 500);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

module.exports = {
  buildDocumentWithDocbuilder,
  buildDeclarativeDocbuilderScript,
  resolveSlotsFromTemplate,
};
