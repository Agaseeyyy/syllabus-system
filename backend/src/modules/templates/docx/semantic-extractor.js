const { execFile } = require("child_process");
const { promisify } = require("util");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const { AppError } = require("../../../shared/utils/AppError");

const execFileAsync = promisify(execFile);
const DOCBUILDER_PATH = process.env.DOCBUILDER_PATH || "/usr/bin/onlyoffice-documentbuilder";
const LIB_DIR = process.env.DOCBUILDER_LIB_DIR || "/opt/onlyoffice/documentbuilder";
const { extractDocxGeometry, alignTableGeometry, alignParagraphNumbering } = require("./docx-geometry");
const { groupTabularParagraphs } = require("./tabular");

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
try {
var oDocument = Api.GetDocument();
var count = oDocument.GetElementsCount();

var sections = [];
var paragraphCount = 0;
var tableCount = 0;
// Whitespace-only body paragraphs are skipped above, but the analysis needs to
// know they exist: a removed author tail leaves its spacing lines behind, and
// only this walk sees them.
var blankBodyIndices = [];

// Caps bound the runs payload. Set above the observed max (256 chars,
// 15 runs/paragraph on real templates): truncating a run would cut a
// locked value mid-sentence, so the cap is a safety net, not a budget.
var RUN_MAX = 24;
var RUN_TEXT_MAX = 400;
// Hard stop for the tab-boundary walk below. Only guards against pathological
// documents; real rows sit far under it.
var RUN_WALK_MAX = 400;
var TAB_CHAR = String.fromCharCode(9);

// underline/strikeout come back as objects or strings; truthy and not "none" is on.
function fmtFlag(v) {
  return !!v && v !== "none";
}

// Read run formatting, guarding each call: a missing method means "not set".
function readRunFmt(run) {
  var fmt = { bold: false, italic: false, underline: false, strikeout: false, vertAlign: "baseline" };
  try { if (run.GetBold) fmt.bold = !!run.GetBold(); } catch (e) {}
  try { if (run.GetItalic) fmt.italic = !!run.GetItalic(); } catch (e) {}
  try { if (run.GetUnderline) fmt.underline = fmtFlag(run.GetUnderline()); } catch (e) {}
  try { if (run.GetStrikeout) fmt.strikeout = fmtFlag(run.GetStrikeout()); } catch (e) {}
  try { if (run.GetVertAlign) { var va = run.GetVertAlign(); if (va) fmt.vertAlign = String(va); } } catch (e) {}
  return fmt;
}

function collectRuns(para) {
  var runs = [];
  try {
    var rCount = para.GetElementsCount ? para.GetElementsCount() : 0;
    for (var ri = 0; ri < rCount && runs.length < RUN_MAX; ri++) {
      var rEl = para.GetElement(ri);
      if (!rEl) continue;
      runs = runs.concat(readRunsFromElement(rEl, para));
    }
  } catch (e) {}
  return runs;
}

function readRuns(para) {
  var runs = collectRuns(para);
  // Word stores list numbering on the paragraph, not in a run, so GetText()
  // yields "1.\tBody" while the runs hold only "Body". Prepend the marker to
  // the first run once, here, so it is not repeated per recursion level.
  if (runs.length > 0) {
    var num = paragraphNumberPrefix(para, runs[0].text);
    if (num) runs[0] = { text: num + runs[0].text, bold: runs[0].bold, italic: runs[0].italic, underline: runs[0].underline, strikeout: runs[0].strikeout, vertAlign: runs[0].vertAlign };
  }
  return runs;
}

// Same walk as collectRuns but uncapped, keeping each run's text beside its
// formatting. Tab boundaries must be found over the whole paragraph: RUN_MAX
// stops at 24 runs, and Rev 2's course-description row spans 34.
function walkRunsWithFmt(para) {
  var out = [];
  try {
    var rCount = para.GetElementsCount ? para.GetElementsCount() : 0;
    for (var ri = 0; ri < rCount && out.length < RUN_WALK_MAX; ri++) {
      var rEl = para.GetElement(ri);
      if (!rEl) continue;
      var ct = rEl.GetClassType ? rEl.GetClassType() : "";
      if (ct === "run" || ct === "text") {
        if (rEl.GetText) {
          var t = String(rEl.GetText({ TabSymbol: TAB_CHAR }) || "");
          if (t !== "") out.push({ text: t, fmt: readRunFmt(rEl) });
        }
      } else if (ct === "hyperlink" && rEl.GetElementsCount) {
        for (var hi = 0; hi < rEl.GetElementsCount() && out.length < RUN_WALK_MAX; hi++) {
          var hEl = rEl.GetElement(hi);
          if (hEl && hEl.GetClassType && hEl.GetClassType() === "hyperlink") {
            out = out.concat(walkRunsWithFmtEl(hEl));
          } else if (hEl && hEl.GetText) {
            var ht = String(hEl.GetText({ TabSymbol: TAB_CHAR }) || "");
            if (ht !== "") out.push({ text: ht, fmt: readRunFmt(hEl) });
          }
        }
      }
    }
  } catch (e) {}
  return out;
}

function walkRunsWithFmtEl(container) {
  var out = [];
  if (!container.GetElementsCount) return out;
  for (var i = 0; i < container.GetElementsCount() && out.length < RUN_WALK_MAX; i++) {
    var el = container.GetElement(i);
    if (!el || !el.GetText) continue;
    var t = String(el.GetText({ TabSymbol: TAB_CHAR }) || "");
    if (t !== "") out.push({ text: t, fmt: readRunFmt(el) });
  }
  return out;
}

function capRunForCell(run) {
  var text = run.text.length > RUN_TEXT_MAX ? run.text.slice(0, RUN_TEXT_MAX) : run.text;
  return { text: text, bold: run.fmt.bold, italic: run.fmt.italic, underline: run.fmt.underline, strikeout: run.fmt.strikeout, vertAlign: run.fmt.vertAlign };
}

/**
 * Splits a paragraph's run text on tab characters into grid cells. The
 * generated list number is never part of run text, so the marker cannot leak
 * into column zero the way it does in GetText(). Blank segments are dropped:
 * they are tab jumps that reserve space, not columns.
 */
function readTabCells(para) {
  var walked = walkRunsWithFmt(para);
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
      for (var r = 0; r < walked.length && cellRuns.length < RUN_MAX; r++) {
        var runStart = offsets[r];
        var runEnd = runStart + walked[r].text.length;
        if (runEnd > segStart && runStart < segEnd) cellRuns.push(capRunForCell(walked[r]));
      }
      cells.push(segment.trim());
      formats.push({ align: readAlign(para), runs: cellRuns });
    }
    start = k + 1;
  }
  return { cells: cells, formats: formats };
}

