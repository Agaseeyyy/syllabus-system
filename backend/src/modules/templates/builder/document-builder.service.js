const { execFile } = require("child_process");
const { promisify } = require("util");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const { AppError } = require("../../../shared/utils/AppError");
const { getDocxDefaultFont } = require("../../../shared/utils/docx-font");

const execFileAsync = promisify(execFile);
const DOCBUILDER_PATH = "/usr/bin/onlyoffice-documentbuilder";
const LIB_DIR = "/opt/onlyoffice/documentbuilder";

/**
 * Parses inline HTML tags into formatting runs.
 * Supports <strong>, <b>, <em>, <i>, <u>, <s>, <strike>, <br>, and standard HTML entities.
 */
function parseHtmlToRuns(html) {
  if (!html || typeof html !== "string") {
    return [{ text: String(html ?? "") }];
  }

  const runs = [];
  const tagRegex = /<(\/)?([a-zA-Z0-9]+)[^>]*>|([^<]+)/g;
  let match;
  let bold = false;
  let italic = false;
  let underline = false;
  let strikeout = false;

  while ((match = tagRegex.exec(html)) !== null) {
    const [, isClose, tagName, text] = match;
    if (text) {
      const decodedText = text
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, "\"")
        .replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, " ");
      if (decodedText) {
        runs.push({ text: decodedText, bold, italic, underline, strikeout });
      }
    } else if (tagName) {
      const tag = tagName.toLowerCase();
      const closing = Boolean(isClose);
      if (tag === "b" || tag === "strong") bold = !closing;
      else if (tag === "i" || tag === "em") italic = !closing;
      else if (tag === "u") underline = !closing;
      else if (tag === "s" || tag === "strike") strikeout = !closing;
      else if (tag === "br") runs.push({ text: "\n" });
    }
  }

  return runs.length > 0 ? runs : [{ text: "" }];
}

/**
 * Parses HTML block structures (paragraphs, lists) into an array of paragraph run lists.
 */
function parseHtmlToParagraphs(html) {
  if (!html || typeof html !== "string") {
    return [[{ text: String(html ?? "") }]];
  }

  // Parse <li> items inside <ul> or <ol>
  if (/<li\b[^>]*>/i.test(html)) {
    const items = [];
    const isOrdered = /<ol\b[^>]*>/i.test(html);
    let itemIndex = 1;
    const liMatches = html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi);

    for (const match of liMatches) {
      const innerHtml = match[1];
      const runs = parseHtmlToRuns(innerHtml);
      if (runs.length > 0) {
        const firstText = runs[0].text.trim();
        // Add bullet or number prefix if not already typed by user
        if (!/^[•\-\d+\.]/.test(firstText)) {
          const prefix = isOrdered ? `${itemIndex}. ` : "• ";
          runs.unshift({ text: prefix, bold: false, italic: false, underline: false, strikeout: false });
        }
      }
      items.push(runs);
      itemIndex++;
    }
    if (items.length > 0) return items;
  }

  // Parse multiple <p> tags
  if (/<p\b[^>]*>/i.test(html)) {
    const paragraphs = [];
    const pMatches = html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi);
    for (const match of pMatches) {
      const runs = parseHtmlToRuns(match[1]);
      if (runs.length > 0) paragraphs.push(runs);
    }
    if (paragraphs.length > 0) return paragraphs;
  }

  // Handle plain text with newlines as separate paragraphs.
  // Each line is inserted as-is (no added bullet/number prefix) — Word auto-numbering from
  // template is already removed via SetNumbering(null); manual prefixes like "1. " in content
  // should pass through directly.
  if (typeof html === "string" && html.includes("\n")) {
    const lines = html.split("\n").map(s => s.trim()).filter(Boolean);
    if (lines.length > 1) {
      return lines.map(line => parseHtmlToRuns(line));
    }
  }

  // Single line / raw string
  return [parseHtmlToRuns(html)];
}

