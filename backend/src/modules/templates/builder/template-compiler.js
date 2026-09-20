"use strict";

const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const { promisify } = require("util");
const AdmZip = require("adm-zip");
const { AppError } = require("../../../shared/utils/AppError");
const { tableBlockIndex, paragraphBlockIndex } = require("./html-parse");
const { isSyntheticTableBlockId } = require("../docx/tabular");

const execFileAsync = promisify(execFile);
const DOCBUILDER_PATH = process.env.DOCBUILDER_PATH || "/usr/bin/onlyoffice-documentbuilder";
const LIB_DIR = process.env.DOCBUILDER_LIB_DIR || "/opt/onlyoffice/documentbuilder";

/**
 * The rows a table loop owns: its prototype row plus the author's example rows
 * under it. Bounded by the next loop in the same table or the authored rowSpan,
 * so a table holding two matrices (program outcomes / course outcomes) trims
 * each half without eating the other. A null end means "to the last row".
 */
function loopRowBounds(rawLoops) {
  return rawLoops.map((loop) => {
    const startRow = Number.isInteger(loop?.source?.templateRowIndex)
      ? loop.source.templateRowIndex
      : null;
    if (startRow === null) return null;
    const rowSpan = Number(loop.source.rowSpan) || 0;
    let endExclusive = rowSpan > 0 ? startRow + rowSpan : null;
    for (const other of rawLoops) {
      if (other === loop || !Number.isInteger(other?.source?.templateRowIndex)) continue;
      if (other.source.tableBlockId !== loop.source.tableBlockId) continue;
      if (other.source.templateRowIndex <= startRow) continue;
      endExclusive = Math.min(endExclusive ?? other.source.templateRowIndex, other.source.templateRowIndex);
    }
    return { startRow, endExclusive };
  });
}

/**
 * Builds the slot manifest from classification metadata.
 */
function buildSlotManifest(classification) {
  const scalars = [];
  const loops = [];

  const rawVars = Array.isArray(classification?.variables) ? classification.variables : [];
  for (const v of rawVars) {
    if (!v?.name) continue;
    const isRegion =
      Array.isArray(v.source?.replacedParagraphs) ||
      (Array.isArray(v.source?.regionTables) && v.source.regionTables.length > 0);
    const isBlock = Boolean(
      (v.source?.endBlockId && v.source.endBlockId !== v.source.blockId) ||
      (Array.isArray(v.source?.replacedParagraphs) && v.source.replacedParagraphs.length > 0) ||
      (Array.isArray(v.source?.regionTables) && v.source.regionTables.length > 0) ||
      (v.richText && String(v.source?.blockId).startsWith("p_") && !v.source?.rowIndex)
    );
    const tag = isBlock ? `s__block_${v.name}` : `s__${v.name}`;
    scalars.push({
      name: v.name,
      tag,
      type: isBlock ? "blockText" : "inlineText",
      richText: Boolean(v.richText),
      locked: Boolean(v.locked),
      // A region's blockId is the section heading the author wrote to anchor it
      // (see the replaceableRegions contract), so the heading stays and the
      // placeholder goes below it.
      keepAnchor: isRegion,
      source: v.source,
    });
  }

  const rawLoops = Array.isArray(classification?.loops) ? classification.loops : [];
  const bounds = loopRowBounds(rawLoops);
  for (let i = 0; i < rawLoops.length; i += 1) {
    const l = rawLoops[i];
    if (!l?.name) continue;
    loops.push({
      name: l.name,
      tag: `s__loop_${l.name}`,
      type: "tableLoop",
      source: l.source,
      rowBounds: bounds[i],
      fields: (l.fields || []).map((f) => ({
        name: f.name,
        cellIndex: f.cellIndex,
        locked: Boolean(f.locked),
        richText: Boolean(f.richText),
      })),
    });
  }

  return {
    version: 1,
    slots: {
      scalars,
      loops,
    },
    removeBlocks: classification.removeBlocks || [],
    removeBodyIndices: classification.removeBodyIndices || [],
  };
}