// Structural facts the 9.4 API answers directly, so nothing has to be inferred
// from text or unzipped OOXML. GetTabs() is 9.4.0+ and resolves the style
// chain, as does GetNumPr().
function readParagraphShape(para) {
  var out = { numbered: false, tabStopCount: 0, indLeft: 0 };
  var pp = null;
  try { pp = para.GetParaPr ? para.GetParaPr() : null; } catch (e) {}
  if (!pp) return out;
  try { out.numbered = pp.GetNumPr ? !!pp.GetNumPr() : false; } catch (e) {}
  try { var stops = pp.GetTabs ? pp.GetTabs() : null; out.tabStopCount = stops && stops.length ? stops.length : 0; } catch (e) {}
  try { var ind = pp.GetIndLeft ? pp.GetIndLeft() : 0; out.indLeft = typeof ind === "number" ? ind : 0; } catch (e) {}
  return out;
}

// A paragraph's direct children are usually runs, but a hyperlink wraps its
// runs in a container element. Reading only direct run children drops the
// link's text (a reference's URL), so recurse one level.
// Word stores list numbering on the paragraph, not in any run, so GetText()
// yields "1.\tBody" while the runs hold only "Body". Prefixing the number to
// the first run keeps the seeded rich text aligned with the source text.
function readRunsFromElement(el, para) {
  var out = [];
  var rType = el.GetClassType ? el.GetClassType() : "";
  if (rType !== "run" && rType !== "text") {
    if (rType === "hyperlink" && el.GetElementsCount) {
      for (var hi = 0; hi < el.GetElementsCount() && out.length < RUN_MAX; hi++) {
        var hEl = el.GetElement(hi);
        if (!hEl) continue;
        out = out.concat(readRunsFromElement(hEl, para));
      }
    }
    return out;
  }
  var rText = "";
  try { rText = el.GetText ? String(el.GetText() || "") : ""; } catch (e) {}
  if (rText.length > RUN_TEXT_MAX) rText = rText.slice(0, RUN_TEXT_MAX);
  if (rText === "") return out;
  var fmt = readRunFmt(el);
  out.push({ text: rText, bold: fmt.bold, italic: fmt.italic, underline: fmt.underline, strikeout: fmt.strikeout, vertAlign: fmt.vertAlign });
  return out;
}

