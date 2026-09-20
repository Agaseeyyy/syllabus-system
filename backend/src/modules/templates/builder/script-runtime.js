"use strict";

// Script-side runtime for the generated .docbuilder script. buildDocbuilderScript
// embeds this string verbatim in every script it assembles. It carries the
// document snapshot (tables and their preceding paragraphs), the index lookup
// helpers, and the content writers (buildRichTable, buildFreshParagraph,
// setParagraphContent, setCellContent) that run inside the ONLYOFFICE script
// API. Pure string constant: no node dependencies.

const SCRIPT_RUNTIME = `
// Table snapshot: capture table OBJECTS and their preceding paragraph once, before any insertion shifts
// element positions. Index-based lookups after paragraph-variable table
// inserts resolve to the WRONG tables (signatures landed in rubrics).
var __docTables = [];
var __docTablePrecedingP = [];
var __docTableFollowingP = [];
for (var __ti = 0; __ti < oDocument.GetElementsCount(); __ti++) {
  var __tel = oDocument.GetElement(__ti);
  if (__tel.GetClassType && __tel.GetClassType() === "table") {
    __docTables.push(__tel);
    var prevP = null;
    for (var __pj = __ti - 1; __pj >= 0; __pj--) {
      var pCandidate = oDocument.GetElement(__pj);
      if (pCandidate && pCandidate.GetClassType && pCandidate.GetClassType() === "paragraph") {
        prevP = pCandidate;
        break;
      }
    }
    __docTablePrecedingP.push(prevP);
    var nextP = null;
    for (var __nj = __ti + 1; __nj < oDocument.GetElementsCount(); __nj++) {
      var nCandidate = oDocument.GetElement(__nj);
      if (nCandidate && nCandidate.GetClassType && nCandidate.GetClassType() === "paragraph") {
        nextP = nCandidate;
        break;
      }
    }
    __docTableFollowingP.push(nextP);
  }
}
function findTableByIndex(doc, targetIdx) {
  return targetIdx >= 0 && targetIdx < __docTables.length ? __docTables[targetIdx] : null;
}

// Document Builder 9.4 throws "Row index N is out of bounds" where 8.2 returned
// nothing, so every row and cell lookup goes through these. Callers test the
// result to grow a table, and that branch is unreachable if the getter throws.
function rowAt(tbl, idx) {
  if (!tbl || !tbl.GetRowsCount) return null;
  var count = tbl.GetRowsCount();
  if (!(idx >= 0) || idx >= count) return null;
  return tbl.GetRow(idx);
}

function cellAt(row, idx) {
  if (!row || !row.GetCellsCount) return null;
  var count = row.GetCellsCount();
  if (!(idx >= 0) || idx >= count) return null;
  return row.GetCell(idx);
}

function findParagraphByIndex(doc, targetIdx) {
  if (targetIdx >= 0 && targetIdx < allDocParagraphs.length) {
    return allDocParagraphs[targetIdx];
  }
  return null;
}

// Body-index snapshot: a sparse array keyed by the document's own child index.
// allDocParagraphs is the p_N counter space, and the extractor also counts
// textbox paragraphs there, so the two only agree on a document without
// textboxes. A tab-built grid row is addressed by body index instead.
var __bodyParagraphs = [];
for (var __bi = 0; __bi < oDocument.GetElementsCount(); __bi++) {
  var __bel = oDocument.GetElement(__bi);
  if (__bel && __bel.GetClassType && __bel.GetClassType() === "paragraph") {
    __bodyParagraphs[__bi] = __bel;
  }
}
function paragraphAtBodyIndex(idx) {
  return __bodyParagraphs[idx] || null;
}

var TAB_CHAR = String.fromCharCode(9);

// One paragraph's text-bearing children in document order, each with its tabs
// kept as real characters. A hyperlink is carried as one atom: on 9.4 it
// exposes no text setter at all (only GetElement/GetElementsCount), so its
// text is read from its runs and a fill that overlaps it removes the element.
function collectFillItems(para) {
  var items = [];
  if (!para.GetElementsCount) return items;
  for (var cfri = 0; cfri < para.GetElementsCount(); cfri++) {
    var cfel = para.GetElement(cfri);
    if (!cfel || !cfel.GetClassType) continue;
    var cfType = cfel.GetClassType();
    if (cfType === "hyperlink") {
      var cfLinkText = "";
      var cfLinkTabs = false;
      for (var cfci = 0; cfci < cfel.GetElementsCount(); cfci++) {
        var cfch = cfel.GetElement(cfci);
        if (!cfch || !cfch.GetText) continue;
        var cfchText = String(cfch.GetText({ TabSymbol: TAB_CHAR }) || "");
        if (cfchText.indexOf(TAB_CHAR) >= 0) cfLinkTabs = true;
        cfLinkText += cfchText;
      }
      items.push({ element: cfel, childIndex: cfri, text: cfLinkText, isLink: true, crossesTab: cfLinkTabs });
      continue;
    }
    if (cfType !== "run" && cfType !== "text") continue;
    items.push({ element: cfel, childIndex: cfri, text: String(cfel.GetText({ TabSymbol: TAB_CHAR }) || ""), isLink: false, crossesTab: false });
  }
  return items;
}

// The extractor's segmentation rule, applied on the fill side so both agree:
// concatenate the child texts, split on tabs, drop blank segments. A segment's
// index in this list is the grid column.
function segmentItemText(items) {
  var raw = "";
  var starts = [];
  for (var sri = 0; sri < items.length; sri++) {
    starts.push(raw.length);
    raw += items[sri].text;
  }
  var segments = [];
  var start = 0;
  for (var ki = 0; ki <= raw.length; ki++) {
    if (ki !== raw.length && raw.charAt(ki) !== TAB_CHAR) continue;
    if (raw.substring(start, ki).trim() !== "") segments.push({ start: start, end: ki });
    start = ki + 1;
  }
  return { raw: raw, starts: starts, segments: segments };
}

// Rewrite one cell of a tab-built grid without touching its neighbours: every
// child outside the target segment is left alone, so the tab jumps, the other
// columns and each run's own formatting survive. The author's typesetting at
// the head of a cell (Rev 2 glues ":  " into every value cell) may be spread
// over several runs, so the cut is taken at the end of that leading
// non-alphanumeric run and everything before it keeps both its text and its
// style. The value goes into the first child after the cut - the run that
// carried the previous value - which is what keeps a bold label from turning
// an editable value bold. Hyperlinks inside the cell are removed, which also
// drops their link target.
function fillTabularCell(para, cellIndex, value) {
  if (!para) return false;
  var items = collectFillItems(para);
  var layout = segmentItemText(items);
  var segment = layout.segments[cellIndex];
  if (!segment) return false;

  var affected = [];
  for (var fri = 0; fri < items.length; fri++) {
    var itemStart = layout.starts[fri];
    var itemEnd = itemStart + items[fri].text.length;
    if (itemEnd > segment.start && itemStart < segment.end) affected.push(fri);
  }
  if (!affected.length) return false;
  for (var aii = 0; aii < affected.length; aii++) {
    // Splitting a link that straddles a column boundary is impossible without
    // an endpoint setter, so refuse rather than mis-place half of the row.
    if (items[affected[aii]].crossesTab) return false;
  }

  var original = layout.raw.substring(segment.start, segment.end);
  // The head of a cell is the author's typesetting (Rev 2 glues ":  " in front
  // of every course-information value), so it keeps both its text and its
  // style. Everything after it is the value, and the value's width is what
  // carries the following tab jumps to their stops - a grid has no cell
  // boundaries, so the span is re-emitted at the width the author gave it and
  // the difference is absorbed as padding. Without this, filling a signature
  // name shifts the next column by a tab stop.
  var leadLength = (original.match(/^[^A-Za-z0-9]*/) || [""])[0].length;
  var cut = segment.start + leadLength;
  var spanLength = segment.end - cut;
  var text = String(value === undefined || value === null ? "" : value);
  while (text.length < spanLength) text += " ";
  var last = affected[affected.length - 1];
  var host = -1;

  // Descending, because each removal shifts the indices of the children after
  // it; the texts below come from the snapshot, not from the live paragraph.
  for (var dei = affected.length - 1; dei >= 0; dei--) {
    if (items[affected[dei]].isLink) para.RemoveElement(items[affected[dei]].childIndex);
  }

  for (var wri = 0; wri < affected.length; wri++) {
    var item = items[affected[wri]];
    if (item.isLink) continue;
    var itemStart2 = layout.starts[affected[wri]];
    var itemEnd2 = itemStart2 + item.text.length;
    if (itemEnd2 <= cut) continue;

    var kept = item.text.slice(0, Math.max(0, Math.min(cut, itemEnd2) - itemStart2));
    var after = affected[wri] === last ? item.text.slice(Math.max(0, segment.end - itemStart2)) : "";
    if (host === -1) {
      host = affected[wri];
      setRunText(item.element, kept + text + after);
    } else {
      setRunText(item.element, kept + after);
    }
  }
  return host !== -1;
}

function setRunText(run, text) {
  var current = String(run.GetText({ TabSymbol: TAB_CHAR }) || "");
  if (current === text) return;
  try { run.ClearContent(); } catch (eSRT) { return; }
  if (text === "") return;
  try { run.AddText(text); } catch (eSRT2) {}
}

function findParagraphBeforeTable(doc, targetTableIdx) {
  return targetTableIdx >= 0 && targetTableIdx < __docTablePrecedingP.length ? __docTablePrecedingP[targetTableIdx] : null;
}

function findParagraphAfterTable(doc, targetTableIdx) {
  return targetTableIdx >= 0 && targetTableIdx < __docTableFollowingP.length ? __docTableFollowingP[targetTableIdx] : null;
}

// Body-level page break anchored at a table: mode "before" inserts the break
// right after the table's preceding paragraph (table starts a new page);
// mode "after" inserts it before the following paragraph (content after the
// table starts a new page).
function insertTablePageBreak(doc, targetTableIdx, mode) {
  var anchor = mode === "after"
    ? findParagraphAfterTable(doc, targetTableIdx)
    : findParagraphBeforeTable(doc, targetTableIdx);
  if (!anchor || !anchor.InsertParagraph) return;
  var pbNewP = Api.CreateParagraph();
  try { if (pbNewP.AddPageBreak) pbNewP.AddPageBreak(); } catch(eTPB) {}
  try { anchor.InsertParagraph(pbNewP, mode === "after" ? "before" : "after", true); } catch(eTPI) {}
}

function findAbsIndexOfParagraphByText(doc, txt) {
  var cnt = doc.GetElementsCount ? doc.GetElementsCount() : 0;
  for (var k = 0; k < cnt; k++) {
    var el = doc.GetElement(k);
    if (el && el.GetClassType && el.GetClassType() === "paragraph") {
      var t = el.GetText ? el.GetText() : "";
      if (t.indexOf(txt) >= 0) return k;
    }
  }
  return -1;
}

// Page breaks cannot live inside table cells (x2t ignores both
// w:pageBreakBefore on cell paragraphs and break runs in cells), so breaking
// a table is done from the node side: a body-level break paragraph inserted
// right before the table (after its preceding paragraph), or the table is
// split into multiple tables at the marked rows during HTML parsing.

function buildRichTable(rows, defaultFontFamily, colPercentages) {
  if (!rows || !rows.length) return null;
  var nRows = rows.length;
  var nCols = 1;
  for (var i = 0; i < nRows; i++) {
    if (rows[i] && rows[i].length > nCols) nCols = rows[i].length;
  }
  var tbl = Api.CreateTable(nCols, nRows);
  try { tbl.SetWidth("percent", 100); } catch(eW) {}
  ["Top", "Left", "Bottom", "Right", "InsideH", "InsideV"].forEach(function(side) {
    try { tbl["SetTableBorder" + side]("single", 4, 0, 0, 0, 0); } catch(eB) {}
  });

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
    var isHeader = r === 0;
    for (var c = 0; c < nCols; c++) {
      var cellVal = rowData[c] || [{ text: "" }];
      var rowEl = rowAt(tbl, r);
      if (!rowEl) continue;
      var cellEl = cellAt(rowEl, c);
      if (!cellEl) continue;
      try { cellEl.SetWidth("twips", colWidthsTwips[c]); } catch(eW2) {}
      var content = cellEl.GetContent ? cellEl.GetContent() : null;
      if (!content) continue;
      var p0 = content.GetElement(0);
      if (p0 && p0.RemoveAllElements) p0.RemoveAllElements();
      var cellRuns = Object.prototype.toString.call(cellVal) === "[object Array]" ? cellVal : [{ text: String(cellVal) }];
      for (var cr = 0; cr < cellRuns.length; cr++) {
        var cv = cellRuns[cr] || {};
        var run = Api.CreateRun();
        if (defaultFontFamily) run.SetFontFamily(defaultFontFamily);
        if (cv.bold || isHeader) run.SetBold(true);
        if (cv.italic) run.SetItalic(true);
        run.AddText(cv.text || "");
        if (p0 && p0.AddElement) p0.AddElement(run);
      }
    }
  }
  return tbl;
}
// Builds a paragraph with a clean pPr: no inherited numbering or list styles.
function buildFreshParagraph(pData, defaultFontFamily, jcValue, prefixText) {
  // Manual page break: dedicated empty paragraph whose only run is the break.
  if (pData && pData.type === "pageBreak") {
    var pbP = Api.CreateParagraph();
    try { if (pbP.AddPageBreak) pbP.AddPageBreak(); } catch(ePB0) {}
    return pbP;
  }
  var newP = Api.CreateParagraph();
  // pData.jc comes from parsed user HTML — always explicit intent, including
  // "both" (justify). jcValue is the template-inherited default; skip that
  // when "both" so inherited justify doesn't fight left-aligned templates.
  var jcToSet = (pData && pData.jc) || (jcValue && jcValue !== "both" ? jcValue : null);
  if (jcToSet) {
    try { newP.SetJc(jcToSet); } catch(e) {}
  }
  try { if (newP.SetContextualSpacing) newP.SetContextualSpacing(false); } catch(e) {}
  var indentLeft = pData && pData.indentLeft ? pData.indentLeft : 0;
  var hang = pData && pData.hangIndent ? pData.hangIndent : indentLeft;
  if (indentLeft > 0) {
    try { if (newP.SetIndLeft) newP.SetIndLeft(indentLeft); } catch(e) {}
    try { if (newP.SetIndFirstLine) newP.SetIndFirstLine(-hang); } catch(e) {}
  }
  if (prefixText) {
    var prefixRun = Api.CreateRun();
    if (defaultFontFamily) prefixRun.SetFontFamily(defaultFontFamily);
    prefixRun.AddText(prefixText);
    if (newP.AddElement) newP.AddElement(prefixRun);
  }
  var runs = Array.isArray(pData) ? pData : (pData && pData.runs ? pData.runs : []);
  var isBlank = !runs || runs.length === 0;
  if (!isBlank) {
    isBlank = !runs.some(function(r) { return r && r.text && r.text.trim().length > 0; });
  }
  if (isBlank) {
    var blankRun = Api.CreateRun();
    if (defaultFontFamily) blankRun.SetFontFamily(defaultFontFamily);
    blankRun.AddText(" ");
    if (newP && newP.AddElement) newP.AddElement(blankRun);
    return newP;
  }
  for (var rIdx = 0; rIdx < runs.length; rIdx++) {
    var rData = runs[rIdx];
    var run = Api.CreateRun();
    if (defaultFontFamily) run.SetFontFamily(defaultFontFamily);
    if (rData.bold) run.SetBold(true);
    if (rData.italic) run.SetItalic(true);
    if (rData.underline) run.SetUnderline(true);
    if (rData.strikeout) run.SetStrikeout(true);
    if (rData.superscript) {
      try { if (run.SetVertAlign) run.SetVertAlign("superscript"); } catch(e) {}
    }
    if (rData.subscript) {
      try { if (run.SetVertAlign) run.SetVertAlign("subscript"); } catch(e) {}
    }
    var text = rData.text || "";
    if (text) {
      var lines = text.split("\\n");
      for (var lIdx = 0; lIdx < lines.length; lIdx++) {
        if (lIdx > 0 && run.AddLineBreak) run.AddLineBreak();
        run.AddText(lines[lIdx]);
      }
    }
    if (newP && newP.AddElement) newP.AddElement(run);
  }
  return newP;
}

/**
 * A paragraph with no visible content — an empty run list or runs whose text is
 * whitespace only. Callers translate this to a single-space run: x2t drops
 * truly-empty paragraphs, so a blank line (user Enter in the editor) would
 * silently disappear from the built document.
 *
 * @param {Array<{text?: string}> | {runs?: Array<{text?: string}>}} paragraphData - Run list or block from parseHtmlToParagraphs.
 * @returns {boolean}
 */
function isBlankRuns(paragraphData) {
  var runs = Array.isArray(paragraphData) ? paragraphData : (paragraphData && paragraphData.runs ? paragraphData.runs : []);
  return !runs || runs.length === 0 ||
    !runs.some(function(r) { return r && r.text && r.text.trim().length > 0; });
}

/**
 * Replaces an auto-numbered paragraph with an unnumbered twin and returns it, or
 * returns null when the paragraph is not a list item.
 *
 * The script API can attach a numbering to a paragraph but has no way to take one
 * off, so the list reference can only leave with the paragraph that carries it: a
 * fresh paragraph is given the authored style, justification and spacing — never
 * the list — inserted beside the original, and the original is deleted.
 *
 * @param {ApiParagraph} p - Paragraph to replace.
 * @returns {?ApiParagraph} The paragraph to write into.
 */
function replaceListParagraphWithPlain(p) {
  if (!p || !p.GetNumbering) return null;
  var isListItem = false;
  try { isListItem = !!p.GetNumbering(); } catch (e) { return null; }
  if (!isListItem) return null;
  var plain = Api.CreateParagraph();
  try {
    var carriedStyle = p.GetStyle ? p.GetStyle() : null;
    if (carriedStyle && plain.SetStyle) plain.SetStyle(carriedStyle);
  } catch(e) {}
  try {
    var carriedJc = p.GetJc ? p.GetJc() : null;
    if (carriedJc && plain.SetJc) plain.SetJc(carriedJc);
  } catch(e) {}
  try {
    var carriedBefore = p.GetSpacingBefore ? p.GetSpacingBefore() : 0;
    if (carriedBefore && plain.SetSpacingBefore) plain.SetSpacingBefore(carriedBefore);
  } catch(e) {}
  try {
    var carriedAfter = p.GetSpacingAfter ? p.GetSpacingAfter() : 0;
    if (carriedAfter && plain.SetSpacingAfter) plain.SetSpacingAfter(carriedAfter);
  } catch(e) {}
  var placed = null;
  try { placed = p.InsertParagraph(plain, "after", true); } catch(e) {}
  if (!placed) return null;
  try { p.Delete(); } catch(e) {}
  return plain;
}

function setParagraphContent(p, paragraphsData, defaultFontFamily) {
  if (!p || !paragraphsData || !paragraphsData.length) return;
  var originalText = p.GetText ? p.GetText() : "";
  var colonMatch = originalText.match(/^([A-Z0-9IVXLCDM\t ]+?:[ \t]*)/);
  var prefix = colonMatch ? colonMatch[1] : "";
  var jcValue = null;
  try {
    if (p.GetJc) {
      var raw = p.GetJc();
      if (raw && raw !== "both") jcValue = raw;
    }
  } catch(e) {}

  if (p.InsertParagraph) {
    var anchor = p;
    for (var pIdx = 0; pIdx < paragraphsData.length; pIdx++) {
      var pData = paragraphsData[pIdx];
      // Manual page break: insert a dedicated paragraph carrying AddPageBreak().
      if (pData && pData.type === "pageBreak") {
        var pbP2 = Api.CreateParagraph();
        try { if (pbP2.AddPageBreak) pbP2.AddPageBreak(); } catch(ePB1) {}
        var pbIns = null;
        try { pbIns = anchor.InsertParagraph(pbP2, "after", true); } catch(ePB2) {}
        if (pbIns) anchor = pbIns;
        continue;
      }
      // Rich <table> blocks become real tables after the current anchor
      if (pData && pData.type === "table" && pData.rows && pData.rows.length) {
        var markerText = "__PVT_" + pIdx + "__";
        var markerP = Api.CreateParagraph();
        var mRun = Api.CreateRun();
        mRun.AddText(markerText);
        markerP.AddElement(mRun);
        var mIns = null;
        try { mIns = anchor.InsertParagraph(markerP, "after", true); } catch(eM1) {}
        if (!mIns) continue;
        var mAbs = findAbsIndexOfParagraphByText(oDocument, markerText);
        if (mAbs >= 0) {
          var newTbl = buildRichTable(pData.rows, defaultFontFamily, pData.colPercentages);
          if (newTbl) {
            try { oDocument.RemoveElement(mAbs); } catch(eM2) {}
            try { oDocument.AddElement(mAbs, newTbl); } catch(eM3) {}
            var follower = Api.CreateParagraph();
            try { oDocument.AddElement(mAbs + 1, follower); } catch(eM4) {}
            anchor = follower;
            continue;
          }
        }
        anchor = mIns;
        continue;
      }

      if (pIdx === 0) {
        // First paragraph: modify 'p' in place so all original template properties (e.g. centering, styles) are preserved
        if (p.RemoveAllElements) p.RemoveAllElements();
        var targetJc = (pData && pData.jc) || (jcValue && jcValue !== "both" ? jcValue : null);
        if (targetJc) {
          try { if (p.SetJc) p.SetJc(targetJc); } catch(eJ0) {}
        }
        var indentLeft0 = pData && pData.indentLeft ? pData.indentLeft : 0;
        var hang0 = pData && pData.hangIndent ? pData.hangIndent : indentLeft0;
        if (indentLeft0 > 0) {
          try { if (p.SetIndLeft) p.SetIndLeft(indentLeft0); } catch(eIL0) {}
          try { if (p.SetIndFirstLine) p.SetIndFirstLine(-hang0); } catch(eIL0b) {}
        }
        if (prefix) {
          var prefixRun0 = Api.CreateRun();
          if (defaultFontFamily) prefixRun0.SetFontFamily(defaultFontFamily);
          prefixRun0.AddText(prefix);
          if (p.AddElement) p.AddElement(prefixRun0);
        }
        if (isBlankRuns(pData)) {
          var blankRun0 = Api.CreateRun();
          if (defaultFontFamily) blankRun0.SetFontFamily(defaultFontFamily);
          blankRun0.AddText(" ");
          if (p.AddElement) p.AddElement(blankRun0);
        } else {
          var runs0 = Array.isArray(pData) ? pData : (pData && pData.runs ? pData.runs : []);
          for (var rIdx0 = 0; rIdx0 < runs0.length; rIdx0++) {
            var r0 = runs0[rIdx0];
            var run0 = Api.CreateRun();
            if (defaultFontFamily) run0.SetFontFamily(defaultFontFamily);
            if (r0.bold) run0.SetBold(true);
            if (r0.italic) run0.SetItalic(true);
            if (r0.underline) run0.SetUnderline(true);
            if (r0.strikeout) run0.SetStrikeout(true);
            if (r0.superscript) {
              try { if (run0.SetVertAlign) run0.SetVertAlign("superscript"); } catch(e) {}
            }
            if (r0.subscript) {
              try { if (run0.SetVertAlign) run0.SetVertAlign("subscript"); } catch(e) {}
            }
            var text0 = r0.text || "";
            if (text0) {
              var lines0 = text0.split("\\n");
              for (var lIdx0 = 0; lIdx0 < lines0.length; lIdx0++) {
                if (lIdx0 > 0 && run0.AddLineBreak) run0.AddLineBreak();
                run0.AddText(lines0[lIdx0]);
              }
            }
            if (p.AddElement) p.AddElement(run0);
          }
        }
        anchor = p;
      } else {
        // Subsequent paragraphs: insert fresh paragraphs after anchor
        var fresh = buildFreshParagraph(pData, defaultFontFamily, jcValue, null);
        var inserted = null;
        try { inserted = anchor.InsertParagraph(fresh, "after", true); } catch(e) {}
        if (inserted) anchor = inserted;
        else break;
      }
    }
    return;
  }

  // Fallback path without InsertParagraph: write into the original paragraph.
  if (p.RemoveAllElements) p.RemoveAllElements();
  var lastPara = p;
  for (var q = 0; q < paragraphsData.length; q++) {
    var pd = paragraphsData[q];
    var targetP = q === 0 ? p : Api.CreateParagraph();
    if (q > 0) {
      var ins2 = null;
      if (lastPara.InsertParagraph) {
        try { ins2 = lastPara.InsertParagraph(targetP, "after", true); } catch(e) {}
      }
      if (ins2) targetP = ins2;
      lastPara = targetP;
    }
    var pIndentLeft = pd && pd.indentLeft ? pd.indentLeft : 0;
    var pHang = pd && pd.hangIndent ? pd.hangIndent : pIndentLeft;
    // Manual page break: attach the break run to this paragraph.
    if (pd && pd.type === "pageBreak") {
      try { if (targetP.AddPageBreak) targetP.AddPageBreak(); } catch(ePB3) {}
      continue;
    }
    if (pIndentLeft > 0) {
      try { if (targetP.SetIndLeft) targetP.SetIndLeft(pIndentLeft); } catch(eIL) {}
      try { if (targetP.SetIndFirstLine) targetP.SetIndFirstLine(-pHang); } catch(eILb) {}
    }
    // AddText("") writes a zero-width run that x2t collapses, which would turn an
    // intentional blank line into nothing. Emitting a single space keeps the line.
    if (isBlankRuns(pd)) {
      var blankRn = Api.CreateRun();
      if (defaultFontFamily) blankRn.SetFontFamily(defaultFontFamily);
      blankRn.AddText(" ");
      if (targetP && targetP.AddElement) targetP.AddElement(blankRn);
      continue;
    }
    var runs = Array.isArray(pd) ? pd : (pd && pd.runs ? pd.runs : []);
    for (var rr = 0; rr < runs.length; rr++) {
      var rd = runs[rr];
      var rn = Api.CreateRun();
      if (defaultFontFamily) rn.SetFontFamily(defaultFontFamily);
      if (rd.bold) rn.SetBold(true);
      if (rd.italic) rn.SetItalic(true);
      if (rd.underline) rn.SetUnderline(true);
      if (rd.strikeout) rn.SetStrikeout(true);
      if (rd.superscript) {
        try { if (rn.SetVertAlign) rn.SetVertAlign("superscript"); } catch(e) {}
        try { if (rn.SetSuperscript) rn.SetSuperscript(true); } catch(e) {}
      }
      if (rd.subscript) {
        try { if (rn.SetVertAlign) rn.SetVertAlign("subscript"); } catch(e) {}
        try { if (rn.SetSubscript) rn.SetSubscript(true); } catch(e) {}
      }
      rn.AddText(rd.text || "");
      if (targetP && targetP.AddElement) targetP.AddElement(rn);
    }
    try { if (targetP.GetJc && targetP.GetJc() === "both" && runs.length === 1 && runs[0].text && /^[0-9]+[.]|^\u2022/.test(runs[0].text.trim())) targetP.SetJc("left"); } catch (_e) {}
  }
}


function setCellContent(cell, paragraphsData, defaultFontFamily, opts) {
  if (!cell || !paragraphsData) return;
  var content = cell.GetContent ? cell.GetContent() : null;

  var jcValue = null;
  try {
    if (content && content.GetElementsCount && content.GetElementsCount() > 0) {
      var op0 = content.GetElement(0);
      if (op0 && op0.GetJc) {
        var rawCellJc = op0.GetJc();
        if (rawCellJc && rawCellJc !== "both") jcValue = rawCellJc;
      }
    }
  } catch(e) {}
  // Table cells (Course Info, Signatures, Matrix) must always default to explicit left
  // to prevent container table center styles from bleeding through into cell paragraphs
  if (!jcValue || jcValue === "both") jcValue = "left";
  if (opts && opts.forceLeftAlignment) jcValue = "left";

  var count = content && content.GetElementsCount ? content.GetElementsCount() : 0;
  var lastP = count > 0 ? content.GetElement(count - 1) : null;
  while (count < paragraphsData.length && lastP && lastP.InsertParagraph) {
    var extra = buildFreshParagraph([], defaultFontFamily, jcValue, null);
    var ins = null;
    try { ins = lastP.InsertParagraph(extra, "after", true); } catch(e2) {}
    if (!ins) break;
    lastP = ins;
    count = content.GetElementsCount ? content.GetElementsCount() : count + 1;
  }

  for (var pIdx = 0; pIdx < paragraphsData.length; pIdx++) {
    var pData = paragraphsData[pIdx];
    // Structured richtext table block -> build a real nested table inside this cell
    if (pData && pData.type === "table" && Array.isArray(pData.rows)) {
      try {
        var nRows = pData.rows.length;
        var nCols = Math.max.apply(null, pData.rows.map(function(rw){ return rw.length; }));
        if (nRows > 0 && nCols > 0) {
          var inner = Api.CreateTable(nCols, nRows); // docbuilder 8.2: (cols, rows)
          try { inner.SetWidth("percent", 100); } catch(eW) {}
          ["Top", "Left", "Bottom", "Right", "InsideH", "InsideV"].forEach(function(side) {
            try { inner["SetTableBorder" + side]("single", 4, 0, 0, 0, 0); } catch(eB) {}
          });
          var defaultColPercent = Math.floor(100 / nCols);
          var colPcts = [];
          if (pData.colPercentages && pData.colPercentages.length === nCols) {
            colPcts = pData.colPercentages;
          } else {
            for (var cw = 0; cw < nCols; cw++) {
              colPcts.push(cw === nCols - 1 ? 100 - defaultColPercent * (nCols - 1) : defaultColPercent);
            }
          }
          var totalNestedTwips = 8000;
          var nestedWidthsTwips = colPcts.map(function(pct) { return Math.max(720, Math.round(totalNestedTwips * (pct / 100))); });
          for (var ir = 0; ir < nRows; ir++) {
            for (var ic = 0; ic < nCols; ic++) {
              var iRow = rowAt(inner, ir);
              if (!iRow) continue;
              var iCell = cellAt(iRow, ic);
              if (!iCell) continue;
              try { iCell.SetWidth("twips", nestedWidthsTwips[ic]); } catch(eW2) {}
              var iP = iCell.GetContent().GetElement(0);
              if (!iP) continue;
              try { iP.RemoveAllElements(); } catch(ipe) {}
              var cellVal = (pData.rows[ir] && pData.rows[ir][ic]) || "";
              var cellRuns = Object.prototype.toString.call(cellVal) === "[object Array]" ? cellVal : [{ text: String(cellVal) }];
              for (var cr = 0; cr < cellRuns.length; cr++) {
                var cv = cellRuns[cr] || {};
                if (!cv.text) continue;
                var iRun = Api.CreateRun();
                if (defaultFontFamily) iRun.SetFontFamily(defaultFontFamily);
                if (cv.bold) iRun.SetBold(true);
                if (cv.italic) iRun.SetItalic(true);
                if (cv.underline) iRun.SetUnderline(true);
                if (cv.strikeout) iRun.SetStrikeout(true);
                iRun.AddText(cv.text);
                try { iP.AddElement(iRun); } catch(irE) {}
              }
            }
          }
          try { cell.AddElement(pIdx, inner); } catch(cel) {}
        }
      } catch(tblErr) {}
      continue;
    }
    var targetP = content && pIdx < content.GetElementsCount() ? content.GetElement(pIdx) : null;
    // Rebuild strategy: write runs into a FRESH paragraph (carries no template list numbering,
    // which otherwise duplicates bullets/numbers like "1. 1." or continues across rows)
    var fresh = Api.CreateParagraph();
    var cellJcToSet = (pData && pData.jc) || jcValue || "left";
    try { fresh.SetJc(cellJcToSet); } catch(eJ2) {}
    var indentLeft = pData && pData.indentLeft ? pData.indentLeft : 0;
    var cellHang = pData && pData.hangIndent ? pData.hangIndent : indentLeft;
    if (indentLeft > 0) {
      try { if (fresh.SetIndLeft) fresh.SetIndLeft(indentLeft); } catch(eIL) {}
      try { if (fresh.SetIndFirstLine) fresh.SetIndFirstLine(-cellHang); } catch(eILb) {}
    }
    var cellParaRuns = Array.isArray(pData) ? pData : (pData && pData.runs ? pData.runs : []);
    // Same x2t zero-width-run collapse as setParagraphContent: a blank cell block
    // needs one space to stay visible.
    if (isBlankRuns(pData)) {
      var blankRun2 = Api.CreateRun();
      if (defaultFontFamily) blankRun2.SetFontFamily(defaultFontFamily);
      blankRun2.AddText(" ");
      try { fresh.AddElement(blankRun2); } catch(eB2) {}
    } else {
      for (var rIdx = 0; rIdx < cellParaRuns.length; rIdx++) {
        var rData = cellParaRuns[rIdx];
        var run = Api.CreateRun();
        if (defaultFontFamily) run.SetFontFamily(defaultFontFamily);
        // Explicit mark OFF for non-bold runs: the cell's table style may
        // apply conditional bold (e.g. firstCol in "Grid Table" styles), which
        // otherwise bleeds through and makes whole-cell text bold and
        // impossible to partially unbold. SetBold(false) emits w:b w:val=0.
        run.SetBold(rData.bold ? true : false);
        if (rData.italic) run.SetItalic(true);
        if (rData.underline) run.SetUnderline(true);
        if (rData.strikeout) run.SetStrikeout(true);
        if (rData.superscript) {
          try { if (run.SetVertAlign) run.SetVertAlign("superscript"); } catch(e) {}
          try { if (run.SetSuperscript) run.SetSuperscript(true); } catch(e) {}
        }
        if (rData.subscript) {
          try { if (run.SetVertAlign) run.SetVertAlign("subscript"); } catch(e) {}
          try { if (run.SetSubscript) run.SetSubscript(true); } catch(e) {}
        }
        run.AddText(rData.text || "");
        try { fresh.AddElement(run); } catch(e5) {}
      }
    }
    var swapped = false;
    try { content.AddElement(pIdx, fresh); swapped = true; } catch(eSw) {}
    if (swapped) {
      // Drop the original paragraph that now sits right after the fresh one
      try { content.RemoveElement(pIdx + 1); } catch(eRm1) {}
    } else if (targetP) {
      // Fallback: mutate the original paragraph in place
      try { targetP.RemoveAllElements(); } catch(e3) {}
      try { if (targetP.SetNumbering) targetP.SetNumbering(null); } catch(eNum) {}
      try { if (jcValue && targetP.SetJc) targetP.SetJc(jcValue); } catch(e4) {}
      if (indentLeft > 0) {
        var cellHang2 = pData && pData.hangIndent ? pData.hangIndent : indentLeft;
        try { if (targetP.SetIndLeft) targetP.SetIndLeft(indentLeft); } catch(eIL2) {}
        try { if (targetP.SetIndFirstLine) targetP.SetIndFirstLine(-cellHang2); } catch(eIL2b) {}
      }
      // In-place fallback needs the same space-run guard so blank lines survive.
      if (isBlankRuns(pData)) {
        var blankRun3 = Api.CreateRun();
        if (defaultFontFamily) blankRun3.SetFontFamily(defaultFontFamily);
        blankRun3.AddText(" ");
        try { targetP.AddElement(blankRun3); } catch(eB3) {}
        continue;
      }
      for (var rIdx2 = 0; rIdx2 < cellParaRuns.length; rIdx2++) {
        var rData2 = cellParaRuns[rIdx2];
        var run2 = Api.CreateRun();
        if (defaultFontFamily) run2.SetFontFamily(defaultFontFamily);
        // Same bold-off override as the fresh-paragraph path above.
        run2.SetBold(rData2.bold ? true : false);
        if (rData2.italic) run2.SetItalic(true);
        if (rData2.underline) run2.SetUnderline(true);
        if (rData2.strikeout) run2.SetStrikeout(true);
        run2.AddText(rData2.text || "");
        try { targetP.AddElement(run2); } catch(e6) {}
      }
    }
  }
  // Remove leftover ORIGINAL paragraphs beyond the new block count entirely,
  // otherwise numbered empties render phantom list numbers ("2.", "3.")
  var guard = 0;
  while (content && content.GetElementsCount && content.GetElementsCount() > paragraphsData.length && guard < 500) {
    guard++;
    var cntNow = content.GetElementsCount();
    try { content.RemoveElement(cntNow - 1); } catch(eR3) { break; }
  }
  // OOXML requires a table cell to end with a paragraph
  var finalCount2 = content && content.GetElementsCount ? content.GetElementsCount() : 0;
  var lastEl2 = finalCount2 > 0 ? content.GetElement(finalCount2 - 1) : null;
  var lastIsPara = !!(lastEl2 && lastEl2.GetClassType && lastEl2.GetClassType() === "paragraph");
  if (!lastIsPara) {
    var tailP = Api.CreateParagraph();
    try { content.AddElement(finalCount2, tailP); } catch(eT2) {}
  }
}
`;

module.exports = { SCRIPT_RUNTIME };