/**
 * Generates the Document Builder script that compiles unmarked DOCX into a semantic-slot tagged DOCX.
 */
function buildCompilerScript(sourcePath, outputPath, manifest) {
  const lines = [];

  lines.push(`builder.OpenFile(${JSON.stringify(sourcePath)});`);
  lines.push(`var doc = Api.GetDocument();`);
  lines.push(`var totalElements = doc.GetElementsCount();`);
  lines.push(`var bodyElements = [];`);
  lines.push(`var allDocParagraphs = [];`);
  lines.push(`var docTables = [];`);
  lines.push(`for (var i = 0; i < totalElements; i++) {`);
  lines.push(`  var el = doc.GetElement(i);`);
  lines.push(`  bodyElements[i] = el;`);
  lines.push(`  var ct = el.GetClassType ? el.GetClassType() : "";`);
  lines.push(`  if (ct === "paragraph") {`);
  lines.push(`    var t = el.GetText ? el.GetText() : "";`);
  lines.push(`    if (t.trim().length > 0) allDocParagraphs.push(el);`);
  lines.push(`  } else if (ct === "table") {`);
  lines.push(`    docTables.push(el);`);
  lines.push(`  }`);
  lines.push(`}`);

  // Helper functions
  lines.push(`
function tagParagraphInline(p, tagName) {
  if (!p) return;
  var rCount = p.GetElementsCount ? p.GetElementsCount() : 0;
  if (rCount === 0) {
    var sdt = Api.CreateInlineLvlSdt();
    sdt.SetTag(tagName);
    var run = Api.CreateRun();
    run.AddText("{{" + tagName + "}}");
    sdt.AddElement(run);
    p.AddElement(sdt);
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
  if (refRun && refRun.GetTextPr) valRun.SetTextPr(refRun.GetTextPr());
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
  if (textPr) run.SetTextPr(textPr);
  run.AddText("{{" + tagName + "}}");
  sdt.AddElement(run);
  p.RemoveAllElements();
  p.AddElement(sdt);
}

function tagParagraphTabular(p, cellSlots) {
  if (!p || !cellSlots || !cellSlots.length) return;
  var TAB_CHAR = String.fromCharCode(9);
  var rCount = p.GetElementsCount ? p.GetElementsCount() : 0;
  var walked = [];
  var raw = "";
  var offsets = [];
  for (var i = 0; i < rCount; i++) {
    var el = p.GetElement(i);
    var t = String(el.GetText ? el.GetText({ TabSymbol: TAB_CHAR }) : "");
    offsets.push(raw.length);
    raw += t;
    walked.push({ el: el, text: t, start: offsets[i], end: offsets[i] + t.length });
  }

  var cells = [];
  var start = 0;
  for (var k = 0; k <= raw.length; k++) {
    if (k !== raw.length && raw.charAt(k) !== TAB_CHAR) continue;
    var seg = raw.substring(start, k);
    if (seg.trim() !== "") {
      var segStart = start;
      var segEnd = k;
      var runIndices = [];
      for (var r = 0; r < walked.length; r++) {
        var rStart = offsets[r];
        var rEnd = rStart + walked[r].text.length;
        if (rEnd > segStart && rStart < segEnd) {
          runIndices.push(r);
        }
      }
      cells.push({ cellIndex: cells.length, text: seg, start: segStart, end: segEnd, runIndices: runIndices });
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

  var rebuilt = [];
  var processedCells = {};

  for (var r = 0; r < walked.length; r++) {
    var w = walked[r];
    var targetCell = null;
    for (var c = 0; c < cells.length; c++) {
      if (cells[c].runIndices.indexOf(r) >= 0) {
        targetCell = cells[c];
        break;
      }
    }

    if (!targetCell || !slotMap[targetCell.cellIndex]) {
      rebuilt.push(w.el);
    } else {
      var cIdx = targetCell.cellIndex;
      if (!processedCells[cIdx]) {
        processedCells[cIdx] = true;
        var slot = slotMap[cIdx];
        var refRun = walked[targetCell.runIndices[0]].el;
        var textPr = (refRun && refRun.GetTextPr) ? refRun.GetTextPr() : null;

        var colonIdx = targetCell.text.indexOf(":");
        if (colonIdx >= 0 && colonIdx < targetCell.text.length - 1 && colonIdx < 5) {
          var prefixRun = Api.CreateRun();
          if (textPr) prefixRun.SetTextPr(textPr);
          prefixRun.AddText(targetCell.text.slice(0, colonIdx + 1) + " ");
          rebuilt.push(prefixRun);
        }

        var sdt = Api.CreateInlineLvlSdt();
        sdt.SetTag(slot.tag);
        var valRun = Api.CreateRun();
        if (textPr) valRun.SetTextPr(textPr);
        valRun.AddText("{{" + slot.tag + "}}");
        sdt.AddElement(valRun);
        rebuilt.push(sdt);
      }
    }
  }

  p.RemoveAllElements();
  for (var b = 0; b < rebuilt.length; b++) {
    p.AddElement(rebuilt[b]);
  }
}
`);

  // 1. Tag Table Loops
  // Descending by row: a loop trims the author rows under its prototype row, and
  // that would shift every loop below it in the same table.
  const orderedLoops = [...manifest.slots.loops].sort((a, b) => {
    const aRow = a.rowBounds?.startRow ?? -1;
    const bRow = b.rowBounds?.startRow ?? -1;
    return bRow - aRow;
  });
  for (const loop of orderedLoops) {
    const tblIdx = tableBlockIndex(loop.source?.tableBlockId ?? 0);
    const rowBounds = loop.rowBounds;
    if (!rowBounds) continue;
    const startRow = rowBounds.startRow;
    const dropFrom = Number.isInteger(rowBounds.endExclusive)
      ? rowBounds.endExclusive - 1
      : null;
    const fieldCells = (loop.fields || [])
      .map((f) => f.cellIndex)
      .filter((c) => Number.isInteger(c));
    lines.push(`
(function() {
  if (${tblIdx} >= docTables.length) return;
  var tbl = docTables[${tblIdx}];
  var rowsCount = tbl.GetRowsCount ? tbl.GetRowsCount() : 0;
  var lastDrop = ${dropFrom === null ? "rowsCount - 1" : `Math.min(${dropFrom}, rowsCount - 1)`};
  for (var rr = lastDrop; rr > ${startRow}; rr--) {
    var dropRow = tbl.GetRow(rr);
    var dropCell = dropRow ? dropRow.GetCell(0) : null;
    if (dropCell && dropCell.RemoveRow) dropCell.RemoveRow();
  }

  var protoRow = tbl.GetRow(${startRow});
  if (!protoRow) return;
  var fieldCells = ${JSON.stringify(fieldCells)};
  for (var fc = 0; fc < fieldCells.length; fc++) {
    var dataCell = protoRow.GetCell(fieldCells[fc]);
    var host = clearCellToFirstParagraph(dataCell);
    if (host) host.RemoveAllElements();
  }

  var markerCell = protoRow.GetCell(0);
  var markerHost = clearCellToFirstParagraph(markerCell);
  if (!markerHost) {
    markerHost = Api.CreateParagraph();
    if (markerCell) markerCell.AddElement(markerHost);
  }
  if (markerHost) {
    var loopSdt = Api.CreateInlineLvlSdt();
    loopSdt.SetTag(${JSON.stringify(loop.tag)});
    markerHost.AddElement(loopSdt);
  }
})();
`);
  }

  // 2. Tag Scalars
  // Separate into block vs inline scalars
  const blockScalars = manifest.slots.scalars.filter((s) => s.type === "blockText");
  const inlineScalars = manifest.slots.scalars.filter((s) => s.type === "inlineText");

  // Sort block scalars descending by start paragraph index so earlier deletions do not shift indices
  blockScalars.sort((a, b) => {
    const aIdx = paragraphBlockIndex(a.source?.blockId ?? 0);
    const bIdx = paragraphBlockIndex(b.source?.blockId ?? 0);
    return bIdx - aIdx;
  });

  for (const scalar of blockScalars) {
    const startIdx = paragraphBlockIndex(scalar.source?.blockId ?? 0);
    const endIdx = scalar.source?.endBlockId ? paragraphBlockIndex(scalar.source.endBlockId) : startIdx;
    const regionTables = (Array.isArray(scalar.source?.regionTables) ? scalar.source.regionTables : [])
      .map(tableBlockIndex)
      .sort((a, b) => b - a);

    const placeSdt = scalar.keepAnchor
      ? `// The anchor is the author's section heading: keep it and put the field under it.
      var blockPos = startP.GetPosInParent ? startP.GetPosInParent() : -1;
      if (blockPos >= 0 && doc.AddElement) doc.AddElement(blockPos + 1, blockSdt);`
      : `if (startP.ReplaceByElement) startP.ReplaceByElement(blockSdt);`;

    lines.push(`
(function() {
  // Delete intermediate paragraphs backwards
  for (var pdel = ${endIdx}; pdel > ${startIdx}; pdel--) {
    if (pdel < allDocParagraphs.length) {
      var delP = allDocParagraphs[pdel];
      if (delP && delP.Delete) delP.Delete();
    }
  }
  // Delete associated region tables backwards
  ${JSON.stringify(regionTables)}.forEach(function(tIdx) {
    if (tIdx < docTables.length) {
      var delTbl = docTables[tIdx];
      if (delTbl && delTbl.Delete) delTbl.Delete();
    }
  });
  // Place the Block SDT
  if (${startIdx} < allDocParagraphs.length) {
    var startP = allDocParagraphs[${startIdx}];
    if (startP) {
      var blockSdt = Api.CreateBlockLvlSdt();
      blockSdt.SetTag(${JSON.stringify(scalar.tag)});
      var pInit = Api.CreateParagraph();
      pInit.AddText(${JSON.stringify("{{" + scalar.name + "}}")});
      blockSdt.AddElement(pInit);
      ${placeSdt}
    }
  }
})();
`);
  }

  // Tag inline scalars (table cells and paragraphs)
  const tableCellScalars = [];
  const paragraphScalarsByTarget = new Map();

  for (const scalar of inlineScalars) {
    const isSynthetic = isSyntheticTableBlockId(scalar.source?.blockId || scalar.source?.tableBlockId);
    const isTableCell = !isSynthetic && Boolean(
      (scalar.source?.blockId && String(scalar.source.blockId).startsWith("tbl_")) ||
      (scalar.source?.tableBlockId && String(scalar.source.tableBlockId).startsWith("tbl_")) ||
      (!isSynthetic && Number.isInteger(scalar.source?.rowIndex) && !Number.isInteger(scalar.source?.bodyIndex))
    );

    if (isTableCell) {
      tableCellScalars.push(scalar);
    } else {
      const targetKey = Number.isInteger(scalar.source?.bodyIndex)
        ? `body_${scalar.source.bodyIndex}`
        : `block_${paragraphBlockIndex(scalar.source?.blockId ?? 0)}`;
      if (!paragraphScalarsByTarget.has(targetKey)) {
        paragraphScalarsByTarget.set(targetKey, []);
      }
      paragraphScalarsByTarget.get(targetKey).push(scalar);
    }
  }

  for (const scalar of tableCellScalars) {
    const tblIdx = tableBlockIndex(scalar.source?.blockId || scalar.source?.tableBlockId || 0);
    const rowIdx = scalar.source?.rowIndex ?? 0;
    const cellIdx = scalar.source?.cellIndex ?? 0;
    const cellEndIdx = scalar.source?.cellEndIndex;
    lines.push(`
(function() {
  if (${tblIdx} < docTables.length) {
    var tbl = docTables[${tblIdx}];
    var rowsCount = tbl.GetRowsCount ? tbl.GetRowsCount() : 0;
    if (${rowIdx} < rowsCount) {
      var row = tbl.GetRow(${rowIdx});
      if (row) {
        var cellsCount = row.GetCellsCount ? row.GetCellsCount() : 0;
        ${
          Number.isInteger(cellEndIdx) && cellEndIdx > cellIdx
            ? `for (var c = ${cellIdx + 1}; c <= ${cellEndIdx}; c++) {
          if (c < cellsCount) {
            var extraCell = row.GetCell(c);
            if (extraCell && extraCell !== row.GetCell(${cellIdx})) {
              extraCell.GetContent().RemoveAllElements();
            }
          }
        }`
            : ""
        }
        if (${cellIdx} < cellsCount) {
          var targetCell = row.GetCell(${cellIdx});
          if (targetCell) {
            tagTableCellInline(targetCell, ${JSON.stringify(scalar.tag)});
          }
        }
      }
    }
  }
})();
`);
  }

  for (const [targetKey, group] of paragraphScalarsByTarget.entries()) {
    const isTabular = group.length > 1 || group.some((s) => Number.isInteger(s.source?.cellIndex));
    const targetExpr = targetKey.startsWith("body_")
      ? `bodyElements[${targetKey.replace("body_", "")}]`
      : `(${targetKey.replace("block_", "")} < allDocParagraphs.length ? allDocParagraphs[${targetKey.replace("block_", "")}] : null)`;

    if (isTabular) {
      const cellSlots = group.map((s) => ({
        cellIndex: Number.isInteger(s.source?.cellIndex) ? s.source.cellIndex : 0,
        tag: s.tag,
      }));
      lines.push(`
(function() {
  var p = ${targetExpr};
  if (p) tagParagraphTabular(p, ${JSON.stringify(cellSlots)});
})();
`);
    } else {
      lines.push(`
(function() {
  var p = ${targetExpr};
  if (p) tagParagraphInline(p, ${JSON.stringify(group[0].tag)});
})();
`);
    }
  }

  // 3. Process Removals (removeBlocks and removeBodyIndices)
  const removeTableIndices = (manifest.removeBlocks || [])
    .filter((id) => String(id).startsWith("tbl_"))
    .map(tableBlockIndex)
    .sort((a, b) => b - a);

  const removeParagraphIndices = (manifest.removeBlocks || [])
    .filter((id) => String(id).startsWith("p_"))
    .map(paragraphBlockIndex)
    .sort((a, b) => b - a);

  const removeBodyIndices = [...(manifest.removeBodyIndices || [])]
    .filter(Number.isInteger)
    .sort((a, b) => b - a);

  if (removeTableIndices.length > 0) {
    lines.push(`
(function() {
  ${JSON.stringify(removeTableIndices)}.forEach(function(tIdx) {
    if (tIdx < docTables.length) {
      var tbl = docTables[tIdx];
      if (tbl && tbl.Delete) tbl.Delete();
    }
  });
})();
`);
  }

  if (removeParagraphIndices.length > 0) {
    lines.push(`
(function() {
  ${JSON.stringify(removeParagraphIndices)}.forEach(function(pIdx) {
    if (pIdx < allDocParagraphs.length) {
      var p = allDocParagraphs[pIdx];
      if (p && p.Delete) p.Delete();
    }
  });
})();
`);
  }

  if (removeBodyIndices.length > 0) {
    lines.push(`
(function() {
  ${JSON.stringify(removeBodyIndices)}.forEach(function(bIdx) {
    if (bIdx < bodyElements.length) {
      var el = bodyElements[bIdx];
      if (el && el.Delete) el.Delete();
    }
  });
})();
`);
  }

  lines.push(`builder.SaveFile("docx", ${JSON.stringify(outputPath)});`);
  lines.push(`builder.CloseFile();`);

  return lines.join("\n");
}