// Recovers "1. " / "a. " / "• " when Word generated it from a numbering
// definition instead of literal run text. Returns "" when the paragraph's own
// text starts with the first run (no auto-numbering to restore).
function paragraphNumberPrefix(para, firstText) {
  try {
    var full = para && para.GetText ? String(para.GetText() || "") : "";
    if (!full || !firstText) return "";
    var lead = full.slice(0, full.indexOf(firstText));
    if (!lead) return "";
    var match = lead.match(/^(\\s*)([0-9]{1,3}[.)]|[\\w]{1,3}[.)]|[•\\uF0B7\\-–—])\\s*/);
    if (!match) return "";
    return match[2] + "\\t";
  } catch (e) {
    return "";
  }
}

function readAlign(para) {
  try { return para && para.GetJc ? String(para.GetJc() || "") : ""; } catch (e) { return ""; }
}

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
      var hasListFormat = /^[0-9]+[.)]\\t/.test(trimmed) || /^•\\t/.test(trimmed);
      var tab = readTabCells(el);
      var shapeFacts = readParagraphShape(el);
      sections.push({
        id: pId,
        blockId: pId,
        type: "paragraph",
        text: trimmed.slice(0, 60),
        fullText: trimmed,
        hasListFormat: hasListFormat,
        align: readAlign(el),
        runs: readRuns(el),
        tabCells: tab.cells,
        tabCellFormats: tab.formats,
        tabCellCount: tab.cells.length,
        numbered: shapeFacts.numbered,
        tabStopCount: shapeFacts.tabStopCount,
        indLeft: shapeFacts.indLeft,
        // Body child index, not p_N: the builder's paragraph snapshot only
        // contains body children, so this is the stable address for a fill.
        bodyIndex: i,
        position: i
      });
    } else {
      blankBodyIndices.push(i);
    }
  } else if (classType === "table") {
    tableCount++;
    var tblId = "tbl_" + tableCount;
    var rCount = el.GetRowsCount ? el.GetRowsCount() : 0;
    var fullRows = [];
    // Parallel to fullRows: per-cell { align, runs } from the cell's first paragraph.
    var fullRowFormats = [];
    var maxCols = 0;
    for (var r = 0; r < rCount; r++) {
      var row = el.GetRow(r);
      var cCount = row.GetCellsCount ? row.GetCellsCount() : 0;
      if (cCount > maxCols) maxCols = cCount;
      var rowTexts = [];
      var rowFormats = [];
      for (var c = 0; c < cCount; c++) {
        var cell = row.GetCell(c);
        var content = cell.GetContent ? cell.GetContent() : null;
        var cellText = "";
        var cellFmt = null;
        if (content && content.GetElementsCount) {
          var epCount = content.GetElementsCount();
          var firstPara = null;
          var extraParas = [];
          for (var ep = 0; ep < epCount; ep++) {
            var pElem = content.GetElement(ep);
            if (pElem && pElem.GetText) {
              var pt = pElem.GetText();
              cellText += (cellText && pt ? "\\n" : "") + (pt || "");
            }
            if (pElem && pElem.GetClassType && pElem.GetClassType() === "paragraph") {
              if (!firstPara) firstPara = pElem;
              else extraParas.push(pElem);
            }
          }
          if (firstPara) {
            cellFmt = { align: readAlign(firstPara), runs: readRuns(firstPara) };
            // A cell can hold several paragraphs (signature blocks carry the
            // name on the first line and the title on the next). Inheriting
            // only the first would drop those trailing lines from the seeded
            // rich text, so keep the rest with their own alignment and runs.
            for (var pi = 0; pi < extraParas.length; pi++) {
              var pRuns = readRuns(extraParas[pi]);
              if (pRuns.length > 0) {
                cellFmt.extraParagraphs = (cellFmt.extraParagraphs || []).concat({
                  align: readAlign(extraParas[pi]),
                  runs: pRuns,
                });
              }
            }
          }
        }
        rowTexts.push(cellText.trim());
        rowFormats.push(cellFmt);
      }
      fullRows.push(rowTexts);
      fullRowFormats.push(rowFormats);
    }
    var headerRow = fullRows.length > 0 ? fullRows[0] : [];
    var headerRowIndex = 0;
    if (fullRows.length > 1 && headerRow.length === 1 && maxCols > 1 && fullRows[1].length > 1) {
      headerRow = fullRows[1];
      headerRowIndex = 1;
    }
    sections.push({
      id: tblId,
      blockId: tblId,
      type: "table",
      rows: rCount,
      cols: maxCols,
      headerRowIndex: headerRowIndex,
      headerTexts: headerRow.map(function(t) { return t.slice(0, 60); }),
      cellPreview: fullRows.slice(0, 5).map(function(row) { return row.map(function(t) { return t.slice(0, 60); }); }),
      fullRows: fullRows,
      cellFormats: fullRowFormats,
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
                  align: readAlign(sEl),
                  runs: readRuns(sEl),
                  // A textbox paragraph is not a body child, so no body index and
                  // no fill address exist for it: never a tab-built grid row.
                  inShape: true,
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

console.log("EXTRACT_RESULT_START" + JSON.stringify({ sections: sections, blankBodyIndices: blankBodyIndices, bodyElementCount: count }) + "EXTRACT_RESULT_END");
} catch (e) {
  // OpenFile failure leaves Api undefined; emit structured empty result instead of crashing.
  var openError = "";
  try { openError = String((e && e.message) || e); } catch (e2) { openError = "unknown error"; }
  console.log("EXTRACT_RESULT_START" + JSON.stringify({ sections: [], openError: openError }) + "EXTRACT_RESULT_END");
}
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

    const parsed = JSON.parse(match[1]);
    const withGeometry = await attachGeometry(parsed, absolutePath);
    // After geometry: the alignment pass pairs paragraphs with the OOXML it
    // read, so a synthetic grid inserted before it would mis-pair real tables.
    withGeometry.sections = groupTabularParagraphs(withGeometry.sections ?? []);
    return withGeometry;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(`DocBuilder extractor error: ${err.message}`, 500);
  } finally {
    await fs.unlink(tempScriptPath).catch(() => {});
  }
}

