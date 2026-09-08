const { execFile } = require("child_process");
const { promisify } = require("util");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const { AppError } = require("../../../shared/utils/AppError");
const { getDocxDefaultFont } = require("../../../shared/utils/docx-font");

const execFileAsync = promisify(execFile);
const DOCBUILDER_PATH = process.env.DOCBUILDER_PATH || "/usr/bin/onlyoffice-documentbuilder";
const LIB_DIR = process.env.DOCBUILDER_LIB_DIR || "/opt/onlyoffice/documentbuilder";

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
  let superscript = false;
  let subscript = false;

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
        runs.push({ text: decodedText, bold, italic, underline, strikeout, superscript, subscript });
      }
    } else if (tagName) {
      const tag = tagName.toLowerCase();
      const closing = Boolean(isClose);
      if (tag === "b" || tag === "strong") bold = !closing;
      else if (tag === "i" || tag === "em") italic = !closing;
      else if (tag === "u") underline = !closing;
      else if (tag === "s" || tag === "strike") strikeout = !closing;
      else if (tag === "sup") { superscript = !closing; if (superscript) subscript = false; }
      else if (tag === "sub") { subscript = !closing; if (subscript) superscript = false; }
      else if (tag === "br") runs.push({ text: "\n" });
    }
  }

  return runs.length > 0 ? runs : [{ text: "" }];
}

/**
 * Table columns are narrow, so body-list indents (left = level*720 + 1440)
 * render as heavy over-indentation inside cells. The template's own in-cell
 * lists use a compact model (numId 45: left = level*720, hanging 360) —
 * number sits at (level-1)*720 + 360 twips. Rewrite paragraph indents to
 * that model, in place.
 */
function scaleIndentsForTableCells(blocks) {
  for (const blk of blocks) {
    if (!blk || typeof blk !== "object" || !blk.indentLeft) continue;
    const level = Math.max(1, Math.round((blk.indentLeft - 1440) / 720) + 1);
    blk.indentLeft = level * 720;
    blk.hangIndent = 360;
  }
  return blocks;
}

/**
 * Parses HTML block structures (paragraphs, lists, tables) into an array of
 * paragraph run lists.
 */