function parseHtmlTableRows(html) {
  if (!html || typeof html !== "string" || !/<table/i.test(html)) return null;
  const rows = [];
  const trMatches = html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi);
  for (const tr of trMatches) {
    const rowHtml = tr[1];
    const cells = [];
    const tdMatches = rowHtml.matchAll(/<(t[dh])[^>]*>([\s\S]*?)<\/\1>/gi);
    for (const td of tdMatches) {
      const cellInner = td[2];
      // Strip tags but preserve text
      const text = cellInner.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&nbsp;/g," ");
      cells.push(text);
    }
    if (cells.length > 0) rows.push(cells);
  }
  return rows.length > 0 ? rows : null;
}

/**
 * Extracts table index from a table block ID (e.g. "tbl_1" -> 0, "tbl_2" -> 1).
 * In semantic-extractor.js, table IDs are 1-indexed ("tbl_1", "tbl_2"...),
 * while ONLYOFFICE table elements are 0-indexed.
 */
function tableBlockIndex(tableBlockId) {
  if (typeof tableBlockId === "number") return Math.max(0, tableBlockId);
  if (typeof tableBlockId === "string") {
    const match = tableBlockId.match(/\d+$/);
    if (match) return Math.max(0, parseInt(match[0], 10) - 1);
  }
  return 0;
}

function paragraphBlockIndex(pBlockId) {
  if (typeof pBlockId === "number") return Math.max(0, pBlockId);
  if (typeof pBlockId === "string") {
    const match = pBlockId.match(/\d+$/);
    if (match) return Math.max(0, parseInt(match[0], 10) - 1);
  }
  return 0;
}

/**
 * Builds the ONLYOFFICE .docbuilder script string.
 */
