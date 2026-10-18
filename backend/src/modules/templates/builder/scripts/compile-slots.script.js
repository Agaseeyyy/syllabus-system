/*
 * compile-slots.script.js — tag an unmarked DOCX with semantic slot content
 * controls (inline/block SDTs and table-loop markers), producing the compiled
 * template the fill lane consumes.
 *
 * Runs inside the Document Builder sandbox. Static program: every template-specific
 * decision (which table, which row, which cell, which paragraph range) arrives as
 * data via the CLI's --argument JSON (global `Argument`), computed Node-side by
 * buildCompilerArgument in ../template-compiler.js. No generated source.
 *
 * Argument payload:
 * {
 *   sourcePath: string, outputPath: string,
 *   loops: [{ tag, tblIdx, startRow, dropFrom: integer|null, fieldCells: [int] }],
 *   blockScalars: [{ tag, initText, startIdx, endIdx, regionTables: [int], keepAnchor: boolean }],
 *   tableCellScalars: [{ tag, tblIdx, rowIdx, cellIdx, cellEndIdx: integer|null }],
 *   paragraphScalars: [{ targetKind: "body"|"block", targetIndex, mode: "tabular"|"inline",
 *                        tag, cellSlots: [{ cellIndex, tag }] }],
 *   removeTables: [int], removeParagraphs: [int], removeBody: [int], continuationBody: [int]
 * }
 *
 * Lifecycle uses builderJS (the native JS wrapper): `builder` is a CLI line
 * parser, not a JS object, so its commands cannot take Argument values.
 */
var cfg = Argument;
builderJS.OpenFile(cfg.sourcePath);
var doc = Api.GetDocument();
var docDrawings = doc.GetAllDrawingObjects();
var totalElements = doc.GetElementsCount();
var bodyElements = [];
var allDocParagraphs = [];
var docTables = [];
var deletedBodyIndices = [];
function noteDeletedBodyIndex(bodyIndex) {
  if (typeof bodyIndex === "number" && bodyIndex >= 0 && deletedBodyIndices.indexOf(bodyIndex) === -1) {
    deletedBodyIndices.push(bodyIndex);
  }
}
for (var i = 0; i < totalElements; i++) {
  var el = doc.GetElement(i);
  bodyElements[i] = el;
  var ct = el.GetClassType ? el.GetClassType() : "";
  if (ct === "paragraph") {
    var t = el.GetText ? el.GetText() : "";
    if (t.trim().length > 0) allDocParagraphs.push(el);
  } else if (ct === "table") {
    docTables.push(el);
  }
}

// Capture the original paragraph before slot replacement shifts body indices.
var pageBoundary = typeof cfg.breakBeforeBodyIndex === "number" ? bodyElements[cfg.breakBeforeBodyIndex] : null;
var boundaryPadding = [];
if (pageBoundary && pageBoundary.GetClassType() === "paragraph") {
  pageBoundary.SetPageBreakBefore(true);
  for (var paddingIndex = cfg.breakBeforeBodyIndex - 1; paddingIndex >= 0; paddingIndex--) {
    var padding = bodyElements[paddingIndex];
    if (!padding || padding.GetClassType() !== "paragraph" || String(padding.GetText() || "").trim() ||
      padding.GetAllDrawingObjects().length > 0) break;
    boundaryPadding.push({ element: padding, bodyIndex: paddingIndex });
  }
}