/**
 * Builds the verification script to confirm all expected tags exist in the compiled DOCX.
 */
function buildVerificationScript(compiledPath, expectedTags) {
  return `
builder.OpenFile(${JSON.stringify(compiledPath)});
var doc = Api.GetDocument();
var missing = [];
var expected = ${JSON.stringify(expectedTags)};
for (var i = 0; i < expected.length; i++) {
  var tag = expected[i];
  var found = doc.GetContentControlsByTag(tag);
  if (!found || found.length === 0) {
    missing.push(tag);
  }
}
console.log("VERIFY_RESULT:" + JSON.stringify({ missing: missing, foundCount: expected.length - missing.length }));
builder.CloseFile();
`;
}

/**
 * Compiles an unmarked DOCX template into a semantic-slot tagged DOCX template.
 *
 * @param {string} sourcePath - Absolute path to original unmarked DOCX.
 * @param {string} outputPath - Absolute path where compiled DOCX will be written.
 * @param {Object} classification - Structure classification containing variables, loops, removeBlocks.
 * @returns {Promise<{ compiledPath: string, manifest: Object }>}
 */
async function compileTemplateDocument(sourcePath, outputPath, classification) {
  if (!sourcePath) {
    throw new AppError("No source path provided for template compilation.", 400);
  }

  const manifest = buildSlotManifest(classification);
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "template-compile-"));
  const compileScriptPath = path.join(tempDir, "compile.docbuilder");
  const verifyScriptPath = path.join(tempDir, "verify.docbuilder");

  try {
    // 1. Build and run compilation script
    const compileScript = buildCompilerScript(sourcePath, outputPath, manifest);
    await fs.writeFile(compileScriptPath, compileScript, "utf8");

    await execFileAsync(DOCBUILDER_PATH, [compileScriptPath], {
      env: { ...process.env, LD_LIBRARY_PATH: LIB_DIR },
      maxBuffer: 50 * 1024 * 1024,
    });

    // 2. Embed slot manifest in customXml/syllabus-slots.json
    try {
      const zip = new AdmZip(outputPath);
      zip.addFile(
        "customXml/syllabus-slots.json",
        Buffer.from(JSON.stringify(manifest, null, 2), "utf8")
      );
      zip.writeZip();
    } catch (zipErr) {
      console.warn("[compileTemplateDocument] Warning: Failed to embed customXml:", zipErr.message);
    }

    // 3. Verification pass: reopen compiled DOCX in Document Builder
    const expectedTags = [
      ...manifest.slots.scalars.map((s) => s.tag),
      ...manifest.slots.loops.map((l) => l.tag),
    ];

    const verifyScript = buildVerificationScript(outputPath, expectedTags);
    await fs.writeFile(verifyScriptPath, verifyScript, "utf8");

    const { stdout } = await execFileAsync(DOCBUILDER_PATH, [verifyScriptPath], {
      env: { ...process.env, LD_LIBRARY_PATH: LIB_DIR },
      maxBuffer: 50 * 1024 * 1024,
    });

    const match = String(stdout).match(/VERIFY_RESULT:(\{.*\})/);
    if (!match) {
      throw new AppError("Template verification failed: no output from Document Builder.", 500);
    }

    const verifyResult = JSON.parse(match[1]);
    if (verifyResult.missing && verifyResult.missing.length > 0) {
      throw new AppError(
        `Template compilation failed verification. Missing tags: ${verifyResult.missing.join(", ")}`,
        422
      );
    }

    return {
      compiledPath: outputPath,
      manifest,
    };
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

module.exports = {
  compileTemplateDocument,
  buildSlotManifest,
  buildCompilerScript,
  buildVerificationScript,
};