function buildDocbuilderScript(templatePath, outputPath, options = {}) {
  const {
    searchReplacements = [],
    paragraphVariables = [],
    tableCellVariables = [],
    tableLoops = [],
    removeTableIndices = [],
    defaultFontFamily = "Arial",
  } = options;
  const lines = [];

  lines.push(`builder.OpenFile("${templatePath}");`);
  lines.push(`var oDocument = Api.GetDocument();`);
  lines.push(`var allDocParagraphs = [];`);
  lines.push(`for (var docPIdx = 0; docPIdx < oDocument.GetElementsCount(); docPIdx++) {`);
  lines.push(`  var pEl = oDocument.GetElement(docPIdx);`);
  lines.push(`  if (pEl.GetClassType && pEl.GetClassType() === "paragraph") {`);
  lines.push(`    var t = pEl.GetText ? pEl.GetText() : "";`);
  lines.push(`    if (t.trim().length > 0) allDocParagraphs.push(pEl);`);
  lines.push(`  }`);
  lines.push(`}`);

  // Global helper functions
  lines.push(`
function findTableByIndex(doc, targetIdx) {
  var current = 0;
  for (var i = 0; i < doc.GetElementsCount(); i++) {
    var el = doc.GetElement(i);
    if (el.GetClassType && el.GetClassType() === "table") {
      if (current === targetIdx) return el;
      current++;
    }
  }
  return null;
}

function findParagraphByIndex(doc, targetIdx) {
  if (targetIdx >= 0 && targetIdx < allDocParagraphs.length) {
    return allDocParagraphs[targetIdx];
  }
  return null;
}

function setParagraphContent(p, paragraphsData, defaultFontFamily) {
  if (!p || !paragraphsData) return;
  var originalText = p.GetText ? p.GetText() : "";
  var colonMatch = originalText.match(/^([A-Z0-9IVXLCDM\\.\\t\\s\\-]+?:\\s*)/i);
  var prefix = colonMatch ? colonMatch[1] : "";

  // Detect if original paragraph used Word auto-numbering (number + tab pattern)
  var wasAutoNumbered = /^\d+[\.\)]\t/.test(originalText) || /^•\t/.test(originalText);

  if (p.RemoveAllElements) {
    p.RemoveAllElements();
  }
  // Clear any list numbering that would leave orphan "1. 2. 3." bullets
  try { if (p.SetNumbering) p.SetNumbering(null); } catch(e) {}
  try { if (p.SetNumPr) p.SetNumPr(null); } catch(e) {}
  try { if (p.SetStyle) {
    var s = p.GetStyle ? p.GetStyle() : null;
    if (s && s.GetName && /List/i.test(s.GetName())) p.SetStyle(null);
  }} catch(e) {}

  var lastPara = p;
  for (var pIdx = 0; pIdx < paragraphsData.length; pIdx++) {
    var pData = paragraphsData[pIdx];
    var targetP = pIdx === 0 ? p : Api.CreateParagraph();
    if (pIdx > 0) {
      // Properly insert new paragraph after the previous one
      var inserted = null;
      if (lastPara.InsertParagraph) {
        try { inserted = lastPara.InsertParagraph(targetP, "after", true); } catch(e) {}
      }
      if (inserted) targetP = inserted;
      // Clear numbering on newly inserted paragraph
      try { if (targetP.SetNumbering) targetP.SetNumbering(null); } catch(e) {}
      try { if (targetP.SetNumPr) targetP.SetNumPr(null); } catch(e) {}
      lastPara = targetP;
    } else {
      lastPara = p;
    }

    if (pIdx === 0 && prefix) {
      var prefixRun = Api.CreateRun();
      if (defaultFontFamily) prefixRun.SetFontFamily(defaultFontFamily);
      prefixRun.AddText(prefix);
      if (targetP && targetP.AddElement) targetP.AddElement(prefixRun);
    }

    for (var rIdx = 0; rIdx < pData.length; rIdx++) {
      var rData = pData[rIdx];
      var run = Api.CreateRun();
      if (defaultFontFamily) run.SetFontFamily(defaultFontFamily);
      if (rData.bold) run.SetBold(true);
      if (rData.italic) run.SetItalic(true);
      if (rData.underline) run.SetUnderline(true);
      if (rData.strikeout) run.SetStrikeout(true);
      // Strip leading auto-number prefix from text to avoid "1.\t1. content" double-numbering
      // This handles the case where original paragraph had Word list format and content has "1. " prefix
      var runText = rData.text || "";
      if (wasAutoNumbered && rIdx === 0 && /^\d+[\.\)]\s+/.test(runText)) {
        runText = runText.replace(/^\d+[\.\)]\s+/, "");
      }
      run.AddText(runText);
      if (targetP && targetP.AddElement) targetP.AddElement(run);
    }
    // Ensure justified paragraphs don't have excessive spacing when they contain lists
    try { if (targetP.GetJc && targetP.GetJc() === "both" && pData.length === 1 && pData[0].text && /^\d+\.|^•/.test(pData[0].text.trim())) targetP.SetJc("left"); } catch(e) {}
  }
}

function setCellContent(cell, paragraphsData, defaultFontFamily) {
  if (!cell || !paragraphsData) return;
  var content = cell.GetContent ? cell.GetContent() : null;
  if (content && content.GetElementsCount) {
    for (var i = 0; i < content.GetElementsCount(); i++) {
      var p = content.GetElement(i);
      if (p && p.RemoveAllElements) p.RemoveAllElements();
      try { if (p && p.SetNumbering) p.SetNumbering(null); } catch(e) {}
      try { if (p && p.SetNumPr) p.SetNumPr(null); } catch(e) {}
      try { if (p && p.GetParaPr) { var pr = p.GetParaPr(); if (pr && pr.SetNumPr) pr.SetNumPr(null); } } catch(e) {}
      try { if (p && p.SetContextualSpacing) p.SetContextualSpacing(false); } catch(e) {}
    }
  }

  var firstP = content && content.GetElement ? content.GetElement(0) : (cell.GetParagraph ? cell.GetParagraph(0) : null);
  if (!firstP && cell.AddElement) {
    firstP = Api.CreateParagraph();
    cell.AddElement(firstP);
  }

  for (var pIdx = 0; pIdx < paragraphsData.length; pIdx++) {
    var pData = paragraphsData[pIdx];
    var targetP = (content && pIdx < content.GetElementsCount()) ? content.GetElement(pIdx) : null;
    if (!targetP) {
      targetP = Api.CreateParagraph();
      if (cell.AddElement) cell.AddElement(targetP);
    }
    try { if (targetP && targetP.SetNumbering) targetP.SetNumbering(null); } catch(e) {}
    try { if (targetP && targetP.SetNumPr) targetP.SetNumPr(null); } catch(e) {}
    try { if (targetP && targetP.GetParaPr) { var pp = targetP.GetParaPr(); if (pp && pp.SetNumPr) pp.SetNumPr(null); } } catch(e) {}
    // Also clear any list style that would add auto-numbering
    try { if (targetP && targetP.SetStyle) { var s = targetP.GetStyle ? targetP.GetStyle() : null; if (s && s.GetName && /List/i.test(s.GetName())) targetP.SetStyle(null); } } catch(e) {}

    for (var rIdx = 0; rIdx < pData.length; rIdx++) {
      var rData = pData[rIdx];
      var run = Api.CreateRun();
      if (defaultFontFamily) run.SetFontFamily(defaultFontFamily);
      if (rData.bold) run.SetBold(true);
      if (rData.italic) run.SetItalic(true);
      if (rData.underline) run.SetUnderline(true);
      if (rData.strikeout) run.SetStrikeout(true);
      run.AddText(rData.text || "");
      if (targetP && targetP.AddElement) targetP.AddElement(run);
    }
  }
}
`);

  // 1. Text Search & Replace for Variables and Placeholders
  for (const { search, replace } of searchReplacements) {
    if (!search || replace === undefined || replace === null) continue;
    const cleanSearch = JSON.stringify(String(search));
    const cleanReplace = JSON.stringify(String(replace));
    lines.push(`oDocument.SearchAndReplace({ searchString: ${cleanSearch}, replaceString: ${cleanReplace}, matchCase: false });`);
  }

  // 1.2 Direct Paragraph Variable Updates
  for (const pVar of paragraphVariables) {
    const { paragraphIndex, endParagraphIndex, paragraphs } = pVar;
    lines.push(`
(function() {
  var p = findParagraphByIndex(oDocument, ${paragraphIndex});
  if (!p) return;
  setParagraphContent(p, ${JSON.stringify(paragraphs)}, ${JSON.stringify(defaultFontFamily)});
  ${Number.isInteger(endParagraphIndex) && endParagraphIndex > paragraphIndex ? `
  for (var pIdx = ${paragraphIndex + 1}; pIdx <= ${endParagraphIndex}; pIdx++) {
    var nextP = findParagraphByIndex(oDocument, pIdx);
    if (nextP) {
      if (typeof nextP.Delete === "function") {
        nextP.Delete();
      } else if (nextP.RemoveAllElements) {
        nextP.RemoveAllElements();
      }
    }
  }
  ` : ""}
})();
`);
  }

  // 1.5 Direct Table Cell Variable Updates (Course Information, Signatures, etc.)
  for (const cellVar of tableCellVariables) {
    const { tableIndex, rowIndex, cellIndex, cellEndIndex, paragraphs } = cellVar;
    lines.push(`
(function() {
  var tbl = findTableByIndex(oDocument, ${tableIndex});
  if (!tbl) return;
  var row = tbl.GetRow(${rowIndex});
  if (!row) return;
  var cell = row.GetCell(${cellIndex});
  if (cell) {
    setCellContent(cell, ${JSON.stringify(paragraphs)}, ${JSON.stringify(defaultFontFamily)});
  }
  ${Number.isInteger(cellEndIndex) && cellEndIndex > cellIndex ? `
  for (var c = ${cellIndex + 1}; c <= ${cellEndIndex}; c++) {
    var extraCell = row.GetCell(c);
    if (extraCell) setCellContent(extraCell, [[{ text: "" }]], ${JSON.stringify(defaultFontFamily)});
  }
  ` : ""}
})();
`);
  }

  // 2. Table Loops Population
  for (const loop of tableLoops) {
    const { tableIndex, startRowIndex = 0, rows = [], protectedColIndices = [] } = loop;
    const protectedColsJson = JSON.stringify(protectedColIndices);
    lines.push(`
(function() {
  var tbl = findTableByIndex(oDocument, ${tableIndex});
  if (!tbl) return;

  var currentRows = tbl.GetRowsCount();
  var rowPayloads = ${JSON.stringify(rows)};
  // Protected columns that should NOT be overwritten (e.g. label/header columns in CAM)
  var protectedCols = ${protectedColsJson};

  if (rowPayloads.length === 0) {
    for (var r = currentRows - 1; r >= ${startRowIndex}; r--) {
      var row = tbl.GetRow(r);
      if (row && row.Remove) row.Remove();
    }
    return;
  }

  // Remove excess rows beyond prototype row
  for (var r = currentRows - 1; r > ${startRowIndex}; r--) {
    var row = tbl.GetRow(r);
    if (row && row.Remove) row.Remove();
  }

  var protoRow = tbl.GetRow(${startRowIndex});

  for (var rIdx = 0; rIdx < rowPayloads.length; rIdx++) {
    var rowInfo = rowPayloads[rIdx];
    var targetRow = rIdx === 0 && protoRow ? protoRow : tbl.AddRow(protoRow ? protoRow.GetCell(0) : undefined, false);
    if (!targetRow) continue;

    if (rowInfo && rowInfo.cells) {
      for (var c = 0; c < rowInfo.cells.length; c++) {
        var cellData = rowInfo.cells[c];
        // Skip protected columns (e.g. Col 0 = "Program Outcomes", Col 2 = "Program Indicators" in CAM)
        var isProtected = false;
        for (var pc = 0; pc < protectedCols.length; pc++) {
          if (protectedCols[pc] === cellData.colIdx) { isProtected = true; break; }
        }
        if (isProtected) continue;
        var cell = targetRow.GetCell(cellData.colIdx);
        if (cell && cellData.paragraphs) {
          setCellContent(cell, cellData.paragraphs, ${JSON.stringify(defaultFontFamily)});
        }
      }
    }
  }
})();
`);
  }

  // 0. Remove rubric/static tables that were marked for elimination (e.g., assessment rubrics)
  // These are tables that were detected as loops but should be eliminated because they are variable per course (richText HTML tables will replace them)
  lines.push(`
var _removeIndices = ${JSON.stringify(removeTableIndices)};
if (_removeIndices.length > 0) {
  // Sort descending to avoid index shifts when deleting
  var sortedRemove = _removeIndices.slice().sort(function(a,b){return b-a;});
  for (var t = 0; t < sortedRemove.length; t++) {
    var tblIdx = sortedRemove[t];
    var tblToRemove = findTableByIndex(oDocument, tblIdx);
    if (tblToRemove) {
      try {
        if (tblToRemove.Delete) tblToRemove.Delete();
        else if (tblToRemove.Remove) tblToRemove.Remove();
        else if (oDocument.RemoveElement) {
          // Fallback: find element position and remove
          for (var i = 0; i < oDocument.GetElementsCount(); i++) {
            if (oDocument.GetElement(i) === tblToRemove) { oDocument.RemoveElement(i); break; }
          }
        }
      } catch(e) {}
    }
  }
}
`);

  lines.push(`builder.SaveFile("docx", "${outputPath}");`);
  lines.push(`builder.CloseFile();`);

  return lines.join("\n");
}