function tagParagraphInline(p, tagName) {
  if (!p) return;
  var rCount = p.GetElementsCount ? p.GetElementsCount() : 0;
  if (rCount === 0) {
    var emptySdt = Api.CreateInlineLvlSdt();
    emptySdt.SetTag(tagName);
    var emptyRun = Api.CreateRun();
    emptyRun.AddText("{{" + tagName + "}}");
    emptySdt.AddElement(emptyRun);
    p.AddElement(emptySdt);
    return;
  }

  var colonRunIdx = -1;
  for (var i = 0; i < rCount; i++) {
    var el = p.GetElement(i);
    var txt = el.GetText ? String(el.GetText() || "") : "";
    if (txt.indexOf(":") >= 0 && colonRunIdx === -1) {
      colonRunIdx = i;
    }
  }

  var sdt = Api.CreateInlineLvlSdt();
  sdt.SetTag(tagName);
  var valRun = Api.CreateRun();
  var refRun = p.GetElement(rCount - 1);
  seedSlotRun(valRun, refRun && refRun.GetTextPr ? refRun.GetTextPr() : null);
  valRun.AddText("{{" + tagName + "}}");
  sdt.AddElement(valRun);

  if (colonRunIdx >= 0) {
    var cRun = p.GetElement(colonRunIdx);
    var cTxt = cRun.GetText ? String(cRun.GetText() || "") : "";
    var cIdx = cTxt.indexOf(":");
    if (cIdx < cTxt.length - 1) {
      cRun.RemoveAllElements();
      cRun.AddText(cTxt.slice(0, cIdx + 1) + " ");
    }
    var keepCount = colonRunIdx + 1;
    if (keepCount < rCount) {
      var nextRun = p.GetElement(keepCount);
      var nextTxt = nextRun.GetText ? String(nextRun.GetText() || "") : "";
      if (nextTxt.trim().length === 0) keepCount++;
    }
    for (var d = rCount - 1; d >= keepCount; d--) {
      p.RemoveElement(d);
    }
    p.AddElement(sdt);
  } else {
    p.RemoveAllElements();
    p.AddElement(sdt);
  }
}

// A slot must render as plain text so the frontend owns its styling: the
// authored run may carry the Hyperlink character style (blue + underline) or
// bold, and inheriting it leaks that presentation into every filled document.
// The source TextPr is copied first so the token keeps the typeface and size
// it replaced, then the emphasis is cleared with run-level setters - those
// serialize as direct formatting that overrides any inherited character style.
// (A freshly built TextPr does not survive SetTextPr in Document Builder.)
function seedSlotRun(run, srcPr) {
  if (srcPr) run.SetTextPr(srcPr);
  try { run.SetBold(false); } catch (_e) {}
  try { run.SetItalic(false); } catch (_e) {}
  try { run.SetUnderline(false); } catch (_e) {}
  try { run.SetStrikeout(false); } catch (_e) {}
  try { run.SetDoubleStrikeout(false); } catch (_e) {}
  try { run.SetColor(0, 0, 0); } catch (_e) {}
  return run;
}

function clearCellToFirstParagraph(cell) {
  if (!cell) return null;
  var content = cell.GetContent();
  if (!content || !content.GetElementsCount) return null;
  // A signature cell carries one paragraph per line of the author's block (name,
  // title, then extra signatories). Only the first one survives as the slot host.
  for (var d = content.GetElementsCount() - 1; d >= 1; d--) {
    content.RemoveElement(d);
  }
  if (content.GetElementsCount() === 0) {
    var fresh = Api.CreateParagraph();
    cell.AddElement(fresh);
    return fresh;
  }
  return content.GetElement(0);
}

function tagTableCellInline(cell, tagName) {
  if (!cell) return;
  var p = clearCellToFirstParagraph(cell);
  if (!p) {
    p = Api.CreateParagraph();
    cell.AddElement(p);
  }
  var textPr = null;
  var rCount = p.GetElementsCount ? p.GetElementsCount() : 0;
  if (rCount > 0) {
    var firstRun = p.GetElement(0);
    if (firstRun && firstRun.GetTextPr) textPr = firstRun.GetTextPr();
  }
  var sdt = Api.CreateInlineLvlSdt();
  sdt.SetTag(tagName);
  var run = Api.CreateRun();
  seedSlotRun(run, textPr);
  run.AddText("{{" + tagName + "}}");
  sdt.AddElement(run);
  p.RemoveAllElements();
  p.AddElement(sdt);
}