/**
 * Attaches deterministic OOXML geometry (merge maps, label regions,
 * auto-numbering flags) to the docbuilder-extracted sections.
 * Geometry is aligned by content because docbuilder hides some layout tables.
 */
async function attachGeometry(result, absolutePath) {
  try {
    const geometry = await extractDocxGeometry(absolutePath);
    if (!geometry || !geometry.ok) return result;

    const dbTables = [];
    const dbParagraphs = [];
    for (const section of result.sections ?? []) {
      if (section?.type === "table") dbTables.push(section);
      else if (section?.type === "paragraph") dbParagraphs.push(section);
    }

    const tableAlignment = alignTableGeometry(dbTables, geometry.tables);
    for (let i = 0; i < dbTables.length; i += 1) {
      const alignment = tableAlignment[i];
      if (!alignment) {
        dbTables[i].geometry = null;
        dbTables[i].geometryMissing = true;
        continue;
      }
      dbTables[i].geometry = {
        grid: alignment.grid,
        labelRegions: alignment.labelRegions,
        texts: alignment.texts,
        colDrift: Boolean(alignment.colDrift),
      };
    }

    const paragraphMeta = alignParagraphNumbering(dbParagraphs, geometry.paragraphs);
    for (let i = 0; i < dbParagraphs.length; i += 1) {
      dbParagraphs[i].autoNumbered = Boolean(paragraphMeta[i]?.numPr);
      dbParagraphs[i].numPr = paragraphMeta[i]?.numPr ?? null;
      // Geometry confirms alignment when it matches; never clobber GetJc() with null.
      const geometryAlign = paragraphMeta[i]?.align ?? null;
      if (geometryAlign) dbParagraphs[i].align = geometryAlign;
    }

    result.geometryVersion = 1;
  } catch {
    // Geometry is best-effort enrichment; never fail extraction over it.
  }
  return result;
}

module.exports = {
  extractSemanticStructure,
};