/**
 * Builds a populated DOCX document from a clean template and structured JSON payload.
 *
 * @param {string} templatePath - Absolute path to the original .docx template
 * @param {Object} data - Structured syllabus contents (variables, loops, locked fields)
 * @param {Object} structure - Template structure schema (variables, loops, lockedFields)
 * @returns {Promise<{ buffer: Buffer }>}
 */
async function buildDocumentWithDocbuilder(templatePath, arg2, arg3 = {}) {
  if (!templatePath) {
    throw new AppError("Template path is required for document generation", 400);
  }

  let structure = {};
  let data = {};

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
    const searchReplacements = [];
    const paragraphVariables = [];
    const tableCellVariables = [];
    const tableLoops = [];

    // Collect search replacements from variables
    for (const v of structure.variables || []) {
      const userValue = data[v.name] ?? v.defaultValue;
      if (userValue !== undefined && userValue !== null) {
        // Match explicit tags or defaults
        if (v.defaultValue) {
          searchReplacements.push({ search: v.defaultValue, replace: userValue });
        }
        searchReplacements.push({ search: `{{${v.name}}}`, replace: userValue });
        searchReplacements.push({ search: `{${v.name}}`, replace: userValue });
      }
    }

    // Collect search replacements from locked fields
    for (const lf of structure.lockedFields || []) {
      const userValue = data[lf.name] ?? lf.value;
      if (userValue !== undefined && userValue !== null) {
        searchReplacements.push({ search: `{{${lf.name}}}`, replace: userValue });
        searchReplacements.push({ search: `{${lf.name}}`, replace: userValue });
      }
    }

    // Direct key-value replacements in data payload
    for (const [key, val] of Object.entries(data || {})) {
      if (typeof val === "string" || typeof val === "number") {
        searchReplacements.push({ search: `{{${key}}}`, replace: val });
        searchReplacements.push({ search: `{${key}}`, replace: val });
      }
    }

    // Collect paragraph variables
    for (const v of structure.variables || []) {
      const userValue = data[v.name] ?? v.defaultValue;
      if (userValue !== undefined && userValue !== null && String(userValue).trim() !== "") {
        const sourceBlockId = v.source?.blockId;
        const sourceEndBlockId = v.source?.endBlockId;
        if (sourceBlockId && String(sourceBlockId).startsWith("p_")) {
          paragraphVariables.push({
            paragraphIndex: paragraphBlockIndex(sourceBlockId),
            endParagraphIndex: sourceEndBlockId?.startsWith("p_") ? paragraphBlockIndex(sourceEndBlockId) : undefined,
            paragraphs: parseHtmlToParagraphs(userValue),
          });
        }
      }
    }

    for (const lf of structure.lockedFields || []) {
      const userValue = data[lf.name] ?? lf.value;
      if (userValue !== undefined && userValue !== null && String(userValue).trim() !== "") {
        const sourceBlockId = lf.source?.blockId;
        const sourceEndBlockId = lf.source?.endBlockId;
        if (sourceBlockId && String(sourceBlockId).startsWith("p_")) {
          paragraphVariables.push({
            paragraphIndex: paragraphBlockIndex(sourceBlockId),
            endParagraphIndex: sourceEndBlockId?.startsWith("p_") ? paragraphBlockIndex(sourceEndBlockId) : undefined,
            paragraphs: parseHtmlToParagraphs(userValue),
          });
        }
      }
    }

    // Collect table cell variables (Course Information, Signatures, etc.)
    for (const v of structure.variables || []) {
      const userValue = data[v.name] ?? v.defaultValue;
      if (userValue !== undefined && userValue !== null && String(userValue).trim() !== "") {
        const sourceBlockId = v.source?.blockId || v.source?.tableBlockId;
        if (
          sourceBlockId &&
          String(sourceBlockId).startsWith("tbl_") &&
          Number.isInteger(v.source?.rowIndex) &&
          Number.isInteger(v.source?.cellIndex)
        ) {
          tableCellVariables.push({
            tableIndex: tableBlockIndex(sourceBlockId),
            rowIndex: v.source.rowIndex,
            cellIndex: v.source.cellIndex,
            cellEndIndex: v.source.cellEndIndex,
            paragraphs: parseHtmlToParagraphs(userValue),
          });
        }
      }
    }

    for (const lf of structure.lockedFields || []) {
      const userValue = data[lf.name] ?? lf.value;
      if (userValue !== undefined && userValue !== null && String(userValue).trim() !== "") {
        const sourceBlockId = lf.source?.blockId || lf.source?.tableBlockId;
        if (
          sourceBlockId &&
          String(sourceBlockId).startsWith("tbl_") &&
          Number.isInteger(lf.source?.rowIndex) &&
          Number.isInteger(lf.source?.cellIndex)
        ) {
          tableCellVariables.push({
            tableIndex: tableBlockIndex(sourceBlockId),
            rowIndex: lf.source.rowIndex,
            cellIndex: lf.source.cellIndex,
            cellEndIndex: lf.source.cellEndIndex,
            paragraphs: parseHtmlToParagraphs(userValue),
          });
        }
      }
    }

    // Process table loops
    for (const loop of structure.loops || []) {
      if (!loop?.name) continue;
      const rowsData = data[loop.name];
      if (!Array.isArray(rowsData)) continue;

      // Check if rowsData has any non-empty content
      const hasContent = rowsData.some((rowItem) => {
        if (!rowItem || typeof rowItem !== "object") return false;
        return Object.values(rowItem).some(
          (val) => val !== undefined && val !== null && String(val).trim() !== "",
        );
      });
      if (!hasContent) continue;

      const tableIndex = tableBlockIndex(loop?.source?.tableBlockId ?? loop?.source?.tableIndex ?? 0);
      const startRowIndex = Math.max(
        0,
        Number.isInteger(loop?.source?.templateRowIndex)
          ? loop.source.templateRowIndex
          : 0,
      );

      const fields = loop.fields || [];
      const formattedRows = [];

      for (const rowItem of rowsData) {
        if (!rowItem || typeof rowItem !== "object") continue;
        const cells = [];

        // Check if row is a merged CARE WEEK or special banner row
        if (rowItem.show_care_week || rowItem.row_type === "care_week" || String(rowItem.course_contents).trim() === "CARE WEEK") {
          cells.push({
            colIdx: 0,
            paragraphs: parseHtmlToParagraphs(rowItem.duration || rowItem.week || "CARE WEEK"),
          });
          cells.push({
            colIdx: 1,
            paragraphs: parseHtmlToParagraphs("CARE WEEK"),
          });
        } else {
          for (let fIdx = 0; fIdx < fields.length; fIdx++) {
            const field = fields[fIdx];
            if (!field?.name) continue;
            if (field.name === "show_care_week" || field.name === "row_type") continue;

            const colIdx = Number.isInteger(field.cellIndex) ? field.cellIndex : fIdx;
            const rawCellValue = rowItem[field.name] ?? "";
            cells.push({
              colIdx,
              paragraphs: parseHtmlToParagraphs(rawCellValue),
            });
          }
        }

        formattedRows.push({ cells });
      }

      tableLoops.push({
        tableIndex,
        startRowIndex,
        rows: formattedRows,
        removable: Boolean(loop.removable),
        protectedColIndices: Array.isArray(loop.protectedColIndices) ? loop.protectedColIndices : [],
      });
    }

    let defaultFontFamily = "Arial";
    try {
      defaultFontFamily = (await getDocxDefaultFont(templatePath)) || "Arial";
    } catch (e) {
      defaultFontFamily = "Arial";
    }

    const removeTableIndices = [];
    for (const blockId of structure.removeBlocks || []) {
      if (String(blockId).startsWith("tbl_")) {
        removeTableIndices.push(tableBlockIndex(blockId));
      }
    }

    const script = buildDocbuilderScript(path.resolve(templatePath), outputPath, {
      searchReplacements,
      paragraphVariables,
      tableCellVariables,
      tableLoops,
      removeTableIndices,
      defaultFontFamily,
    });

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
  parseHtmlToParagraphs,
  parseHtmlToRuns,
  parseHtmlTableRows,
  tableBlockIndex,
};