// How much of a tab-cell's text is the author's label rather than its value:
// leading padding, one token made only of separator punctuation, and the padding
// after it. Structural classes only - no text matching - so it holds for a
// course-info row, a signature line, or any future tab-built grid.
function cellValueOffset(text) {
  var SEPARATORS = ":;-\u2013\u2014";
  var i = 0;
  while (i < text.length && /\s/.test(text.charAt(i))) i++;
  var j = i;
  while (j < text.length && SEPARATORS.indexOf(text.charAt(j)) >= 0) j++;
  if (j > i) {
    var k = j;
    while (k < text.length && /\s/.test(text.charAt(k))) k++;
    if (k > j && k < text.length) return k;
  }
  return i;
}

// A cell is a pure label when it holds no value (cellValueOffset found nothing
// after the separator) and its last typed character is separator punctuation,
// e.g. "Prepared by:". Detection drives value delegation to the next cell.
function isLabelCellText(text) {
  var i = 0;
  while (i < text.length && /\s/.test(text.charAt(i))) i++;
  if (cellValueOffset(text) > i) return false;
  var end = text.length;
  while (end > i && /\s/.test(text.charAt(end - 1))) end--;
  return end > i && ":;-\u2013\u2014".indexOf(text.charAt(end - 1)) >= 0;
}

