// Declarative DOCX filling through ONLYOFFICE Document Builder using compiled Semantic Slots.
const { execFile } = require("child_process");
const { promisify } = require("util");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const AdmZip = require("adm-zip");
const { AppError } = require("../../../shared/utils/AppError");
const { getDocxDefaultFont } = require("../../../shared/utils/docx-font");
const {
  parseHtmlToRuns,
  parseHtmlToParagraphs,
  scaleIndentsForTableCells,
} = require("./html-parse");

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

// Measured tag set of parseHtmlToRuns: anything else would be silently
// dropped from the filled document, so unsupported markup is an error.
const VALUE_TAG_RE = /<\s*\/?\s*([a-zA-Z0-9]+)[^>]*>/g;
const SUPPORTED_VALUE_TAGS = new Set(["b", "strong", "i", "em", "u", "s", "strike", "sup", "sub", "br", "p", "div", "span"]);
function assertRichTextSupported(html, slotName) {
  VALUE_TAG_RE.lastIndex = 0;
  let m;
  while ((m = VALUE_TAG_RE.exec(html))) {
    const tag = m[1].toLowerCase();
    if (!SUPPORTED_VALUE_TAGS.has(tag)) {
      throw new AppError(
        `Value for slot "${slotName}" uses unsupported markup <${tag}>. Allowed: ${[...SUPPORTED_VALUE_TAGS].join(", ")}.`,
        400,
      );
    }
  }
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
  lines.push(`
function __createRichTable(rows, defaultFontFamily, colPercentages) {
  if (!rows || !rows.length) return null;
  var nRows = rows.length;
  var nCols = 1;
  for (var i = 0; i < nRows; i++) {
    if (rows[i] && rows[i].length > nCols) nCols = rows[i].length;
  }
  // Office API 9.4: CreateTable(rows, cols) — the old (cols, rows) order
  // produced a transposed table and out-of-bounds GetRow calls.
  var tbl = Api.CreateTable(nRows, nCols);
  try { tbl.SetWidth("percent", 100); } catch(eW) {}
  var borders = ["Top", "Left", "Bottom", "Right", "InsideH", "InsideV"];
  for (var bi = 0; bi < borders.length; bi++) {
    try { tbl["SetTableBorder" + borders[bi]]("single", 4, 0, 0, 0, 0); } catch(eB) {}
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
  var colWidthsTwips = colPcts.map(function(pct) { return Math.max(720, Math.round(totalTableTwips * (pct / 100))); });

  for (var r = 0; r < nRows; r++) {
    var rowData = rows[r] || [];
    var rowEl = tbl.GetRow(r);
    if (!rowEl) continue;
    for (var c = 0; c < nCols; c++) {
      var cellVal = rowData[c] || [{ text: "" }];
      var cellEl = rowEl.GetCell(c);
      if (!cellEl) continue;
      try { cellEl.SetWidth("twips", colWidthsTwips[c]); } catch(eW2) {}
      var content = cellEl.GetContent ? cellEl.GetContent() : null;
      if (!content) continue;
      var p0 = content.GetElement(0);
      if (p0 && p0.RemoveAllElements) p0.RemoveAllElements();
      var cellRuns = Array.isArray(cellVal) ? cellVal : [{ text: String(cellVal) }];
      for (var cr = 0; cr < cellRuns.length; cr++) {
        var cv = cellRuns[cr] || {};
        var run = Api.CreateRun();
        if (defaultFontFamily) run.SetFontFamily(defaultFontFamily);
        if (cv.bold) run.SetBold(true);
        if (cv.italic) run.SetItalic(true);
        if (cv.underline) run.SetUnderline(true);
        if (cv.strikeout) run.SetStrikeout(true);
        if (cv.superscript) try { run.SetVertAlign("superscript"); } catch(_eSup) {}
        if (cv.subscript) try { run.SetVertAlign("subscript"); } catch(_eSub) {}
        var text = cv.text || "";
        var textLines = text.split("\\n");
        for (var li = 0; li < textLines.length; li++) {
          if (li > 0) run.AddLineBreak();
          run.AddText(textLines[li]);
        }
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
function __dropLeadingBlankParagraphs(content) {
  while (content.GetElementsCount() > 1) {
    var lead = content.GetElement(0);
    var leadType = lead && lead.GetClassType ? lead.GetClassType() : "";
    if (leadType !== "paragraph") break;
    var leadText = String(lead.GetText ? lead.GetText() : "");
    if (leadText.replace(/\\s/g, "") !== "") break;
    if (lead.GetAllDrawingObjects && lead.GetAllDrawingObjects().length > 0) break;
    content.RemoveElement(0);
  }
}
`);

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
  if (!sdts || sdts.length === 0) throw new Error(${JSON.stringify("MISSING_SLOT:" + tag)});
  var bSdt = sdts[0];
  var content = bSdt.GetContent();
  content.RemoveAllElements();
  var paragraphs = ${JSON.stringify(paragraphs)};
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
      var richTbl = __createRichTable(pData.rows, ${JSON.stringify(defaultFontFamily)}, pData.colPercentages);
      if (richTbl) content.Push(richTbl);
      continue;
    }
    var p = Api.CreateParagraph();
    if (pData.jc) {
      try { p.SetJc(pData.jc); } catch(_eJc) {}
    }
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
      if (rData.superscript) try { r.SetVertAlign("superscript"); } catch(_eSup) {}
      if (rData.subscript) try { r.SetVertAlign("subscript"); } catch(_eSub) {}
      var text = rData.text || "";
      var textLines = text.split("\\n");
      for (var li = 0; li < textLines.length; li++) {
        if (li > 0) r.AddLineBreak();
        r.AddText(textLines[li]);
      }
      p.AddElement(r);
    }
    content.Push(p);
  }
  __dropLeadingBlankParagraphs(content);
})();
`);
    } else {
      if (scalar.richText) assertRichTextSupported(String(rawVal ?? ""), scalar.name);
      const runs = scalar.richText
        ? parseHtmlToRuns(String(rawVal ?? ""))
        : [{ text: String(rawVal ?? "") }];
      lines.push(`
