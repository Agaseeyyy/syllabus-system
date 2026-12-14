"use strict";

// Pure HTML→builder-input parsing for the document builder. Node-side only:
// these functions never touch the ONLYOFFICE script API. They convert rich
// HTML values (variables, table cells) and semantic blockIds into the block
// and run lists that buildDocbuilderScript embeds into the generated script.

// §54 read-time normalization: wrap orphan rubric table sections before the
// table pre-extraction below. The builder only emits table blocks for real
// <table>…</table> pairs, so stored wrapper-less drafts otherwise export with
// zero tables. Pure shared util (no cross-module barrel edge).
const { ensureTableWrappers } = require("../../../shared/utils/table-wrappers");
// Manual annotation layer: the key rules are domain data owned by the shared
// package, so the DOCX parser cannot drift from the renderer or the coverage
// reader (" SDG " / DATA-ANNOTATION are the same mark everywhere).
const { normalizeAnnotationMarkKey } = require("@syllabus-system/shared");

const ENTITIES = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": "\"",
  "&#39;": "'",
  "&nbsp;": " ",
};

function decodeEntities(text) {
  return text.replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m]);
}

function readTextStyle(attrs) {
  const style = {};
  const size = String(attrs ?? "").match(/font-size:\s*([\d.]+)(pt|px)/i);
  if (size) style.fontSize = Number(size[1]) * (size[2].toLowerCase() === "px" ? 0.75 : 1);
  const family = decodeEntities(String(attrs ?? "")).match(/font-family:\s*(?:"([^"]+)"|'([^']+)'|([^;"'>]+))/i);
  if (family) style.fontFamily = (family[1] ?? family[2] ?? family[3]).trim();
  const color = String(attrs ?? "").match(/(?:^|[;\s"'])color:\s*(#[a-f0-9]{6}|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\))/i);
  if (color) {
    const rgb = color[1].match(/\d+/g);
    style.color = color[1].startsWith("#") ? color[1] : `#${rgb.map((value) => Math.min(255, Number(value)).toString(16).padStart(2, "0")).join("")}`;
  }
  return style;
}

/**
 * Reads the manual annotation dimension from a start tag. Any slug-shaped key
 * (built-in or PC-configured) is carried on the run; the docbuilder payload
 * map decides which keys actually get a Word highlight colour.
 */
function readAnnotationKey(attrs) {
  const match = String(attrs ?? "").match(/data-annotation\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  return normalizeAnnotationMarkKey(match?.[1] ?? match?.[2] ?? match?.[3]);
}

function readParagraphSpacing(attrs) {
  const spacing = {};
  for (const [css, key] of [["margin-top", "before"], ["margin-bottom", "after"]]) {
    const match = String(attrs ?? "").match(new RegExp(`${css}:\\s*([\\d.]+)(pt|px)`, "i"));
    if (match) spacing[key] = Number(match[1]) * (match[2].toLowerCase() === "px" ? 0.75 : 1) * 20;
  }
  const line = String(attrs ?? "").match(/line-height:\s*([\d.]+)(pt|px)?/i);
  if (line) {
    spacing.lineRule = line[2] ? "exact" : "auto";
    spacing.line = Number(line[1]) * (line[2] ? (line[2].toLowerCase() === "px" ? 15 : 20) : 240);
  }
  return spacing;
}

/**
 * Parses inline HTML tags into formatting runs.
 * Supports <strong>, <b>, <em>, <i>, <u>, <s>, <strike>, <br>, <span[style]>,
 * <span[data-annotation]>, and standard HTML entities.
 * The editor's page-break marker emits a { pageBreak: true } pseudo-run;
 * consumers strip it and request a body-level break (it cannot live in a run).
 *
 * options.annotations === false drops the manual SDG/GAD/AI layer entirely:
 * no annotation key on any run, so the export carries no mark and no styling.
 */
function parseHtmlToRuns(html, options = {}) {
  if (!html || typeof html !== "string") {
    return [{ text: String(html ?? "") }];
  }
  const keepAnnotations = options.annotations !== false;

  const runs = [];
  const tagRegex = /<(\/)?([a-zA-Z0-9]+)[^>]*>|([^<]+)/g;
  let match;
  let bold = false;
  let italic = false;
  let underline = false;
  let strikeout = false;
  let superscript = false;
  let subscript = false;
  let textStyle = {};
  const styleStack = [];
  let annotation = null;
  const annotationStack = [];
  // Open <p>/<div> frames. A paragraph that closes with no content is a
  // blank line (the editor serializes an empty line as <p></p>), so it must
  // still emit its own boundary break at close.
  const blockStack = [];
  function markBlockContent() {
    if (blockStack.length) blockStack[blockStack.length - 1].hadContent = true;
  }

  while ((match = tagRegex.exec(html)) !== null) {
    const [, isClose, tagName, text] = match;
    if (text) {
      const decodedText = decodeEntities(text);
      if (/^[\s]*$/.test(decodedText) && /[\r\n]/.test(decodedText) && blockStack.length === 0) continue;
      if (decodedText) {
        runs.push({ text: decodedText, bold, italic, underline, strikeout, superscript, subscript, ...textStyle,
          ...(annotation ? { annotation } : {}) });
        markBlockContent();
      }
    } else if (tagName) {
      const tag = tagName.toLowerCase();
      const closing = Boolean(isClose);
      if (tag === "span") {
        if (closing) {
          textStyle = styleStack.pop() ?? {};
          annotation = annotationStack.pop() ?? null;
        } else {
          styleStack.push(textStyle);
          textStyle = { ...textStyle, ...readTextStyle(match[0]) };
          annotationStack.push(annotation);
          // Nested marks keep the outermost dimension when the inner span has
          // none; an inner dimension replaces the outer one for its own text.
          if (keepAnnotations) annotation = readAnnotationKey(match[0]) ?? annotation;
        }
      }
      if (tag === "b" || tag === "strong") bold = !closing;
      else if (tag === "i" || tag === "em") italic = !closing;
      else if (tag === "u") underline = !closing;
      else if (tag === "s" || tag === "strike") strikeout = !closing;
      else if (tag === "sup") { superscript = !closing; if (superscript) subscript = false; }
      else if (tag === "sub") { subscript = !closing; if (subscript) superscript = false; }
      else if (tag === "br") { runs.push({ text: "\n" }); markBlockContent(); }
      else if (tag === "p" || tag === "div") {
        // TipTap serializes scalar values wrapped in <p> (lockedFields are
        // edited in the UI): a block start after existing content is a line
        // boundary, emitted as \n — a line break downstream — not stripped
        // markup.
        if (closing) {
          const frame = blockStack.pop();
          if (frame && frame.pageBreak) {
            // The marker frame carries no text of its own: the pseudo-run was
            // emitted at open, so skip the empty-block boundary break.
          } else if (frame && !frame.hadContent && runs.length) runs.push({ text: "\n" });
          // A closed block is content for its wrapper, so the wrapper's own
          // close must not emit another boundary break.
          if (blockStack.length) blockStack[blockStack.length - 1].hadContent = true;
        } else if (tag === "div" && /data-page-break/i.test(match[0])) {
          blockStack.push({ hadContent: true, pageBreak: true });
          if (!runs.length || runs[runs.length - 1].pageBreak !== true) {
            runs.push({ pageBreak: true });
          }
        } else {
          blockStack.push({ hadContent: false });
          if (runs.length && runs[runs.length - 1].text !== "\n") runs.push({ text: "\n" });
        }
      }
    }
  }

  return runs.length > 0 ? runs : [{ text: "" }];
}

/**
 * Table columns are narrow, so semantic lists and typed numeric lists need a
 * compact hanging indent. Keep authored alignment and ordinary indents intact.
 */
function scaleIndentsForTableCells(blocks) {
  for (const blk of blocks) {
    if (!blk) continue;
    const syntheticList = !blk.list && Number(blk.hangIndent) > 0;
    if (!blk.list && !syntheticList) continue;
    if (blk.list?.importedSpacing) continue;
    const sourceLevel = blk.list
      ? Number(blk.list.level) || 0
      : Math.round((Number(blk.indentLeft || 0) - 1440) / 720);
    const level = Math.min(8, Math.max(0, sourceLevel));
    blk.indentLeft = (level + 1) * 180;
    blk.hangIndent = 180;
  }
  return blocks;
}

function readTableSpan(attrs, name) {
  const value = Number(attrs.match(new RegExp(`\\b${name}=["']?(\\d+)`, "i"))?.[1] ?? 1);
  return Number.isInteger(value) ? Math.min(50, Math.max(1, value)) : 1;
}



/**
 * A page break cannot live inside a table cell — neither Word's renderer nor
 * x2t honors w:pageBreakBefore on cell paragraphs or break runs in cells. The
 * only reliable mechanism is a body-level page-break paragraph, so a table
 * whose rows carry the editor's page-break marker is split into multiple
 * tables with a break paragraph between them (seamless: same column widths).
 * The marker's position inside the cell decides the direction: as the FIRST
 * block it breaks before that row (first row ⇒ whole table pushed down); as
 * a LATER block it breaks after that row (last row ⇒ break after the table).
 */
function tableBlocksWithBreaks(rows, spans, colPercentages, breakBefore, breakAfter) {
  const bounds = new Set();
  for (const k of breakBefore || []) {
    if (k >= 0 && k < rows.length) bounds.add(k);
  }
  for (const k of breakAfter || []) {
    if (k >= 0 && k < rows.length) bounds.add(k + 1 <= rows.length ? k + 1 : k);
  }
  for (const boundary of [...bounds]) {
    for (let rowIndex = 0; rowIndex < boundary; rowIndex += 1) {
      if ((spans[rowIndex] ?? []).some((cell) => cell && rowIndex + cell.rowspan > boundary)) {
        bounds.delete(boundary);
        const nextBoundary = (spans[rowIndex] ?? []).reduce(
          (next, cell) => cell && rowIndex + cell.rowspan > boundary
            ? Math.max(next, rowIndex + cell.rowspan)
            : next,
          boundary,
        );
        if (nextBoundary < rows.length) bounds.add(nextBoundary);
      }
    }
  }
  const tableBlock = (start, end) => ({
    type: "table",
    rows: rows.slice(start, end),
    spans: spans.slice(start, end).map((row, offset) =>
      row.map((cell) => cell ? { ...cell, rowspan: Math.min(cell.rowspan, end - start - offset) } : null),
    ),
    colPercentages,
  });
  if (bounds.size === 0) {
    return [tableBlock(0, rows.length)];
  }
  const blocks = [];
  let start = 0;
  for (const b of [...bounds].sort((a, b) => a - b)) {
    if (b === 0) {
      blocks.push({ type: "pageBreak" });
      continue;
    }
    if (b > start) blocks.push(tableBlock(start, b));
    blocks.push({ type: "pageBreak" });
    start = b;
  }
  if (start < rows.length) {
    blocks.push(tableBlock(start, rows.length));
  }
  if (!blocks.some((b) => b.type === "table")) {
    blocks.push(tableBlock(0, rows.length));
  }
  return blocks;
}

/**
 * Reads a column's explicit resize width from a <col>/<td>/<th> attribute
 * string: TipTap writes colwidth on cells, style width, or the width
 * attribute. A min-width-only style is not a resize and must not count, or
 * flex-width inference for the remaining columns is skipped. Returns null
 * when no explicit width is present.
 */
function readExplicitWidth(attrs) {
  const positive = (s) => {
    const w = parseFloat(s);
    return !isNaN(w) && w > 0 ? w : null;
  };
  const colwidthM = attrs.match(/colwidth=["']([0-9,]+)["']/i);
  if (colwidthM) return positive(colwidthM[1].split(",")[0]);
  const hasOnlyMinWidth = /min-width/i.test(attrs) && !/(?:^|[;\s"'])width:\s*[0-9.]+/i.test(attrs);
  const styleWidthM = attrs.match(/(?:^|[;\s"'])width:\s*([0-9.]+)(px|%|pt)?/i);
  if (!hasOnlyMinWidth && styleWidthM) return positive(styleWidthM[1]);
  const widthAttrM = attrs.match(/\bwidth=["']([0-9.]+)(px|%|pt)?["']/i);
  if (widthAttrM) return positive(widthAttrM[1]);
  return null;
}

/**
 * Parses HTML block structures (paragraphs, lists, tables) into an array of
 * paragraph run lists.
 */
function parseHtmlToParagraphs(html, options = {}) {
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
          .replace(/[_-]+/g, " ")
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
      return parseHtmlToParagraphs(tableHtml, options);
    }
    const runs = html.map((item) => ({ runs: [{ text: String(item ?? "") }], indentLeft: 0 }));
    return runs.length > 0 ? runs : [{ runs: [{ text: "" }], indentLeft: 0 }];
  }
  if (!html || typeof html !== "string") return [{ runs: [{ text: "" }], indentLeft: 0 }];
  // Deliberately NOT decodeEntities: decoding &lt;/&gt; pre-tokenize would
  // let escaped markup in the source text become real structure.
  const clean = ensureTableWrappers(String(html)).replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");

  // Synthetic manual numbering ("1. Item", "2.1 Item" typed as text) mirrors the
  // template's native numbering (numId 101): level 0 = left 1440, hanging 360,
  // deeper levels step 720 twips (1440/2160/2880/...). With hang 360 the
  // number sits at left-360: level 1 → margin+54pt, wrap margin+72pt.
  const SYNTHETIC_HANG = 360;
  const SYNTHETIC_BASE = 1440; // level 1 left = 1440 like numId 101 ilvl 0
  function syntheticIndentForText(t) {
    const s = String(t || "").trimStart();
    // Require list punctuation or a multi-level outline marker. A bare number
    // such as "6 Hours" or "4 - Quality Education" is ordinary syllabus text.
    const m = s.match(/^((?:\d+(?:\.\d+)+\.?|\d+[.)]))\s+/);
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
    //
    // Splitting the string cuts any span straddling the break in half:
    // '<span data-annotation="sdg">a<br>b</span>' left the second line with no
    // opening tag, so its mark vanished. Re-open the spans that are still open
    // at each split, the way the <p>-wrapped path keeps them via the stack.
    const lines = [];
    let openSpans = [];
    let buffer = "";
    const flushLine = () => {
      lines.push(openSpans.join("") + buffer);
      for (const match of buffer.matchAll(/<span\b[^>]*>|<\/span\s*>/gi)) {
        if (match[0][1] === "/") openSpans.pop();
        else openSpans.push(match[0]);
      }
      buffer = "";
    };
    for (const token of clean.split(/(<br\s*\/?>)/i)) {
      if (/^<br\s*\/?>$/i.test(token)) {
        flushLine();
        continue;
      }
      for (const piece of token.split(/(\r?\n)/)) {
        if (piece === "\n" || piece === "\r\n") flushLine();
        else buffer += piece;
      }
    }
    flushLine();

    return lines.map((line) => {
      const runs = parseHtmlToRuns(line, options);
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
  let textStyle = {};
  const styleStack = [];
  const keepAnnotations = options.annotations !== false;
  let annotation = null;
  const annotationStack = [];
  let liPendingPrefix = null;
  let liPendingIndent = 0;
  let liPendingHang = 0;
  let liPendingList = null;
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
      if (listStack[i].isOrdered && listStack[i].style === "outline") nums.push(listStack[i].counter || 1);
    }
    return `${nums.join(".")}${listStack[depth]?.trailingDot === false ? "" : "."} `;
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
        currentBlock.list = { ...liPendingList, markerLength: liPendingPrefix.length };
        liPendingList = null;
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
        const { emptyFontSize, emptyFontFamily, ...emptyParagraph } = currentBlock;
        blocks.push({
          ...emptyParagraph,
          runs: [{
            text: "\u00a0",
            ...(Number.isFinite(emptyFontSize) ? { fontSize: emptyFontSize } : {}),
            ...(emptyFontFamily ? { fontFamily: emptyFontFamily } : {}),
          }],
          indentLeft: currentBlock.indentLeft || 0,
        });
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
    const trRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    let trM;
    const rows = [];
    const spans = [];
    // Rows whose cell HTML carries the editor's page-break marker split the
    // table: marker as FIRST block in a cell → break before that row; as a
    // later block → break after it.
    const breakBefore = [];
    const breakAfter = [];
    const occupiedRows = [];
    let maxColumns = 0;
    while ((trM = trRegex.exec(tblHtml)) !== null) {
      const tdRegex = /<t[dh]\b([^>]*)>([\s\S]*?)<\/t[dh]>/gi;
      let tdM;
      const cells = [];
      const rowSpans = [];
      let column = 0;
      let rowBreaksBefore = false;
      let rowBreaksAfter = false;
      while ((tdM = tdRegex.exec(trM[1])) !== null) {
        if (/data-page-break/i.test(tdM[2])) {
          if (/^\s*<div[^>]*data-page-break/i.test(tdM[2])) rowBreaksBefore = true;
          else rowBreaksAfter = true;
        }
        while ((occupiedRows[column] ?? 0) > 0) column += 1;
        const colspan = readTableSpan(tdM[1], "colspan");
        const rowspan = readTableSpan(tdM[1], "rowspan");
        // HTML headers carry semantic emphasis even without an explicit strong
        // element. Keep that meaning in both run and paragraph render paths.
        const cellHtml = /^<th\b/i.test(tdM[0]) ? `<strong>${tdM[2]}</strong>` : tdM[2];
        const cellRuns = parseHtmlToRuns(cellHtml, options).filter((r) => (r.text || "") !== "");
        cells[column] = cellRuns.length ? cellRuns : [{ text: "" }];
        // A descendant paragraph's alignment must not become the cell default.
        const alignMatch = tdM[1].match(/text-align:\s*(left|right|center|justify)/i);
        const align = alignMatch?.[1]?.toLowerCase();
        rowSpans[column] = {
          colspan,
          rowspan,
          paragraphs: scaleIndentsForTableCells(parseHtmlToParagraphs(cellHtml, options)),
          ...(align ? { align: align === "justify" ? "both" : align } : {}),
        };
        for (let offset = 0; offset < colspan; offset += 1) {
          if (rowspan > 1) occupiedRows[column + offset] = Math.max(occupiedRows[column + offset] ?? 0, rowspan);
        }
        column += colspan;
      }
      if (cells.length) {
        if (rowBreaksBefore) breakBefore.push(rows.length);
        else if (rowBreaksAfter) breakAfter.push(rows.length);
        maxColumns = Math.max(maxColumns, column);
        rows.push(cells);
        spans.push(rowSpans);
        for (let index = 0; index < occupiedRows.length; index += 1) {
          if (occupiedRows[index] > 0) occupiedRows[index] -= 1;
        }
      }
    }

    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      for (let column = 0; column < maxColumns; column += 1) {
        rows[rowIndex][column] ??= [{ text: "" }];
        spans[rowIndex][column] ??= null;
      }
    }
    const nCols = maxColumns;

    const colgroupMatch = tblHtml.match(/<colgroup[^>]*>([\s\S]*?)<\/colgroup>/i);
    const explicitWidths = new Array(nCols).fill(null);
    let explicitCount = 0;
    let totalExplicit = 0;

    if (colgroupMatch) {
      const colRegex = /<col\b([^>]*)>/gi;
      let colM;
      let colIdx = 0;
      while ((colM = colRegex.exec(colgroupMatch[1])) !== null && colIdx < nCols) {
        const w = readExplicitWidth(colM[1]);
        if (w !== null) {
          explicitWidths[colIdx] = w;
          explicitCount++;
          totalExplicit += w;
        }
        colIdx++;
      }
    }

    // Also check first row td/th if no colgroup
    if (explicitCount === 0) {
      const firstTrMatch = tblHtml.match(/<tr\b[^>]*>([\s\S]*?)<\/tr>/i);
      if (firstTrMatch) {
        const tdAttrRegex = /<t[dh]\b([^>]*)>/gi;
        let tdM;
        let cIdx = 0;
        while ((tdM = tdAttrRegex.exec(firstTrMatch[1])) !== null && cIdx < nCols) {
          const attrs = tdM[1];
          const colspan = readTableSpan(attrs, "colspan");
          const colwidthMatch = attrs.match(/colwidth=["']([0-9,]+)["']/i);
          const colwidths = colwidthMatch ? colwidthMatch[1].split(",").map(Number) : [];
          const totalWidth = readExplicitWidth(attrs);
          for (let offset = 0; offset < colspan && cIdx + offset < nCols; offset++) {
            const w = colwidths.length === colspan
              ? colwidths[offset]
              : colwidths.length > 0
                ? colwidths[0] / colspan
                : totalWidth === null
                  ? null
                  : totalWidth / colspan;
            if (w !== null && !isNaN(w) && w > 0) {
              explicitWidths[cIdx + offset] = w;
              explicitCount++;
              totalExplicit += w;
            }
          }
          cIdx += colspan;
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
    tablePlaceholders.push(
      tableBlocksWithBreaks(rows, spans, colPercentages, breakBefore, breakAfter)
    );
    return `<p>${placeholder}</p>`;
  });

  const tokenRegex = /<(\/)?([a-zA-Z0-9]+)(\s+[^>]*)?>|([^<]+)/g;
  let match;

  while ((match = tokenRegex.exec(tableProcessed)) !== null) {
    const [, isClose, tagName, attrs, text] = match;

    if (text) {
      const decodedText = decodeEntities(text);

      if (!decodedText) continue;
      if (!currentBlock && !decodedText.trim()) continue;

      const tblMatch = decodedText.match(/__TBL_PH_(\d+)__/);
      if (tblMatch) {
        if (currentBlock?.runs.length === 0) currentBlock = null;
        flushBlock();
        const tblBlocks = tablePlaceholders[parseInt(tblMatch[1], 10)];
        if (tblBlocks) blocks.push(...tblBlocks);
        continue;
      }

      if (!currentBlock) {
        currentBlock = {
          runs: [],
          indentLeft: liPendingPrefix ? liPendingIndent : (listStack.length > 0 ? listStack.length * 360 : 0),
        };
      }

      if (liPendingPrefix) {
        currentBlock.list = { ...liPendingList, markerLength: liPendingPrefix.length };
        liPendingList = null;
        currentBlock.runs.push({
          text: liPendingPrefix + decodedText,
          bold, italic, underline, strikeout, superscript, subscript, ...textStyle,
          ...(annotation ? { annotation } : {}),
        });
        currentBlock.indentLeft = liPendingIndent;
        currentBlock.hangIndent = liPendingHang;
        liPendingPrefix = null;
      } else {
        currentBlock.runs.push({
          text: decodedText,
          bold, italic, underline, strikeout, superscript, subscript, ...textStyle,
          ...(annotation ? { annotation } : {}),
        });
      }
      continue;
    }

    if (!tagName) continue;
    const tag = tagName.toLowerCase();
    const closing = Boolean(isClose);

    // Manual page break from the editor (Tiptap PageBreak node). Emitted as a
    // dedicated block; the script runtime turns it into AddPageBreak().
    if (!closing && (tag === "div" || tag === "br") && /data-page-break/i.test(attrs || "")) {
      flushBlock();
      blocks.push({ type: "pageBreak" });
      continue;
    }

    if (tag === "ul" || tag === "ol") {
      flushBlock();
      if (closing) {
        listStack.pop();
      } else {
        const isOrdered = tag === "ol";
        const style = parseListStyle(attrs) || (isOrdered ? "outline" : "disc");
        const startMatch = String(attrs || "").match(/\bstart=["']?(\d+)/i);
        const indentMatch = String(attrs || "").match(/\bdata-list-indent=["'](-?\d+(?:\.\d+)?)["']/i);
        const hangingMatch = String(attrs || "").match(/\bdata-list-hanging=["'](\d+(?:\.\d+)?)["']/i);
        const importedSpacing = Boolean(indentMatch && Math.abs(Number(indentMatch[1])) <= 2000);
        const parentIndent = listStack.at(-1)?.indentLeft ?? 0;
        const indentLeft = importedSpacing ? parentIndent + Math.round(Number(indentMatch[1]) * 20) : listStack.length * 720 + 1440;
        const hanging = hangingMatch && Number(hangingMatch[1]) <= 2000 ? Math.round(Number(hangingMatch[1]) * 20) : 360;
        const trailingDot = !/\bdata-list-trailing-dot=["']false["']/i.test(String(attrs || ""));
        listStack.push({ isOrdered, style, counter: startMatch ? Number(startMatch[1]) - 1 : 0, indentLeft, hanging, importedSpacing, trailingDot });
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
        liPendingIndent = currentList.indentLeft;
        liPendingHang = currentList.hanging;
        liPendingList = { kind: currentList.isOrdered ? "ordered" : "bullet", level: depth, start: currentList.counter, style: currentList.style, ...(currentList.importedSpacing ? { importedSpacing: true } : {}) };
        if (currentList.isOrdered && currentList.style === "outline") {
          if (currentList.trailingDot === false) liPendingList.trailingDot = false;
          liPendingList.outlineAncestors = listStack.slice(0, depth)
            .filter((list) => list.isOrdered && list.style === "outline")
            .map((list) => list.counter || 1);
        }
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
        const paragraphTextStyle = readTextStyle(attrs);
        currentBlock = {
          runs: [],
          indentLeft: pIndent,
          spacing: readParagraphSpacing(attrs),
          ...(Number.isFinite(paragraphTextStyle.fontSize) ? { emptyFontSize: paragraphTextStyle.fontSize } : {}),
          ...(paragraphTextStyle.fontFamily ? { emptyFontFamily: paragraphTextStyle.fontFamily } : {}),
          ...(pJc ? { jc: pJc } : {}),
        };
      }
      continue;
    }

    if (tag === "br") {
      if (!currentBlock) currentBlock = { runs: [], indentLeft: listStack.length > 0 ? listStack.length * 360 : 0 };
      currentBlock.runs.push({ text: "\n" });
      continue;
    }

    // Inline marks
    if (tag === "span") {
      if (closing) {
        textStyle = styleStack.pop() ?? {};
        annotation = annotationStack.pop() ?? null;
      } else {
        styleStack.push(textStyle);
        textStyle = { ...textStyle, ...readTextStyle(attrs) };
        annotationStack.push(annotation);
        if (keepAnnotations) annotation = readAnnotationKey(attrs) ?? annotation;
      }
    }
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

module.exports = {
  parseHtmlToRuns,
  scaleIndentsForTableCells,
  parseHtmlToParagraphs,
  tableBlockIndex,
  paragraphBlockIndex,
};