function tagParagraphTabular(p, cellSlots) {
  if (!p || !cellSlots || !cellSlots.length) return;
  var TAB_CHAR = String.fromCharCode(9);

  // Walk runs and hyperlink children so every authored character sits in the
  // paragraph's text space: a hyperlink container reports no reliable text of
  // its own, and its child runs hold the author's values (emails, names). Each
  // entry keeps the top-level element it came from, so drop and re-push act on
  // whole containers - never on a detached child run.
  var walked = [];
  var raw = "";
  var topCount = p.GetElementsCount ? p.GetElementsCount() : 0;
  var tops = [];
  function addEntry(top, topIndex, leaf, ct) {
    var t = String(leaf.GetText ? leaf.GetText({ TabSymbol: TAB_CHAR }) : "");
    tops[topIndex].entryCount++;
    walked.push({ top: top, topIndex: topIndex, leaf: leaf, ct: ct, text: t, start: raw.length, end: raw.length + t.length });
    raw += t;
  }
  for (var i = 0; i < topCount; i++) {
    var el = p.GetElement(i);
    var ct = el.GetClassType ? el.GetClassType() : "";
    tops.push({ el: el, entryCount: 0 });
    if (ct === "hyperlink") {
      var hCount = el.GetElementsCount ? el.GetElementsCount() : 0;
      for (var hj = 0; hj < hCount; hj++) {
        var hChild = el.GetElement(hj);
        var hCt = hChild && hChild.GetClassType ? hChild.GetClassType() : "";
        if (hCt !== "run" && hCt !== "text") {
          throw new Error("A hyperlink inside a tabular paragraph must contain only runs; found " + hCt + ".");
        }
        addEntry(el, i, hChild, hCt);
      }
    } else if (ct === "run" || ct === "text") {
      addEntry(el, i, el, ct);
    } else {
      // Unknown container (drawing, content control...): read its text so cell
      // geometry stays honest, but never rebuild from it - it survives whole
      // or the compile fails loudly when a slot would have eaten it.
      addEntry(el, i, el, ct);
      tops[i].opaque = true;
    }
  }

  var cells = [];
  var start = 0;
  for (var k = 0; k <= raw.length; k++) {
    if (k !== raw.length && raw.charAt(k) !== TAB_CHAR) continue;
    var seg = raw.substring(start, k);
    if (seg.trim() !== "") {
      var runIndices = [];
      for (var r = 0; r < walked.length; r++) {
        if (walked[r].end > start && walked[r].start < k) runIndices.push(r);
      }
      cells.push({ cellIndex: cells.length, text: seg, start: start, end: k, runIndices: runIndices });
    }
    start = k + 1;
  }

  if (cells.length === 0) {
    if (cellSlots[0]) tagParagraphInline(p, cellSlots[0].tag);
    return;
  }

  var slotMap = {};
  for (var s = 0; s < cellSlots.length; s++) {
    slotMap[cellSlots[s].cellIndex] = cellSlots[s];
  }

  // Resolve each slotted cell to the text range its token replaces. The label
  // the author typed is what parks content on its tab stop, so it survives:
  //  - "label: value" in one cell -> keep the label, replace the value
  //  - a pure label cell -> delegate: replace the value held by the next cell
  //  - a bare cell -> replace the whole cell
  //  - a label with no value cell -> insert the token right after the label
  var cuts = [];
  var delegated = {};
  for (var c = 0; c < cells.length; c++) {
    var cell = cells[c];
    var slot = slotMap[cell.cellIndex];
    if (!slot) continue;
    if (!isLabelCellText(cell.text)) {
      cuts.push({ slot: slot, start: cell.start + cellValueOffset(cell.text), end: cell.end });
      continue;
    }
    var target = null;
    for (var d = c + 1; d < cells.length; d++) {
      var cand = cells[d];
      if (slotMap[cand.cellIndex] || delegated[cand.cellIndex]) break;
      if (isLabelCellText(cand.text)) continue;
      target = cand;
      break;
    }
    if (target) {
      delegated[target.cellIndex] = true;
      cuts.push({ slot: slot, start: target.start + cellValueOffset(target.text), end: target.end });
    } else {
      cuts.push({ slot: slot, start: cell.end, end: cell.end });
    }
  }

  function ownerOf(w) {
    for (var q = 0; q < cuts.length; q++) {
      var cu = cuts[q];
      if (cu.end > cu.start && w.end > cu.start && w.start < cu.end) return cu;
    }
    return null;
  }
  var topCut = {};
  for (var e0 = 0; e0 < walked.length; e0++) {
    walked[e0].owner = ownerOf(walked[e0]);
    if (walked[e0].owner) topCut[walked[e0].topIndex] = true;
  }

  var rebuilt = [];
  var pushedTops = {};
  function emitVerbatim(topIndex) {
    if (pushedTops[topIndex]) return;
    pushedTops[topIndex] = true;
    rebuilt.push(tops[topIndex].el);
  }
  function emitSdt(cut, leaf) {
    if (cut.emitted) return;
    cut.emitted = true;
    var sdt = Api.CreateInlineLvlSdt();
    sdt.SetTag(cut.slot.tag);
    var valRun = Api.CreateRun();
    seedSlotRun(valRun, leaf && leaf.GetTextPr ? leaf.GetTextPr() : null);
    valRun.AddText("{{" + cut.slot.tag + "}}");
    sdt.AddElement(valRun);
    rebuilt.push(sdt);
  }
  function emitSlice(w, from, to) {
    var text = w.text.slice(from, to);
    if (text === "") return;
    var run = Api.CreateRun();
    var pr = w.leaf && w.leaf.GetTextPr ? w.leaf.GetTextPr() : null;
    if (pr) run.SetTextPr(pr);
    run.AddText(text);
    rebuilt.push(run);
  }

  for (var e = 0; e < walked.length; e++) {
    var w = walked[e];
    var interior = [];
    var anchored = [];
    for (var q2 = 0; q2 < cuts.length; q2++) {
      var cz = cuts[q2];
      if (cz.end === cz.start) {
        if (cz.start > w.start && cz.start < w.end) interior.push(cz);
        else if (cz.start === w.end) anchored.push(cz);
      } else if (cz.end > w.start && cz.start < w.end) {
        interior.push(cz);
      }
    }
    if (tops[w.topIndex].opaque) {
      for (var t2 = 0; t2 < interior.length; t2++) {
        if (interior[t2].end > interior[t2].start) {
          throw new Error("A " + w.ct + " element carrying text overlaps slot " + interior[t2].slot.tag + "; refusing to drop it silently.");
        }
      }
      emitVerbatim(w.topIndex);
      for (var a1 = 0; a1 < anchored.length; a1++) emitSdt(anchored[a1], w.leaf);
      continue;
    }
    var intact = !topCut[w.topIndex];
    if (interior.length === 0 && (intact || w.top === w.leaf)) {
      // Untouched element: re-push it verbatim (preserves line breaks and, for
      // an intact hyperlink, the link itself).
      emitVerbatim(w.topIndex);
    } else if (interior.length === 0) {
      // Untouched text of a hyperlink whose link is being broken anyway: keep
      // the characters as a plain run with the child's own formatting.
      emitSlice(w, 0, w.text.length);
    } else {
      interior.sort(function (a, b) { return a.start - b.start; });
      var pos = w.start;
      for (var ii = 0; ii < interior.length; ii++) {
        var cu = interior[ii];
        if (cu.start > pos) emitSlice(w, pos - w.start, cu.start - w.start);
        emitSdt(cu, w.leaf);
        if (cu.end > pos) pos = cu.end;
        if (pos >= w.end) break;
      }
      if (pos < w.end) emitSlice(w, pos - w.start, w.text.length);
    }
    for (var a2 = 0; a2 < anchored.length; a2++) emitSdt(anchored[a2], w.leaf);
  }
  // Zero-width cuts at or beyond the last character still need their token.
  for (var zc = 0; zc < cuts.length; zc++) {
    if (cuts[zc].end === cuts[zc].start && cuts[zc].start >= raw.length) {
      emitSdt(cuts[zc], walked.length ? walked[walked.length - 1].leaf : null);
    }
  }
  // Containers with no text at all (an empty hyperlink around an image) never
  // produced an entry; keep them verbatim.
  for (var ti2 = 0; ti2 < tops.length; ti2++) {
    if (tops[ti2].entryCount === 0) emitVerbatim(ti2);
  }

  p.RemoveAllElements();
  for (var b = 0; b < rebuilt.length; b++) {
    p.AddElement(rebuilt[b]);
  }
}