function parseHtmlToParagraphs(html) {
  if (Array.isArray(html)) {
    if (html.length === 0) return [{ runs: [{ text: "" }], indentLeft: 0 }];
    // Extract column keys from row objects and build a visual table
    const allKeys = Array.from(
      new Set(
        html.flatMap((row) =>
          row && typeof row === "object"
            ? Object.keys(row).filter((k) => !k.startsWith("show_") && k !== "row_type" && k !== "id")
            : []
        )
      )
    );
    if (allKeys.length > 0) {
      const formatHeader = (k) =>
        k
          .replace(/([a-z])([A-Z])/g, "$1 $2")
          .replace(/[_\-]+/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase());
      let tableHtml = "<table><thead><tr>";
      for (const k of allKeys) {
        tableHtml += `<th><strong>${formatHeader(k)}</strong></th>`;
      }
      tableHtml += "</tr></thead><tbody>";
      for (const row of html) {
        tableHtml += "<tr>";
        for (const k of allKeys) {
          const cellVal = row && typeof row === "object" ? String(row[k] ?? "") : "";
          tableHtml += `<td>${cellVal || "&nbsp;"}</td>`;
        }
        tableHtml += "</tr>";
      }
      tableHtml += "</tbody></table>";
      return parseHtmlToParagraphs(tableHtml);
    }
    const runs = html.map((item) => ({ runs: [{ text: String(item ?? "") }], indentLeft: 0 }));
    return runs.length > 0 ? runs : [{ runs: [{ text: "" }], indentLeft: 0 }];
  }
  if (!html || typeof html !== "string") return [{ runs: [{ text: "" }], indentLeft: 0 }];
  const clean = String(html).replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");

  // Synthetic manual numbering ("1. ", "2.1 " typed as text) mirrors the
  // template's native numbering (numId 101): level 0 = left 1440, hanging 360,
  // deeper levels step 720 twips (1440/2160/2880/...). With hang 360 the
  // number sits at left-360: level 1 → margin+54pt, wrap margin+72pt.
  const SYNTHETIC_HANG = 360;
  const SYNTHETIC_BASE = 1440; // level 1 left = 1440 like numId 101 ilvl 0
  function syntheticIndentForText(t) {
    const s = String(t || "").trimStart();
    const m = s.match(/^(\d+(?:\.\d+)*\.?)\s/);
    if (m) {
      const prefix = m[1];
      const levels = prefix.split(".").filter(Boolean).length;
      if (levels >= 1 && levels <= 6) {
        return { indentLeft: (levels - 1) * 720 + SYNTHETIC_BASE, hangIndent: SYNTHETIC_HANG };
      }
    }
    if (/^[•◦▪–✓]\s/.test(s)) return { indentLeft: SYNTHETIC_BASE, hangIndent: SYNTHETIC_HANG };
    return null;
  }

  const hasBlockTags = /<\/?(p|h[1-6]|li|div|blockquote|pre|tr|table|ul|ol)\b/i.test(clean);
  if (!hasBlockTags) {
    // <br> is a line break even without block tags: without this, an editor
    // payload of "<br>"-joined lines renders as ONE paragraph where every
    // line after the first shares the first line's (zero) indent — no hang.
    return clean
      .split(/<br\s*\/?>/i)
      .flatMap((seg) => seg.split(/\r?\n/))
      .map((line) => {
        const runs = parseHtmlToRuns(line);
        const text = runs.map((r) => r.text || "").join("");
        const synth = syntheticIndentForText(text);
        return synth
          ? { runs, indentLeft: synth.indentLeft, hangIndent: synth.hangIndent }
          : { runs, indentLeft: 0 };
      });
  }

  const blocks = [];
  const listStack = [];
  let currentBlock = null;
  let liPendingPrefix = null;
  let liPendingIndent = 0;
  let liPendingHang = 0;
  let activeHeading = false;

  let bold = false;
  let italic = false;
  let underline = false;
  let strikeout = false;
  let superscript = false;
  let subscript = false;

  function getOrderedPrefix(depth, style) {
    if (style === "decimal") {
      const top = listStack[depth] || listStack[listStack.length - 1];
      return `${top ? top.counter : 1}. `;
    }
    if (style === "alpha-lower") {
      const top = listStack[depth] || listStack[listStack.length - 1];
      const num = top ? top.counter : 1;
      return `${String.fromCharCode(96 + ((num - 1) % 26 + 1))}. `;
    }
    if (style === "alpha-upper") {
      const top = listStack[depth] || listStack[listStack.length - 1];
      const num = top ? top.counter : 1;
      return `${String.fromCharCode(64 + ((num - 1) % 26 + 1))}. `;
    }
    if (style === "roman-lower") {
      const top = listStack[depth] || listStack[listStack.length - 1];
      const num = top ? top.counter : 1;
      const romans = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];
      return `${romans[(num - 1) % romans.length] || num}. `;
    }
    if (style === "roman-upper") {
      const top = listStack[depth] || listStack[listStack.length - 1];
      const num = top ? top.counter : 1;
      const romans = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
      return `${romans[(num - 1) % romans.length] || num}. `;
    }
    // Default: Outline hierarchical numbering (1., 1.1, 1.1.1)
    const nums = [];
    for (let i = 0; i <= depth && i < listStack.length; i++) {
      nums.push(listStack[i].counter || 1);
    }
    return `${nums.join(".")}. `;
  }

  function getUnorderedPrefix(depth, style) {
    if (style === "circle") return "◦ ";
    if (style === "square") return "▪ ";
    if (style === "dash") return "– ";
    if (style === "check") return "✓ ";
    if (depth % 3 === 1) return "◦ ";
    if (depth % 3 === 2) return "▪ ";
    return "• ";
  }

  function parseStyleTextAlign(attrStr) {
    if (!attrStr) return undefined;
    const m = String(attrStr).match(/text-align:\s*([a-z]+)/i);
    if (m) {
      const v = m[1].toLowerCase();
      if (["center", "right", "left", "justify"].includes(v)) {
        return v === "justify" ? "both" : v;
      }
    }
    const mAlign = String(attrStr).match(/\balign=["']([a-z]+)["']/i);
    if (mAlign) {
      const v = mAlign[1].toLowerCase();
      if (["center", "right", "left", "justify"].includes(v)) {
        return v === "justify" ? "both" : v;
      }
    }
    return undefined;
  }

  function parseStyleIndent(attrStr) {
    if (!attrStr) return 0;
    const m = String(attrStr).match(/padding-left:\s*(\d+(?:\.\d+)?)px/i) || String(attrStr).match(/margin-left:\s*(\d+(?:\.\d+)?)px/i);
    if (m) {
      const px = parseFloat(m[1]);
      return Math.min(8, Math.max(0, Math.round(px / 20)));
    }
    return 0;
  }

  function parseListStyle(attrStr) {
    if (!attrStr) return undefined;
    const mAttr = String(attrStr).match(/data-list-style=["']([^"']+)["']/i);
    if (mAttr) return mAttr[1];
    const mClass = String(attrStr).match(/list-style-([a-z0-9-]+)/i);
    if (mClass) return mClass[1];
    return undefined;
  }

  function flushBlock() {
    if (currentBlock) {
      if (liPendingPrefix) {
        if (currentBlock.runs.length > 0) {
          currentBlock.runs[0].text = liPendingPrefix + (currentBlock.runs[0].text || "");
        } else {
          currentBlock.runs.push({ text: liPendingPrefix.trimEnd(), bold, italic, underline, strikeout, superscript, subscript });
        }
        currentBlock.indentLeft = liPendingIndent;
        currentBlock.hangIndent = liPendingHang;
        liPendingPrefix = null;
      }
      if (activeHeading) {
        for (const r of currentBlock.runs) r.bold = true;
      }
      if (currentBlock.runs.length > 0) {
        blocks.push(currentBlock);
      } else {
        blocks.push({ runs: [{ text: "" }], indentLeft: currentBlock.indentLeft || 0, ...(currentBlock.jc ? { jc: currentBlock.jc } : {}) });
      }
      currentBlock = null;
    } else if (liPendingPrefix) {
      blocks.push({
        runs: [{ text: liPendingPrefix.trimEnd(), bold, italic, underline, strikeout, superscript, subscript }],
        indentLeft: liPendingIndent,
        hangIndent: liPendingHang,
      });
      liPendingPrefix = null;
    }
  }

  // Pre-extract tables into blocks
  const tablePlaceholders = [];
  const tableProcessed = clean.replace(/<table[\s\S]*?<\/table>/gi, (tblHtml) => {
    const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let trM;
    const rows = [];
    while ((trM = trRegex.exec(tblHtml)) !== null) {
      const tdRegex = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
      let tdM;
      const cells = [];
      while ((tdM = tdRegex.exec(trM[1])) !== null) {
        const cellRuns = parseHtmlToRuns(tdM[1]).filter((r) => (r.text || "") !== "");
        cells.push(cellRuns.length ? cellRuns : [{ text: "" }]);
      }
      if (cells.length) rows.push(cells);
    }

    let nCols = 0;
    for (const r of rows) {
      if (r.length > nCols) nCols = r.length;
    }

    const colgroupMatch = tblHtml.match(/<colgroup[^>]*>([\s\S]*?)<\/colgroup>/i);
    const explicitWidths = new Array(nCols).fill(null);
    let explicitCount = 0;
    let totalExplicit = 0;

    if (colgroupMatch) {
      const colRegex = /<col\b([^>]*)>/gi;
      let colM;
      let colIdx = 0;
      while ((colM = colRegex.exec(colgroupMatch[1])) !== null && colIdx < nCols) {
        const attrs = colM[1];
        const hasOnlyMinWidth = /min-width/i.test(attrs) && !/(?:^|[;\s"'])width:\s*[0-9.]+/i.test(attrs);
        const styleWidthM = attrs.match(/(?:^|[;\s"'])width:\s*([0-9.]+)(px|%|pt)?/i);
        const widthAttrM = attrs.match(/\bwidth=["']([0-9.]+)(px|%|pt)?["']/i);
        if (!hasOnlyMinWidth && styleWidthM) {
          const w = parseFloat(styleWidthM[1]);
          if (!isNaN(w) && w > 0) {
            explicitWidths[colIdx] = w;
            explicitCount++;
            totalExplicit += w;
          }
        } else if (widthAttrM) {
          const w = parseFloat(widthAttrM[1]);
          if (!isNaN(w) && w > 0) {
            explicitWidths[colIdx] = w;
            explicitCount++;
            totalExplicit += w;
          }
        }
        colIdx++;
      }
    }

    // Also check first row td/th if no colgroup
    if (explicitCount === 0) {
      const firstTrMatch = tblHtml.match(/<tr[^>]*>([\s\S]*?)<\/tr>/i);
      if (firstTrMatch) {
        const tdAttrRegex = /<t[dh]\b([^>]*)>/gi;
        let tdM;
        let cIdx = 0;
        while ((tdM = tdAttrRegex.exec(firstTrMatch[1])) !== null && cIdx < nCols) {
          const attrs = tdM[1];
          const colwidthM = attrs.match(/colwidth=["']([0-9,]+)["']/i);
          const hasOnlyMinWidth = /min-width/i.test(attrs) && !/(?:^|[;\s"'])width:\s*[0-9.]+/i.test(attrs);
          const styleWidthM = attrs.match(/(?:^|[;\s"'])width:\s*([0-9.]+)(px|%|pt)?/i);
          const widthAttrM = attrs.match(/\bwidth=["']([0-9.]+)(px|%|pt)?["']/i);
          if (colwidthM) {
            const w = parseFloat(colwidthM[1].split(",")[0]);
            if (!isNaN(w) && w > 0) {
              explicitWidths[cIdx] = w;
              explicitCount++;
              totalExplicit += w;
            }
          } else if (!hasOnlyMinWidth && styleWidthM) {
            const w = parseFloat(styleWidthM[1]);
            if (!isNaN(w) && w > 0) {
              explicitWidths[cIdx] = w;
              explicitCount++;
              totalExplicit += w;
            }
          } else if (widthAttrM) {
            const w = parseFloat(widthAttrM[1]);
            if (!isNaN(w) && w > 0) {
              explicitWidths[cIdx] = w;
              explicitCount++;
              totalExplicit += w;
            }
          }
          cIdx++;
        }
      }
    }

    let colPercentages = [];
    if (nCols > 0) {
      if (explicitCount === 0) {
        const equalPct = Math.floor(100 / nCols);
        for (let c = 0; c < nCols; c++) {
          colPercentages.push(c === nCols - 1 ? 100 - equalPct * (nCols - 1) : equalPct);
        }
      } else if (explicitCount === nCols) {
        colPercentages = explicitWidths.map((w) => Math.round((w / totalExplicit) * 100));
        const sumPct = colPercentages.reduce((a, b) => a + b, 0);
        if (sumPct !== 100 && colPercentages.length > 0) {
          colPercentages[colPercentages.length - 1] += 100 - sumPct;
        }
      } else {
        // Partially resized table in TipTap:
        // When a user resizes some columns in TipTap, unconstrained columns receive
        // the remaining flex width across the ~700px editor container.
        const unconstrainedCount = nCols - explicitCount;
        const baseEditorWidth = Math.max(700, totalExplicit + unconstrainedCount * 150);
        const remainingWidth = Math.max(unconstrainedCount * 80, baseEditorWidth - totalExplicit);
        const flexColWidth = remainingWidth / unconstrainedCount;
        const finalWidths = explicitWidths.map((w) => (w !== null ? w : flexColWidth));
        const totalW = finalWidths.reduce((sum, w) => sum + w, 0);
        colPercentages = finalWidths.map((w) => Math.round((w / totalW) * 100));
        const sumPct = colPercentages.reduce((a, b) => a + b, 0);
        if (sumPct !== 100 && colPercentages.length > 0) {
          colPercentages[colPercentages.length - 1] += 100 - sumPct;
        }
      }
    }

    const placeholder = `__TBL_PH_${tablePlaceholders.length}__`;
    tablePlaceholders.push({ type: "table", rows, colPercentages });
    return `<p>${placeholder}</p>`;
  });

  const tokenRegex = /<(\/)?([a-zA-Z0-9]+)(\s+[^>]*)?>|([^<]+)/g;
  let match;

  while ((match = tokenRegex.exec(tableProcessed)) !== null) {
    const [, isClose, tagName, attrs, text] = match;

    if (text) {
      const decodedText = text
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, "\"")
        .replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, " ");

      if (!decodedText) continue;

      const tblMatch = decodedText.match(/__TBL_PH_(\d+)__/);
      if (tblMatch) {
        flushBlock();
        const tblObj = tablePlaceholders[parseInt(tblMatch[1], 10)];
        if (tblObj) blocks.push(tblObj);
        continue;
      }

      if (!currentBlock) {
        currentBlock = {
          runs: [],
          indentLeft: liPendingPrefix ? liPendingIndent : (listStack.length > 0 ? listStack.length * 360 : 0),
        };
      }

      if (liPendingPrefix) {
        currentBlock.runs.push({
          text: liPendingPrefix + decodedText,
          bold, italic, underline, strikeout, superscript, subscript,
        });
        currentBlock.indentLeft = liPendingIndent;
        currentBlock.hangIndent = liPendingHang;
        liPendingPrefix = null;
      } else {
        currentBlock.runs.push({
          text: decodedText,
          bold, italic, underline, strikeout, superscript, subscript,
        });
      }
      continue;
    }

    if (!tagName) continue;
    const tag = tagName.toLowerCase();
    const closing = Boolean(isClose);

    if (tag === "ul" || tag === "ol") {
      flushBlock();
      if (closing) {
        listStack.pop();
      } else {
        const isOrdered = tag === "ol";
        const style = parseListStyle(attrs) || (isOrdered ? "outline" : "disc");
        listStack.push({ isOrdered, style, counter: 0 });
      }
      continue;
    }

    if (tag === "li") {
      flushBlock();
      if (!closing && listStack.length > 0) {
        const depth = listStack.length - 1;
        const currentList = listStack[depth];
        currentList.counter = (currentList.counter || 0) + 1;
        liPendingPrefix = currentList.isOrdered
          ? getOrderedPrefix(depth, currentList.style)
          : getUnorderedPrefix(depth, currentList.style);
        // Native numbering model: level 1 left = 1440, deeper steps 720,
        // hang 360 — matches syntheticIndentForText.
        liPendingIndent = depth * 720 + 1440;
        liPendingHang = 360;
      }
      continue;
    }

    if (tag === "center") {
      flushBlock();
      currentBlock = { runs: [], indentLeft: 0, jc: "center" };
      continue;
    }

    if (tag === "p" || tag === "div" || /^h[1-6]$/.test(tag) || tag === "blockquote" || tag === "pre") {
      if (closing) {
        flushBlock();
        activeHeading = false;
      } else {
        if (!liPendingPrefix) {
          flushBlock();
        }
        activeHeading = /^h[1-6]$/.test(tag);
        const pIndentLevel = parseStyleIndent(attrs);
        const pIndent = pIndentLevel > 0
          ? pIndentLevel * 360
          : (liPendingPrefix ? liPendingIndent : (listStack.length > 0 ? listStack.length * 360 : 0));
        const pJc = parseStyleTextAlign(attrs);
        currentBlock = { runs: [], indentLeft: pIndent, ...(pJc ? { jc: pJc } : {}) };
      }
      continue;
    }

    if (tag === "br") {
      flushBlock();
      currentBlock = { runs: [], indentLeft: listStack.length > 0 ? listStack.length * 360 : 0 };
      continue;
    }

    // Inline marks
    if (tag === "b" || tag === "strong") bold = !closing;
    else if (tag === "i" || tag === "em") italic = !closing;
    else if (tag === "u") underline = !closing;
    else if (tag === "s" || tag === "strike") strikeout = !closing;
    else if (tag === "sup") { superscript = !closing; if (superscript) subscript = false; }
    else if (tag === "sub") { subscript = !closing; if (subscript) superscript = false; }
  }

  flushBlock();
  for (const blk of blocks) {
    if (!blk.type && Array.isArray(blk.runs) && (!blk.indentLeft || blk.indentLeft === 0)) {
      const t = blk.runs.map((r) => r.text || "").join("");
      const synth = syntheticIndentForText(t);
      if (synth) {
        blk.indentLeft = synth.indentLeft;
        blk.hangIndent = synth.hangIndent;
      }
    }
  }
  return blocks.length ? blocks : [{ runs: [{ text: "" }], indentLeft: 0 }];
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
      const cellRuns = parseHtmlToRuns(cellInner).filter((r) => (r.text || "").trim() !== "");
      cells.push(cellRuns.length ? cellRuns : [{ text: "" }]);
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
    removeParagraphIndices = [],
    regionVariables = [],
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
// Table snapshot: capture table OBJECTS and their preceding paragraph once, before any insertion shifts
// element positions. Index-based lookups after paragraph-variable table
// inserts resolve to the WRONG tables (signatures landed in rubrics).
var __docTables = [];
var __docTablePrecedingP = [];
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
  }
}
function findTableByIndex(doc, targetIdx) {
  return targetIdx >= 0 && targetIdx < __docTables.length ? __docTables[targetIdx] : null;
}

function findParagraphByIndex(doc, targetIdx) {
  if (targetIdx >= 0 && targetIdx < allDocParagraphs.length) {
    return allDocParagraphs[targetIdx];
  }
  return null;
}
function findParagraphBeforeTable(doc, targetTableIdx) {
  return targetTableIdx >= 0 && targetTableIdx < __docTablePrecedingP.length ? __docTablePrecedingP[targetTableIdx] : null;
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
      var rowEl = tbl.GetRow(r);
      if (!rowEl) continue;
      var cellEl = rowEl.GetCell(c);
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
    try { if (targetP.GetJc && targetP.GetJc() === "both" && runs.length === 1 && runs[0].text && /^\d+\.|^\u2022/.test(runs[0].text.trim())) targetP.SetJc("left"); } catch(e) {}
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
              var iRow = inner.GetRow(ir);
              if (!iRow) continue;
              var iCell = iRow.GetCell(ic);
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
  // Clear spanned extra cells BEFORE the main write: when cells are merged
  // (gridSpan) GetCell(n) can resolve to the same physical cell and would
  // otherwise wipe the freshly written value.
  ${Number.isInteger(cellEndIndex) && cellEndIndex > cellIndex ? `
  for (var c = ${cellIndex + 1}; c <= ${cellEndIndex}; c++) {
    var extraCell = row.GetCell(c);
    if (extraCell && extraCell !== row.GetCell(${cellIndex})) {
      setCellContent(extraCell, [[{ text: "" }]], ${JSON.stringify(defaultFontFamily)});
    }
  }
  ` : ""}
  var cell = row.GetCell(${cellIndex});
  if (cell) {
    setCellContent(cell, ${JSON.stringify(paragraphs)}, ${JSON.stringify(defaultFontFamily)});
  }
})();
`);
  }

  // 2. Table Loops Population
  // Group table loops by tableIndex so split matrix tables (PO + CO) are processed sequentially in-place
  const tableLoopsByIndex = new Map();
  for (const loop of tableLoops) {
    if (!tableLoopsByIndex.has(loop.tableIndex)) {
      tableLoopsByIndex.set(loop.tableIndex, []);
    }
    tableLoopsByIndex.get(loop.tableIndex).push(loop);
  }

  for (const [tblIdx, loopsOnTable] of tableLoopsByIndex.entries()) {
    loopsOnTable.sort((a, b) => (a.startRowIndex || 0) - (b.startRowIndex || 0));
    const segmentsJson = JSON.stringify(
      loopsOnTable.map((l) => ({
        origStart: l.startRowIndex,
        origSpan: l.rowSpan || 0,
        rows: l.rows,
        protectedCols: l.protectedColIndices || [],
        labelRegions: l.labelRegions || [],
      })),
    );

    lines.push(`
(function() {
  var tbl = findTableByIndex(oDocument, ${tblIdx});
  if (!tbl) return;

  function removeRowAt(r) {
    var row = tbl.GetRow(r);
    if (!row) return;
    for (var c = 0; c < row.GetCellsCount(); c++) {
      var cell = row.GetCell(c);
      if (cell && cell.RemoveRow) {
        try { cell.RemoveRow(); return; } catch (e) {}
      }
    }
  }

  var segments = ${segmentsJson};
  var writeCursor = segments.length > 0 ? segments[0].origStart : 0;

  for (var s = 0; s < segments.length; s++) {
    var seg = segments[s];
    var rowPayloads = seg.rows || [];
    var protectedCols = seg.protectedCols || [];
    var labelRegions = seg.labelRegions || [];

    function isMergedContinuation(r, c) {
      for (var i = 0; i < labelRegions.length; i++) {
        var g = labelRegions[i];
        if (c === g.col && r > g.rowStart && r <= g.rowEnd) return true;
      }
      return false;
    }

    var protoRow = tbl.GetRow(writeCursor);
    var startForThisSeg = writeCursor;
    var origSpan;
    if (seg.origSpan > 0) {
      origSpan = (s === segments.length - 1)
        ? Math.max(seg.origSpan, tbl.GetRowsCount() - startForThisSeg)
        : seg.origSpan;
    } else if (s < segments.length - 1) {
      origSpan = Math.max(0, segments[s + 1].origStart - seg.origStart);
    } else {
      origSpan = Math.max(0, tbl.GetRowsCount() - startForThisSeg);
    }

    // 1. Write payload rows in-place into [startForThisSeg, startForThisSeg + rowPayloads.length)
    for (var rIdx = 0; rIdx < rowPayloads.length; rIdx++) {
      var rowInfo = rowPayloads[rIdx];
      var absRow = startForThisSeg + rIdx;
      var targetRow = tbl.GetRow(absRow);
      if (!targetRow) {
        var prevRow = absRow > 0 ? tbl.GetRow(absRow - 1) : null;
        var anchorCell = prevRow && prevRow.GetCell ? prevRow.GetCell(0) : undefined;
        if (!anchorCell) {
          var lastIdx = tbl.GetRowsCount() - 1;
          var lastRow = tbl.GetRow(lastIdx >= 0 ? lastIdx : 0);
          anchorCell = lastRow && lastRow.GetCell ? lastRow.GetCell(0) : undefined;
        }
        targetRow = tbl.AddRow(anchorCell, false);
        if (!targetRow) break;
      }

      if (rowInfo && rowInfo.cells) {
        for (var c = 0; c < rowInfo.cells.length; c++) {
          var cellData = rowInfo.cells[c];
          var isProtected = false;
          for (var pc = 0; pc < protectedCols.length; pc++) {
            if (protectedCols[pc] === cellData.colIdx) { isProtected = true; break; }
          }
          if (isProtected) continue;
          if (isMergedContinuation(absRow, cellData.colIdx)) continue;
          var cell = targetRow.GetCell(cellData.colIdx);
          if (cell && cellData.paragraphs) {
            setCellContent(cell, cellData.paragraphs, ${JSON.stringify(defaultFontFamily)}, { forceLeftAlignment: true });
          }
        }
      }
    }

    // 2. If payload has fewer rows than original template span, delete the excess rows in this segment backwards from the bottom
    if (origSpan > rowPayloads.length) {
      for (var r = startForThisSeg + origSpan - 1; r >= startForThisSeg + rowPayloads.length; r--) {
        removeRowAt(r);
      }
    }

    // 3. Advance writeCursor for the next segment
    writeCursor = startForThisSeg + rowPayloads.length;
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
var _removePIndices = ${JSON.stringify(removeParagraphIndices)};
if (_removePIndices.length > 0) {
  var sortedPRemove = _removePIndices.slice().sort(function(a,b){return b-a;});
  for (var pi = 0; pi < sortedPRemove.length; pi++) {
    var pIdxToRem = sortedPRemove[pi];
    var pToRem = findParagraphByIndex(oDocument, pIdxToRem);
    if (pToRem) {
      try {
        if (pToRem.Delete) pToRem.Delete();
        else if (pToRem.RemoveAllElements) pToRem.RemoveAllElements();
      } catch(ePDel) {}
    }
  }
}
`);

    // 3. Region replacement (e.g. course_assessment_measures): delete the
  // region's rubric tables + free paragraphs, then insert the variable's rich
  // content (any mix of paragraphs and tables) right after the anchor heading.
  // Helpers are emitted unconditionally: paragraph-range variables containing
  // <table> blocks use them too.
  {
    lines.push(`
function findAbsIndexOfParagraphByText(doc, markerText) {
  for (var i = 0; i < doc.GetElementsCount(); i++) {
    var el = doc.GetElement(i);
    if (el.GetClassType && el.GetClassType() === "paragraph") {
      var t = "";
      try { t = el.GetText ? el.GetText() : ""; } catch(eMT) {}
      if (t === markerText) return i;
    }
  }
  return -1;
}

function buildRichTable(rowsData, fontFamily, colPercentages) {
  var nRows = rowsData.length;
  var nCols = 0;
  for (var r0 = 0; r0 < nRows; r0++) { if (rowsData[r0].length > nCols) nCols = rowsData[r0].length; }
  if (nRows <= 0 || nCols <= 0) return null;
  var tbl = Api.CreateTable(nCols, nRows); /* docbuilder 8.2: (cols, rows) */
  try { tbl.SetWidth("percent", 100); } catch(eW1) {}
  ["Top", "Left", "Bottom", "Right", "InsideH", "InsideV"].forEach(function(side) {
    try { tbl["SetTableBorder" + side]("single", 4, 0, 0, 0, 0); } catch(eB1) {}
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
  for (var r1 = 0; r1 < nRows; r1++) {
    for (var c1 = 0; c1 < nCols; c1++) {
      var rowEl = tbl.GetRow(r1); if (!rowEl) continue;
      var cellEl = rowEl.GetCell(c1); if (!cellEl) continue;
      try { cellEl.SetWidth("twips", colWidthsTwips[c1]); } catch(eW2) {}
      var pEl = cellEl.GetContent().GetElement(0); if (!pEl) continue;
      try { pEl.RemoveAllElements(); } catch(eP1) {}
      var cellVal2 = (rowsData[r1] && rowsData[r1][c1]) || "";
      var cellRuns2 = Object.prototype.toString.call(cellVal2) === "[object Array]" ? cellVal2 : [{ text: String(cellVal2) }];
      for (var cr2 = 0; cr2 < cellRuns2.length; cr2++) {
        var cv2 = cellRuns2[cr2] || {};
        if (!cv2.text) continue;
        var rn2 = Api.CreateRun();
        if (fontFamily) rn2.SetFontFamily(fontFamily);
        if (cv2.bold) rn2.SetBold(true);
        if (cv2.italic) rn2.SetItalic(true);
        if (cv2.underline) rn2.SetUnderline(true);
        if (cv2.strikeout) rn2.SetStrikeout(true);
        rn2.AddText(cv2.text);
        try { pEl.AddElement(rn2); } catch(eR1) {}
      }
    }
  }
  return tbl;
}
`);
    // 3a. Delete ALL region tables in ONE globally-descending pass: per-region
  // deletion would shift table indices for subsequent regions.
  if (regionVariables.length > 0) {
  const allRegionTableIdx = [...new Set(regionVariables.flatMap((rv) => rv.tableIdx))].sort((a, b) => b - a);
  lines.push(`
(function() {
  var del = ${JSON.stringify(allRegionTableIdx)};
  del.sort(function(a, b) { return b - a; });
  for (var di = 0; di < del.length; di++) {
    var dt = findTableByIndex(oDocument, del[di]);
    if (dt) { try { if (dt.Delete) dt.Delete(); } catch(eD0) {} }
  }
})();
`);

  // 3b. Per region: delete replaced paragraphs (object refs, index-free) and
  // insert the field's content after the anchor heading.
  for (const rv of regionVariables) {
      const cfg = JSON.stringify({
        anchorIdx: rv.anchorIdx,
        deleteIdx: [...new Set(rv.deleteIdx)],
        tableIdx: [...new Set(rv.tableIdx)].sort((a, b) => b - a),
        blocks: rv.blocks,
      });
      lines.push(`
(function() {
  var cfg = ${cfg};
  var anchorP = null;
  if (typeof cfg.anchorIdx === "number" && cfg.anchorIdx >= 0) {
    anchorP = findParagraphByIndex(oDocument, cfg.anchorIdx);
  }
  if (!anchorP && cfg.tableIdx && cfg.tableIdx.length > 0) {
    anchorP = findParagraphBeforeTable(oDocument, cfg.tableIdx[0]);
  }
  if (!anchorP && allDocParagraphs.length > 0) {
    anchorP = allDocParagraphs[0];
  }
  if (!anchorP) return;
  for (var di = 0; di < cfg.deleteIdx.length; di++) {
    if (cfg.deleteIdx[di] === cfg.anchorIdx) continue;
    var dp = findParagraphByIndex(oDocument, cfg.deleteIdx[di]);
    if (dp) { try { if (dp.Delete) dp.Delete(); } catch(eD1) {} }
  }
  var cursor = anchorP;
  for (var bi = 0; bi < cfg.blocks.length; bi++) {
    var blk = cfg.blocks[bi];
    if (blk && blk.type === "table" && blk.rows && blk.rows.length) {
      var markerText = "__RSV_" + ${JSON.stringify(rv.name)} + "_" + bi + "__";
      var markerP = Api.CreateParagraph();
      var mRun = Api.CreateRun();
      mRun.AddText(markerText);
      markerP.AddElement(mRun);
      var insOk = null;
      try { insOk = cursor.InsertParagraph(markerP, "after", true); } catch(eI1) {}
      if (!insOk) break;
      var abs = findAbsIndexOfParagraphByText(oDocument, markerText);
      if (abs >= 0) {
        var newTbl = buildRichTable(blk.rows, ${JSON.stringify(defaultFontFamily)}, blk.colPercentages);
        if (newTbl) {
          try { oDocument.RemoveElement(abs); } catch(eI2) {}
          try { oDocument.AddElement(abs, newTbl); } catch(eI3) {}
          var follower = Api.CreateParagraph();
          try { oDocument.AddElement(abs + 1, follower); } catch(eI4) {}
          cursor = follower;
          continue;
        }
      }
      cursor = insOk;
    } else {
      var fresh = buildFreshParagraph(blk || [{ text: "" }], ${JSON.stringify(defaultFontFamily)}, null, null);
      var inserted = null;
      try { inserted = cursor.InsertParagraph(fresh, "after", true); } catch(eI5) {}
      if (!inserted) break;
      cursor = inserted;
    }
  }
})();
`);
    }
  }
  }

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
    const regionVariables = [];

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

    // Collect paragraph variables (skip region-replacement variables: they are
    // handled by their own pass below and must keep their anchor alive)
    for (const v of structure.variables || []) {
      const userValue = data[v.name] ?? v.defaultValue ?? "";
      if (userValue !== undefined && userValue !== null) {
        const sourceBlockId = v.source?.blockId;
        const sourceEndBlockId = v.source?.endBlockId;
        if (
          sourceBlockId &&
          String(sourceBlockId).startsWith("p_") &&
          !(Array.isArray(v.source?.regionTables) && v.source.regionTables.length > 0)
        ) {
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
        if (
          sourceBlockId &&
          String(sourceBlockId).startsWith("p_") &&
          !(Array.isArray(lf.source?.regionTables) && lf.source.regionTables.length > 0)
        ) {
          paragraphVariables.push({
            paragraphIndex: paragraphBlockIndex(sourceBlockId),
            endParagraphIndex: sourceEndBlockId?.startsWith("p_") ? paragraphBlockIndex(sourceEndBlockId) : undefined,
            paragraphs: scaleIndentsForTableCells(parseHtmlToParagraphs(userValue)),
          });
        }
      }
    }

    // Collect table cell variables (Course Information, Signatures, etc.)
    for (const v of structure.variables || []) {
      const userValue = data[v.name] ?? v.defaultValue ?? "";
      if (userValue !== undefined && userValue !== null) {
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
            paragraphs: scaleIndentsForTableCells(parseHtmlToParagraphs(userValue)),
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
            paragraphs: scaleIndentsForTableCells(parseHtmlToParagraphs(userValue)),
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

      const sourceTableId = loop?.source?.tableBlockId ?? loop?.source?.tableIndex;
      const isNativeTable = sourceTableId && String(sourceTableId).startsWith("tbl_");

      if (!isNativeTable && sourceTableId && String(sourceTableId).startsWith("p_")) {
        const pIdx = paragraphBlockIndex(sourceTableId);
        const endPId = loop?.source?.endBlockId;
        const endPIdx = endPId && String(endPId).startsWith("p_") ? paragraphBlockIndex(endPId) : undefined;
        paragraphVariables.push({
          paragraphIndex: pIdx,
          endParagraphIndex: endPIdx,
          paragraphs: parseHtmlToParagraphs(rowsData),
        });
        continue;
      }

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
            paragraphs: scaleIndentsForTableCells(parseHtmlToParagraphs(rowItem.duration || rowItem.week || "CARE WEEK")),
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
              paragraphs: scaleIndentsForTableCells(parseHtmlToParagraphs(rawCellValue)),
            });
          }
        }

        formattedRows.push({ cells });
      }

      tableLoops.push({
        tableIndex,
        startRowIndex,
        rowSpan: Number(loop.source?.rowSpan) || 0,
        rows: formattedRows,
        removable: Boolean(loop.removable),
        // 4-col label/data matrices (exactly two fields on cols 1 & 3) must protect
        // cols 0 & 2 even when client round-trips dropped protectedColIndices —
        // otherwise writes land in vertically merged label cells and duplicate content.
        protectedColIndices: (() => {
          if (Array.isArray(loop.protectedColIndices) && loop.protectedColIndices.length > 0) {
            return loop.protectedColIndices;
          }
          const flds = fields.filter((f) => Number.isInteger(f.cellIndex));
          const cols = new Set(flds.map((f) => f.cellIndex));
          return flds.length === 2 && cols.has(1) && cols.has(3) ? [0, 2] : [];
        })(),
        labelRegions: Array.isArray(loop.geometry?.labelRegions) ? loop.geometry.labelRegions : [],
      });
    }

    let defaultFontFamily = "Arial";
    try {
      defaultFontFamily = (await getDocxDefaultFont(templatePath)) || "Arial";
    } catch (e) {
      defaultFontFamily = "Arial";
    }

    const removeTableIndices = [];
    // Region-replacement variables own their tables; the generic removal pass
    // must not touch them or its live-recounted indices would shift.
    const regionOwnedTables = new Set();
    for (const v of structure.variables || []) {
      const src = v.source || {};
      if (!Array.isArray(src.regionTables) || src.regionTables.length === 0) continue;
      const anchorIdx = src.blockId && String(src.blockId).startsWith("p_")
        ? paragraphBlockIndex(src.blockId)
        : null;
      const userValue = data[v.name] ?? v.defaultValue ?? "";
      for (const tid of src.regionTables) regionOwnedTables.add(tableBlockIndex(tid));
      regionVariables.push({
        name: v.name,
        anchorIdx,
        deleteIdx: Array.isArray(src.replacedParagraphs)
          ? src.replacedParagraphs.map(paragraphBlockIndex)
          : [],
        tableIdx: src.regionTables.map(tableBlockIndex),
        blocks: parseHtmlToParagraphs(userValue),
      });
    }
    const removeParagraphIndices = [];
    for (const blockId of structure.removeBlocks || []) {
      if (String(blockId).startsWith("tbl_")) {
        const idx = tableBlockIndex(blockId);
        if (!regionOwnedTables.has(idx)) removeTableIndices.push(idx);
      } else if (String(blockId).startsWith("p_")) {
        removeParagraphIndices.push(paragraphBlockIndex(blockId));
      }
    }

    // Defensive: overlapping paragraph-range variables double-render and corrupt
    // snapshot refs (second write hits deleted paragraphs). Keep the first.
    const keptParagraphVariables = [];
    for (const pv of paragraphVariables) {
      const s = pv.paragraphIndex;
      const e = Number.isInteger(pv.endParagraphIndex) ? pv.endParagraphIndex : pv.paragraphIndex;
      const clashes = keptParagraphVariables.some((k) => {
        const ks = k.paragraphIndex;
        const ke = Number.isInteger(k.endParagraphIndex) ? k.endParagraphIndex : k.paragraphIndex;
        return s <= ke && ks <= e;
      });
      if (!clashes) keptParagraphVariables.push(pv);
    }
    paragraphVariables.length = 0;
    paragraphVariables.push(...keptParagraphVariables);

    const script = buildDocbuilderScript(path.resolve(templatePath), outputPath, {
      searchReplacements,
      paragraphVariables,
      tableCellVariables,
      tableLoops,
      removeTableIndices,
      removeParagraphIndices,
      regionVariables,
      defaultFontFamily,
    });

    if (process.env.DEBUG_SCRIPT) { try { require("fs").writeFileSync(process.env.DEBUG_SCRIPT, script); } catch(e) { console.log("DBGFAIL " + e.message); } } /* DEBUG_SCRIPT_COPY */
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