(function() {
  var sdts = doc.GetContentControlsByTag(${JSON.stringify(tag)});
  if (!sdts || sdts.length === 0) throw new Error(${JSON.stringify("MISSING_SLOT:" + tag)});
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
      if (rData.strikeout) r.SetStrikeout(true);
      if (rData.superscript) try { r.SetVertAlign("superscript"); } catch(_eSup) {}
      if (rData.subscript) try { r.SetVertAlign("subscript"); } catch(_eSub) {}
      var text = rData.text || "";
      var textLines = text.split("\\n");
      for (var li = 0; li < textLines.length; li++) {
        if (li > 0) r.AddLineBreak();
        r.AddText(textLines[li]);
      }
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
    // Exact key contract: name-aliasing (course_ prefix, case-insensitive) is
    // silent drift acceptance — validateTemplateData already 400s on missing
    // or non-array loop data, so a throw here means the two views disagree.
    const rowsData = data[loop.name];
    if (!Array.isArray(rowsData)) {
      throw new AppError(
        `Loop data for '${loop.name}' must be an array (got ${typeof rowsData})`,
        400,
      );
    }

    const formattedRows = [];
    for (const rowItem of rowsData) {
      if (!rowItem || typeof rowItem !== "object") continue;
      const cells = [];

      // Check special care week banner
      if (
        rowItem.show_care_week ||
        rowItem.row_type === "care_week" ||
        String(rowItem.course_contents).trim() === "CARE WEEK" ||
        String(rowItem.course_content).trim() === "CARE WEEK" ||
        String(rowItem.topics).trim() === "CARE WEEK"
      ) {
        cells.push({
          colIdx: 0,
          paragraphs: scaleIndentsForTableCells(
            parseHtmlToParagraphs(rowItem.duration || rowItem.week || "CARE WEEK")
          ),
        });
        cells.push({
          colIdx: 1,
          paragraphs: parseHtmlToParagraphs("CARE WEEK"),
        });
      } else {
        for (const field of loop.fields || []) {
          if (!field?.name) continue;
          // Editable columns are guaranteed present by validateTemplateData;
          // locked columns may legitimately be absent from rows and render
          // empty. Column-name aliasing (course_content↔topics, week↔duration)
          // is removed: it hid contract drift behind a lucky guess.
          const cellRaw = rowItem[field.name] ?? "";
          const colIdx = Number.isInteger(field.cellIndex) ? field.cellIndex : 0;
          const paragraphs = field.richText
            ? scaleIndentsForTableCells(parseHtmlToParagraphs(cellRaw))
            : [{ runs: [{ text: String(cellRaw ?? "") }] }];
          cells.push({ colIdx, paragraphs });
        }
      }
      formattedRows.push({ cells });
    }

    lines.push(`
(function() {
  var markers = doc.GetContentControlsByTag(${JSON.stringify(tag)});
  if (!markers || markers.length === 0) throw new Error(${JSON.stringify("MISSING_SLOT:" + tag)});
  var marker = markers[0];
  var protoCell = marker.GetParentTableCell ? marker.GetParentTableCell() : null;
  if (!protoCell) throw new Error(${JSON.stringify("MISSING_SLOT:" + tag + "(no parent cell)")});
  var protoRow = protoCell.GetParentRow ? protoCell.GetParentRow() : null;
  var tbl = protoCell.GetParentTable ? protoCell.GetParentTable() : null;
  if (!tbl || !protoRow) throw new Error(${JSON.stringify("MISSING_SLOT:" + tag + "(no parent row/table)")});
  try { if (marker.Delete) marker.Delete(); } catch (_eDel) {}

  var rowsData = ${JSON.stringify(formattedRows)};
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
        if (pData.jc) {
          try { p.SetJc(pData.jc); } catch(_eJc) {}
        }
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
          if (rData.superscript) try { r.SetVertAlign("superscript"); } catch(_eSup) {}
          if (rData.subscript) try { r.SetVertAlign("subscript"); } catch(_eSub) {}
          var text = rData.text || "";
          var textLines = text.split("\\n");
          for (var li = 0; li < textLines.length; li++) {
            if (li > 0) r.AddLineBreak();
            r.AddText(textLines[li]);
          }
          p.AddElement(r);
        }
        cellContent.Push(p);
      }
      __dropLeadingBlankParagraphs(cellContent);
    }
  }
})();
`);
  }

  lines.push(`
(function() {
  // ApiDocument has no GetText() in the builder runtime: walk body
  // paragraphs plus every table-cell paragraph; token text inside SDTs is
  // reported by the enclosing paragraph.
  var __ps = doc.GetAllParagraphs();
  var __tbls = doc.GetAllTables ? doc.GetAllTables() : [];
  for (var __ti = 0; __ti < __tbls.length; __ti++) {
    var tbl = __tbls[__ti];
    var rc = tbl.GetRowsCount ? tbl.GetRowsCount() : 0;
    for (var __ri = 0; __ri < rc; __ri++) {
      var row = tbl.GetRow(__ri);
      var cc = row && row.GetCellsCount ? row.GetCellsCount() : 0;
      for (var __ci = 0; __ci < cc; __ci++) {
        var cell = row.GetCell(__ci);
        var cellContent = cell && cell.GetContent ? cell.GetContent() : null;
        if (cellContent && cellContent.GetAllParagraphs) {
          var cellPs = cellContent.GetAllParagraphs();
          for (var __cp = 0; __cp < cellPs.length; __cp++) __ps.push(cellPs[__cp]);
        }
      }
    }
  }
  var __left = [];
  for (var __pi = 0; __pi < __ps.length; __pi++) {
    var __m = null;
    try { __m = String(__ps[__pi].GetText() || "").match(/\\{\\{s__[^{}\\n]*\\}\\}/g); } catch (_ePt) {}
    if (!__m) continue;
    for (var __j = 0; __j < __m.length; __j++) {
      if (__left.indexOf(__m[__j]) === -1) __left.push(__m[__j]);
    }
  }
  if (__left.length) throw new Error("LEFTOVER_TOKENS:" + __left.join(","));
})();
`);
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

    // A failure to read styles.xml is a real defect in the compiled artifact —
    // let it surface instead of silently rendering in Arial.
    const defaultFontFamily = (await getDocxDefaultFont(absPath)) || "Arial";

    const script = buildDeclarativeDocbuilderScript(absPath, outputPath, {
      slots,
      data,
      lockedFields: structure.lockedFields || {},
      defaultFontFamily,
    });

    if (process.env.DEBUG_SCRIPT) {
      try { require("fs").writeFileSync(process.env.DEBUG_SCRIPT, script); } catch (_e) {}
    }
    await fs.writeFile(scriptPath, script, "utf8");

    await execFileAsync(DOCBUILDER_PATH, [scriptPath], {
      env: { ...process.env, LD_LIBRARY_PATH: LIB_DIR },
      maxBuffer: 50 * 1024 * 1024,
    });

    const docxBuffer = await fs.readFile(outputPath);
    return { buffer: docxBuffer };
  } catch (err) {
    if (err instanceof AppError) throw err;
    // Document Builder prints uncaught script errors on its output stream; the
    // fill script encodes contract failures as MISSING_SLOT:/LEFTOVER_TOKENS:
    // so a stale or damaged compiled template becomes an actionable 409.
    const scriptOutput = `${err?.stdout ?? ""}${err?.stderr ?? ""}${err?.message ?? ""}`;
    const missing = scriptOutput.match(/MISSING_SLOT:([a-zA-Z0-9_]+(?:\([a-z ]*\))?)/);
    if (missing) {
      throw new AppError(
        `Compiled template is missing slot "${missing[1]}". Recompile the template.`,
        409,
      );
    }
    const leftover = scriptOutput.match(/LEFTOVER_TOKENS:([^\r\n]+)/);
    if (leftover) {
      throw new AppError(
        `Fill left unfilled token(s): ${leftover[1]}. Recompile the template.`,
        409,
      );
    }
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