// --- Tagging lanes: every entry below is Argument data; iteration order is
// fixed Node-side (loops descending by row, block scalars descending by
// paragraph index) so earlier deletions never shift later indices. ---

// 1. Table loops: trim the author's example rows, clear the prototype's field
// cells, and plant the loop marker in cell 0.
// Resolve drawings before body edits can remove their host paragraphs. Nested
// controls are discoverable by GetContentControlsByTag on the pinned 9.4 build.
for (var dsi = 0; dsi < (cfg.drawingScalars || []).length; dsi++) {
  var drawingScalar = cfg.drawingScalars[dsi];
  var targetDrawing = docDrawings[drawingScalar.drawingIndex];
  if (targetDrawing && Number.isInteger(drawingScalar.gradingTableIndex)) {
    var gradingTable = docTables[drawingScalar.gradingTableIndex];
    var gradingBodyIndex = gradingTable ? gradingTable.GetPosInParent() : -1;
    var gradingHeading = bodyElements[gradingBodyIndex - 1];
    if (!gradingHeading || gradingHeading.GetClassType() !== "paragraph") {
      throw new Error("GRADING_COMPUTATION_ANCHOR: Put a grading heading paragraph immediately before the managed grading table.");
    }
    // Reusing the same drawing drops its shape text on save in Builder 9.4.
    // Copy preserves geometry and content; deleting only the old drawing keeps
    // the former host's text and any unrelated graphics intact.
    var positionedDrawing = targetDrawing.Copy();
    gradingHeading.AddDrawing(positionedDrawing);
    targetDrawing.Delete();
    targetDrawing = positionedDrawing;
  }
  var targetContent = null;
  try {
    if (targetDrawing && targetDrawing.GetContent) targetContent = targetDrawing.GetContent();
    if (!targetContent && targetDrawing && targetDrawing.GetDocContent) targetContent = targetDrawing.GetDocContent();
  } catch (_drawingContentError) {}
  if (!targetContent && targetDrawing) {
    var targetDrawingId = null;
    try {
      var targetDrawingJson = JSON.parse(targetDrawing.ToJSON(false, true));
      targetDrawingId = Number(targetDrawingJson.docPr && targetDrawingJson.docPr.id);
    } catch (_drawingIdError) {}
    if (Number.isInteger(targetDrawingId)) {
      var matchingShape = null;
      var matchingShapeCount = 0;
      var allShapes = doc.GetAllShapes();
      for (var shapeIndex = 0; shapeIndex < allShapes.length; shapeIndex++) {
        var shape = allShapes[shapeIndex];
        try {
          var shapeJson = JSON.parse(shape.ToJSON(false, true));
          if (Number(shapeJson.docPr && shapeJson.docPr.id) === targetDrawingId) {
            matchingShape = shape;
            matchingShapeCount++;
          }
        } catch (_shapeIdError) {}
      }
      if (matchingShapeCount === 1 && matchingShape.GetDocContent) {
        try { targetContent = matchingShape.GetDocContent(); } catch (_shapeContentError) {}
      }
      if (!targetContent && matchingShapeCount !== 1) {
        throw new Error("MISSING_DRAWING_SHAPE_CONTENT:" + drawingScalar.tag + ":expected one shape for drawing id " + targetDrawingId + ", found " + matchingShapeCount);
      }
    }
  }
  if (!targetContent) throw new Error("MISSING_DRAWING:" + drawingScalar.tag);
  var firstParagraph = targetContent.GetElement(drawingScalar.startParagraphIndex);
  if (!firstParagraph || firstParagraph.GetClassType() !== "paragraph") {
    throw new Error("MISSING_DRAWING_PARAGRAPH:" + drawingScalar.tag);
  }
  var seedParagraph = firstParagraph.Copy();
  var firstRun = firstParagraph.GetLastRunWithText ? firstParagraph.GetLastRunWithText() : firstParagraph.GetElement(0);
  var seedTextPr = firstRun && firstRun.GetTextPr ? firstRun.GetTextPr() : null;
  seedParagraph.RemoveAllElements();
  var drawingSeedRun = Api.CreateRun();
  if (seedTextPr) drawingSeedRun.SetTextPr(seedTextPr);
  drawingSeedRun.AddText("{{" + drawingScalar.tag + "}}");
  seedParagraph.AddElement(drawingSeedRun);
  for (var dpi = drawingScalar.endParagraphIndex; dpi >= drawingScalar.startParagraphIndex; dpi--) {
    targetContent.RemoveElement(dpi);
  }
  var drawingControl = Api.CreateBlockLvlSdt();
  drawingControl.SetTag(drawingScalar.tag);
  drawingControl.GetContent().RemoveAllElements();
  drawingControl.GetContent().AddElement(0, seedParagraph);
  // RemoveAllElements leaves an empty paragraph in a block control. Keep the
  // authored paragraph at index 0 so fill inherits its font and spacing.
  if (drawingControl.GetContent().GetElementsCount() > 1) drawingControl.GetContent().RemoveElement(1);
  targetContent.AddElement(drawingScalar.startParagraphIndex, drawingControl);
}

for (var li = 0; li < cfg.loops.length; li++) {
  var loop = cfg.loops[li];
  if (loop.tblIdx >= docTables.length) continue;
  var tbl = docTables[loop.tblIdx];
  var rowsCount = tbl.GetRowsCount ? tbl.GetRowsCount() : 0;
  var lastDrop = loop.dropFrom === null ? rowsCount - 1 : Math.min(loop.dropFrom, rowsCount - 1);
  for (var rr = lastDrop; !loop.preserveRows && rr > loop.startRow; rr--) {
    var dropRow = tbl.GetRow(rr);
    var dropCell = dropRow ? dropRow.GetCell(0) : null;
    if (dropCell && dropCell.RemoveRow) dropCell.RemoveRow();
  }

  var protoRow = tbl.GetRow(loop.startRow);
  if (!protoRow) continue;
  for (var fc = 0; !loop.preserveRows && fc < loop.fieldCells.length; fc++) {
    var dataCell = protoRow.GetCell(loop.fieldCells[fc]);
    var host = clearCellToFirstParagraph(dataCell);
    if (host) host.RemoveAllElements();
  }

  var markerCell = protoRow.GetCell(0);
  var markerHost = loop.preserveRows ? markerCell.GetContent().GetElement(0) : clearCellToFirstParagraph(markerCell);
  if (!markerHost) {
    markerHost = Api.CreateParagraph();
    if (markerCell) markerCell.AddElement(markerHost);
  }
  if (markerHost) {
    var loopSdt = Api.CreateInlineLvlSdt();
    loopSdt.SetTag(loop.tag);
    markerHost.AddElement(loopSdt);
  }
}

// 2. Block scalars: delete the region's paragraphs and tables, then place a
// block-level SDT at the anchor paragraph.
for (var bi = 0; bi < cfg.blockScalars.length; bi++) {
  var bs = cfg.blockScalars[bi];
  var usesBodyIndex = typeof bs.bodyIndex === "number";
  var blockParagraphs = usesBodyIndex ? bodyElements : allDocParagraphs;
  var blockStart = usesBodyIndex ? bs.bodyIndex : bs.startIdx;
  var blockEnd = usesBodyIndex ? (typeof bs.endBodyIndex === "number" ? bs.endBodyIndex : blockStart) : bs.endIdx;
  for (var pdel = blockEnd; pdel > blockStart; pdel--) {
    if (pdel < blockParagraphs.length) {
      var delP = blockParagraphs[pdel];
      if (delP && delP.GetClassType() === "paragraph" && delP.Delete) delP.Delete();
    }
  }
  for (var rt = 0; rt < bs.regionTables.length; rt++) {
    var tIdx = bs.regionTables[rt];
    if (tIdx < docTables.length) {
      var delTbl = docTables[tIdx];
      if (delTbl && delTbl.Delete) delTbl.Delete();
    }
  }
  if (blockStart < blockParagraphs.length) {
    var startP = blockParagraphs[blockStart];
    if (startP) {
      var blockSdt = Api.CreateBlockLvlSdt();
      blockSdt.SetTag(bs.tag);
      var pInit = Api.CreateParagraph();
      pInit.AddText(bs.initText);
      blockSdt.AddElement(pInit);
      if (bs.keepAnchor) {
        // The anchor is the author's section heading: keep it and put the field under it.
        var blockPos = startP.GetPosInParent ? startP.GetPosInParent() : -1;
        if (blockPos >= 0 && doc.AddElement) doc.AddElement(blockPos + 1, blockSdt);
      } else if (startP.ReplaceByElement) {
        startP.ReplaceByElement(blockSdt);
      }
    }
  }
}

// 3. Table-cell scalars: one inline slot per cell, optionally clearing the
// merged range's extra cells first.
for (var ci = 0; ci < cfg.tableCellScalars.length; ci++) {
  var cs = cfg.tableCellScalars[ci];
  if (cs.tblIdx >= docTables.length) continue;
  var cTbl = docTables[cs.tblIdx];
  var cRowsCount = cTbl.GetRowsCount ? cTbl.GetRowsCount() : 0;
  if (cs.rowIdx >= cRowsCount) continue;
  var cRow = cTbl.GetRow(cs.rowIdx);
  if (!cRow) continue;
  var cellsCount = cRow.GetCellsCount ? cRow.GetCellsCount() : 0;
  if (cs.cellEndIdx !== null && cs.cellEndIdx !== undefined) {
    for (var c = cs.cellIdx + 1; c <= cs.cellEndIdx; c++) {
      if (c < cellsCount) {
        var extraCell = cRow.GetCell(c);
        if (extraCell && extraCell !== cRow.GetCell(cs.cellIdx)) {
          extraCell.GetContent().RemoveAllElements();
        }
      }
    }
  }
  if (cs.cellIdx < cellsCount) {
    var targetCell = cRow.GetCell(cs.cellIdx);
    if (targetCell && typeof cs.paragraphIndex === "number") {
      var cellParagraph = targetCell.GetContent().GetElement(cs.paragraphIndex);
      if (!cellParagraph || cellParagraph.GetClassType() !== "paragraph") {
        throw new Error("MISSING_CELL_PARAGRAPH:" + cs.tag);
      }
      tagParagraphInline(cellParagraph, cs.tag);
    } else if (targetCell) tagTableCellInline(targetCell, cs.tag);
  }
}

// 4. Paragraph scalars: a lone slot tags inline; several slots (or any cell
// index) mean a tab-built grid and the tabular walk owns the cuts.
for (var psI = 0; psI < cfg.paragraphScalars.length; psI++) {
  var ps = cfg.paragraphScalars[psI];
  var pTarget = ps.targetKind === "body"
    ? bodyElements[ps.targetIndex]
    : (ps.targetIndex < allDocParagraphs.length ? allDocParagraphs[ps.targetIndex] : null);
  if (!pTarget) continue;
  if (ps.mode === "tabular") {
    tagParagraphTabular(pTarget, ps.cellSlots);
  } else {
    tagParagraphInline(pTarget, ps.tag);
  }
}

// 5. Removals: authored scaffolding the slots do not cover.
for (var rT = 0; rT < cfg.removeTables.length; rT++) {
  var rmTblIdx = cfg.removeTables[rT];
  if (rmTblIdx < docTables.length) {
    var rmTbl = docTables[rmTblIdx];
    if (rmTbl && rmTbl.Delete) {
      rmTbl.Delete();
      noteDeletedBodyIndex(bodyElements.indexOf(rmTbl));
    }
  }
}

for (var rP = 0; rP < cfg.removeParagraphs.length; rP++) {
  var rmPIdx = cfg.removeParagraphs[rP];
  if (rmPIdx < allDocParagraphs.length) {
    var rmP = allDocParagraphs[rmPIdx];
    if (rmP && rmP.Delete) {
      rmP.Delete();
      noteDeletedBodyIndex(bodyElements.indexOf(rmP));
    }
  }
}

for (var rB = 0; rB < cfg.removeBody.length; rB++) {
  var rmBIdx = cfg.removeBody[rB];
  if (rmBIdx < bodyElements.length) {
    var rmEl = bodyElements[rmBIdx];
    if (rmEl && rmEl.Delete) {
      rmEl.Delete();
      noteDeletedBodyIndex(rmBIdx);
    }
  }
}

for (var cB = 0; cB < cfg.continuationBody.length; cB++) {
  var contIdx = cfg.continuationBody[cB];
  if (contIdx < bodyElements.length) {
    var contEl = bodyElements[contIdx];
    // Guarded to paragraphs, and tolerant of an element a block-region
    // replacement already detached: either way the overflow text is gone.
    if (contEl && contEl.GetClassType && contEl.GetClassType() === "paragraph") {
      try {
        contEl.Delete();
        noteDeletedBodyIndex(contIdx);
      } catch (_e) {}
    }
  }
}

for (var paddingDelete = 0; paddingDelete < boundaryPadding.length; paddingDelete++) {
  var boundaryEntry = boundaryPadding[paddingDelete];
  if (deletedBodyIndices.indexOf(boundaryEntry.bodyIndex) >= 0) continue;
  var precedingDeletes = 0;
  for (var deletedIndex = 0; deletedIndex < deletedBodyIndices.length; deletedIndex++) {
    if (deletedBodyIndices[deletedIndex] < boundaryEntry.bodyIndex) precedingDeletes++;
  }
  var expectedPosition = boundaryEntry.bodyIndex - precedingDeletes;
  if (!boundaryEntry.element || typeof boundaryEntry.element.GetPosInParent !== "function"
    || boundaryEntry.element.GetPosInParent() !== expectedPosition) {
    throw new Error("BOUNDARY_PADDING_POSITION_MISMATCH: refusing to remove a paragraph whose original body position cannot be verified.");
  }
  var currentPadding = doc.GetElement(expectedPosition);
  if (!currentPadding || currentPadding.GetClassType() !== "paragraph"
    || String(currentPadding.GetText() || "").trim()
    || currentPadding.GetAllDrawingObjects().length > 0) {
    throw new Error("BOUNDARY_PADDING_CONTENT_MISMATCH: refusing to remove content or artwork at the expected padding position.");
  }
  doc.RemoveElement(expectedPosition);
}
builderJS.SaveFile("docx", cfg.outputPath);
builderJS.CloseFile();
