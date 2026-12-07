"use strict";

// DETERMINISTIC OUTPUT FORMATTING (§51) — canonical reference-cell rendering.
//
// Pure module: no side effects, no server imports, no model calls. All shapes
// below are byte-exact copies of the SELECT-verified baseline in
// syllabus_catalog_prod_clone_20261103 (ITA 315 cmwh9364l0000emsevbuas6vs,
// suggested_additional_references). The canonical item is the campus house
// style: an <li> holding one left-justified <p> with a single <span>.
//
// Every write/insert path funnels through appendBooksToReferences so that a
// formatted cell is changed ONLY by splicing new <li> bytes immediately before
// the books list's </ul>. The invariant is byte-zero side effects elsewhere:
//   after.replace(addedItems, "") === before

const parse5 = require("parse5");
// §54: canonical home of the rubric wrapper pass. The implementation lives in
// a pure shared util so the `templates` and `syllabus` read-time consumers can
// import it without a cross-module barrel edge (eslint-plugin-boundaries).
const { ensureTableWrappers } = require("../../../shared/utils/table-wrappers");

const BOOKS_HEADING =
  '<p style="text-align:justify;margin-top:0pt;margin-bottom:0pt;line-height:1.15"><span><strong>Books</strong></span></p>';
const GROUP_HEADING_OPEN =
  '<p style="text-align:justify;margin-top:0pt;margin-bottom:0pt;line-height:1.15"><span><strong>';
const GROUP_HEADING_CLOSE = "</strong></span></p>";
const GROUP_SPACER =
  '<p style="text-align:justify;margin-top:0pt;margin-bottom:0pt;line-height:1.15"></p>';
const LIST_OPEN =
  '<ul data-list-style="disc" data-list-indent="36" data-list-hanging="18" style="--list-indent:36pt;--list-hanging:18pt">';
const LIST_CLOSE = "</ul>";
const ITEM_OPEN =
  '<li><p style="text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1"><span>';
const ITEM_CLOSE = "</span></p></li>";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function bookItem(citation) {
  return `${ITEM_OPEN}${escapeHtml(citation)}${ITEM_CLOSE}`;
}

function groupHeading(label) {
  return `${GROUP_HEADING_OPEN}${escapeHtml(label)}${GROUP_HEADING_CLOSE}`;
}

function textContent(node) {
  if (!node) return "";
  if (node.nodeName === "#text") return node.value || "";
  return (node.childNodes ?? []).map(textContent).join("");
}

function nodeMatches(node, predicate, acc = []) {
  if (!node) return acc;
  if (predicate(node)) acc.push(node);
  for (const child of node.childNodes ?? []) nodeMatches(child, predicate, acc);
  return acc;
}

/**
 * True only for a cell that already carries the canonical Books heading AND a
 * list following it. The heading is matched loosely on `<strong>Books</strong>`
 * (whitespace tolerant) so older-but-equivalent exports still qualify, but the
 * list position is verified with parse5 (see booksListEndOffset).
 */
function isFormattedReferencesCell(text) {
  if (typeof text !== "string") return false;
  if (!/<strong>\s*books\s*<\/strong>/i.test(text)) return false;
  return booksListEndOffset(text) !== null;
}

/**
 * parse5-backed offset of the Books list's closing tag — the list IMMEDIATELY
 * after the Books heading, never the last list in the cell. Baseline cells
 * carry several category <ul>s (Professional Organizations, Scholarly
 * Databases, …) after the Books list, so "last list" is the wrong target.
 *
 * @returns {number|null} offset of the Books list's `</ul>` start
 */
function booksListEndOffset(text) {
  if (typeof text !== "string" || !text.trim()) return null;
  let fragment;
  try {
    fragment = parse5.parseFragment(text, { sourceCodeLocationInfo: true });
  } catch (_) {
    return null;
  }
  const children = fragment.childNodes ?? [];
  const isHeading = (node) =>
    ["p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "span"].includes(node.tagName ?? "") &&
    /^\s*books\s*$/i.test(textContent(node).replace(/\s+/g, " ").trim()) &&
    nodeMatches(node, (n) => n.tagName === "strong").length > 0;
  let headingIndex = -1;
  for (let i = 0; i < children.length; i += 1) {
    if (isHeading(children[i])) {
      headingIndex = i;
      break;
    }
  }
  if (headingIndex < 0) return null;
  for (let i = headingIndex + 1; i < children.length; i += 1) {
    const node = children[i];
    if (node.tagName !== "ul" && node.tagName !== "ol") continue;
    const endTag = node.sourceCodeLocation?.endTag;
    return typeof endTag?.startOffset === "number" ? endTag.startOffset : null;
  }
  return null;
}

/**
 * The single server-owned writer for reference cells.
 *
 * - empty cell       -> canonical wrapper + items (byte-matches the baseline
 *                       first list body)
 * - formatted cell   -> splice items before the Books list's </ul>; NO other
 *                       byte changes (after.replace(addedItems, "") === before)
 * - plain-text cell  -> wrap existing non-empty lines plus new items into the
 *                       Books list (post-converting model output only)
 * - other HTML cell  -> append a canonical Books block, preserving every
 *                       original byte (no guessing at existing structure)
 */
function appendBooksToReferences(cell, citations = []) {
  const list = Array.isArray(citations) ? citations : [citations];
  const items = list
    .filter((citation) => citation !== null && citation !== undefined && String(citation).trim())
    .map(bookItem)
    .join("");
  const value = cell === null || cell === undefined ? "" : String(cell);
  if (!items) return value;
  if (value.trim() === "") return `${BOOKS_HEADING}\n${LIST_OPEN}${items}${LIST_CLOSE}`;

  const offset = booksListEndOffset(value);
  if (offset !== null) return value.slice(0, offset) + items + value.slice(offset);

  if (!/<[a-z0-9]+[\s>]/i.test(value)) {
    const lines = value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    return `${BOOKS_HEADING}\n${LIST_OPEN}${lines.map(bookItem).join("")}${items}${LIST_CLOSE}`;
  }

  const separator = value.endsWith("\n") ? "" : "\n";
  return `${value}${separator}${BOOKS_HEADING}\n${LIST_OPEN}${items}${LIST_CLOSE}`;
}

function isCategoryHeadingNode(node) {
  const tag = node?.tagName ?? "";
  const isHeadingTag = ["h1", "h2", "h3", "h4", "h5", "h6"].includes(tag);
  const isStyledHeading = ["p", "div", "strong", "span"].includes(tag) &&
    nodeMatches(node, (n) => n.tagName === "strong" || n.tagName === "b").length > 0;
  if (!isHeadingTag && !isStyledHeading) return false;
  return Boolean(textContent(node).replace(/\s+/g, " ").trim());
}

/**
 * parse5-backed scan of `<heading> + <ul>/<ol>` category blocks in a cell.
 * Returns normalized label text and byte offsets for appending to an existing
 * category list or inserting a new category right after the last one.
 */
function findReferenceCategories(text) {
  if (typeof text !== "string" || !text.trim()) return [];
  let fragment;
  try {
    fragment = parse5.parseFragment(text, { sourceCodeLocationInfo: true });
  } catch (_) {
    return [];
  }
  const children = fragment.childNodes ?? [];
  const categories = [];
  for (let i = 0; i < children.length; i += 1) {
    if (!isCategoryHeadingNode(children[i])) continue;
    const normalizedLabel = textContent(children[i]).replace(/\s+/g, " ").trim().toLowerCase();
    for (let j = i + 1; j < children.length; j += 1) {
      const node = children[j];
      if (node.nodeName === "#text" && !(node.value ?? "").trim()) continue;
      if (node.tagName === "ul" || node.tagName === "ol") {
        const endTag = node.sourceCodeLocation?.endTag;
        categories.push({
          normalizedLabel,
          listEndOffset: typeof endTag?.startOffset === "number" ? endTag.startOffset : null,
          listAfterOffset: typeof endTag?.endOffset === "number" ? endTag.endOffset : null,
        });
        i = j;
      }
      break;
    }
  }
  return categories;
}

/**
 * Server-owned writer for structured bibliography group payloads
 * (`[{ label, entries }]`). Extends an existing category's list by normalized
 * label text, or creates the exact ovm_l5_IT4113 heading + list block after
 * Books and after existing categories.
 */
function appendReferenceGroups(cell, groups = []) {
  const normalized = (Array.isArray(groups) ? groups : [])
    .map((group) => {
      const label = String(group?.label ?? "").replace(/\s+/g, " ").trim();
      const rawEntries = Array.isArray(group?.entries) ? group.entries : [];
      const entries = rawEntries
        .filter((entry) => entry !== null && entry !== undefined && String(entry).trim())
        .map((entry) => String(entry).trim());
      return { label, entries, items: entries.map(bookItem).join("") };
    })
    .filter((group) => group.items);
  let value = cell === null || cell === undefined ? "" : String(cell);
  if (!normalized.length) return value;

  if (value.trim() !== "" && !/<[a-z0-9]+[\s>]/i.test(value)) {
    const plainLines = value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    value = appendBooksToReferences("", plainLines);
  }

  for (const { label, entries, items } of normalized) {
    if (!label) {
      value = appendBooksToReferences(value, entries);
      continue;
    }
    const block = `${groupHeading(label)}\n${LIST_OPEN}${items}${LIST_CLOSE}`;
    if (value.trim() === "") {
      value = block;
      continue;
    }
    const categories = findReferenceCategories(value);
    const match = categories.find((category) => category.normalizedLabel === label.toLowerCase());
    if (match && typeof match.listEndOffset === "number") {
      value = value.slice(0, match.listEndOffset) + items + value.slice(match.listEndOffset);
      continue;
    }
    const lastAfter = categories.at(-1)?.listAfterOffset;
    if (typeof lastAfter === "number") {
      value = value.slice(0, lastAfter) + `\n${GROUP_SPACER}\n${block}` + value.slice(lastAfter);
      continue;
    }
    const separator = value.endsWith("\n") ? "" : "\n";
    value = `${value}${separator}${GROUP_SPACER}\n${block}`;
  }
  return value;
}

// Re-render a catalog-built <ul> of bare <li> into the canonical Books shape.
// Used only for cells the server itself rebuilt from verified catalog records.
function canonicalizeBooksList(html) {
  if (typeof html !== "string" || !/<ul\b/i.test(html)) return html;
  let fragment;
  try {
    fragment = parse5.parseFragment(html, { sourceCodeLocationInfo: true });
  } catch (_) {
    return html;
  }
  const lists = (fragment.childNodes ?? []).filter(
    (node) => node.tagName === "ul" || node.tagName === "ol",
  );
  if (lists.length !== 1) return html;
  const citations = (lists[0].childNodes ?? [])
    .filter((node) => node.tagName === "li")
    .map((node) => textContent(node).trim())
    .filter(Boolean);
  if (!citations.length) return html;
  return `${BOOKS_HEADING}\n${LIST_OPEN}${citations.map(bookItem).join("")}${LIST_CLOSE}`;
}

/**
 * §58 — turn a PLAIN-TEXT reference cell (the newline-joined output of
 * updateBibliographyText / canonicalCitation) into the canonical Books shape
 * via the §51 F0 writer. This is the full/chunked-path counterpart of the
 * segment path's canonicalizeBooksList guard: both land on the same byte shape.
 *
 * Deliberately narrow so it cannot corrupt other representations:
 *  - already-canonical cells (any <ul>/<ol>/block markup) are byte-identical,
 *    so the segment path is a zero-diff no-op (idempotent);
 *  - empty/whitespace cells are returned unchanged.
 */
function canonicalizePlainTextReferences(text) {
  if (typeof text !== "string" || !text.trim()) return text;
  if (/<(?:ul|ol|p|h[1-6]|table|div|br)\b/i.test(text)) return text;
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return text;
  return appendBooksToReferences("", lines);
}

/**
 * §60 — canonicalize a WHOLE reference cell regardless of its current shape:
 * plain newline-joined lines, canonical Books HTML, or a mixed/escaped cell.
 * Every citation becomes exactly one canonical <li>; author/title/year/URL
 * bytes inside the line are preserved (HTML entities are decoded by the shared
 * extractor at read time, so catalog-policy resolution sees the same identity).
 * Idempotent: an already-canonical cell is returned byte-identical. Reuses the
 * §51 F0 writer (appendBooksToReferences) as the single renderer.
 */
function canonicalizeWholeReferenceCell(text) {
  if (typeof text !== "string" || !text.trim()) return text;
  if (isFormattedReferencesCell(text)) return text;
  const { citationLinesFromReferenceText } = require("./citation-matching");
  const lines = citationLinesFromReferenceText(text);
  if (!lines.length) return text;
  return appendBooksToReferences("", lines);
}

// ---------------------------------------------------------------------------
// FIX B — deterministic rubric table alignment.
//
// Baseline (SELECT-verified on ITA 315 / IT 4113 course_assessment_measures):
// header cells and purely numeric/score cells carry text-align:center; prose
// descriptor cells keep left/justify. Generated tables used bare <th>/<td>
// with no alignment at all. This normalizer is deliberately narrow: only
// first-row cells and purely numeric/percentage cells are touched, and only
// for fields whose template/baseline confirms a rubric table shape.
// ---------------------------------------------------------------------------

const NUMERIC_CELL = /^[+-]?\d+(?:[.,]\d+)?\s*%?$/;

function setCellCenter(node) {
  const attrs = node.attrs ?? (node.attrs = []);
  const style = attrs.find((attribute) => attribute.name === "style");
  if (!style) {
    attrs.push({ name: "style", value: "text-align:center" });
    return;
  }
  if (/\btext-align\s*:/i.test(style.value)) {
    style.value = style.value.replace(/\btext-align\s*:\s*[^;]+/i, "text-align:center");
  } else {
    style.value = `text-align:center;${style.value}`;
  }
}

// ---------------------------------------------------------------------------
// §57 — rubric TITLE centering (server-owned, write-side only).
//
// Detection rule (deliberately conservative): for each real <table> in a
// rubric-bearing field, look at the IMMEDIATELY-PRECEDING sibling paragraph,
// skipping only whitespace text nodes and HTML comments. That paragraph is a
// rubric title ONLY if ALL of its non-whitespace text sits inside <strong>/
// <b> (the model's observed convention:
//   <p><strong>MIDTERM PROJECT RUBRIC: …</strong></p><table>…).
// Heading-caps alone does NOT qualify — non-bold prose before a table is left
// byte-identical, so arbitrary prose paragraphs are never centered.
//
// The edit touches ONLY the <p> opening tag's `text-align` declaration: other
// declarations and all inner bytes are preserved, an existing `text-align` is
// merged (not overwritten wholesale), and a second pass is a zero-byte no-op.
// Scope is inherited from the choke point's rubric-bearing-field gate; no
// read-time/export parser changes (stored HTML is the single source of truth).
// ---------------------------------------------------------------------------

/** True only when every non-whitespace text node under a <p> is wrapped in <strong>/<b>. */
function isEntirelyBoldParagraph(node) {
  if (!node || node.tagName !== "p") return false;
  const textNodes = nodeMatches(node, (child) => child.nodeName === "#text" && (child.value ?? "").trim());
  if (!textNodes.length) return false;
  return textNodes.every((textNode) => {
    let parent = textNode.parentNode;
    while (parent && parent !== node) {
      if (parent.tagName === "strong" || parent.tagName === "b") return true;
      parent = parent.parentNode;
    }
    return false;
  });
}

/** Add/merge `text-align:center` into an opening tag's style attribute, byte-surgically. */
function centerOpeningTag(openTag) {
  const quotedStyle = openTag.match(/(\bstyle\s*=\s*)(["'])([\s\S]*?)\2/i);
  if (!quotedStyle) {
    // An unquoted style exists but is not matched — do not risk a duplicate attr.
    if (/\bstyle\s*=/i.test(openTag)) return openTag;
    return openTag.replace(/\s*\/?>$/, ' style="text-align:center">');
  }
  let value = quotedStyle[3];
  if (/\btext-align\s*:/i.test(value)) {
    value = value.replace(/\btext-align\s*:\s*[^;]+/i, "text-align:center");
  } else {
    value = value.trim() ? `text-align:center;${value}` : "text-align:center";
  }
  return openTag.slice(0, quotedStyle.index) + quotedStyle[1] + quotedStyle[2] + value + quotedStyle[2] +
    openTag.slice(quotedStyle.index + quotedStyle[0].length);
}

function centerRubricTitleParagraphs(html) {
  let fragment;
  try {
    fragment = parse5.parseFragment(html, { sourceCodeLocationInfo: true });
  } catch (_) {
    return html;
  }
  const tables = nodeMatches(fragment, (node) => node.tagName === "table");
  if (!tables.length) return html;

  const seen = new Set();
  const edits = [];
  for (const table of tables) {
    const siblings = table.parentNode?.childNodes ?? [];
    const index = siblings.indexOf(table);
    if (index < 0) continue;
    let title = null;
    for (let i = index - 1; i >= 0; i -= 1) {
      const sibling = siblings[i];
      if (sibling.nodeName === "#comment") continue;
      if (sibling.nodeName === "#text") {
        if (!(sibling.value ?? "").trim()) continue; // whitespace between title and table
        break; // non-whitespace text: no adjacent title paragraph
      }
      if (isEntirelyBoldParagraph(sibling)) title = sibling;
      break; // first element-like sibling decides (never center arbitrary prose)
    }
    if (!title) continue;
    const startTag = title.sourceCodeLocation?.startTag;
    const start = startTag?.startOffset;
    const end = startTag?.endOffset;
    if (typeof start !== "number" || typeof end !== "number" || seen.has(start)) continue;
    const openTag = html.slice(start, end);
    const centered = centerOpeningTag(openTag);
    if (centered === openTag) continue;
    seen.add(start);
    edits.push({ start, end, text: centered });
  }

  let output = html;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    output = output.slice(0, edit.start) + edit.text + output.slice(edit.end);
  }
  return output;
}

function normalizeRubricTableAlignment(html) {
  if (typeof html !== "string" || !/<table\b/i.test(html)) return html;
  let fragment;
  try {
    fragment = parse5.parseFragment(html, { sourceCodeLocationInfo: true });
  } catch (_) {
    return html;
  }
  const tables = nodeMatches(fragment, (node) => node.tagName === "table");
  if (!tables.length) return html;

  let output = html;
  for (const table of tables.sort((a, b) => (b.sourceCodeLocation?.startOffset ?? 0) - (a.sourceCodeLocation?.startOffset ?? 0))) {
    const loc = table.sourceCodeLocation;
    if (typeof loc?.startOffset !== "number" || typeof loc.endOffset !== "number") continue;
    const before = output.slice(loc.startOffset, loc.endOffset);
    let tableFragment;
    try {
      tableFragment = parse5.parseFragment(before, { sourceCodeLocationInfo: true });
    } catch (_) {
      continue;
    }
    const tableNode = (tableFragment.childNodes ?? []).find((node) => node.tagName === "table");
    if (!tableNode) continue;
    const rows = nodeMatches(tableNode, (node) => node.tagName === "tr");
    const headerRow = rows[0];
    const firstRowCells = headerRow
      ? nodeMatches(headerRow, (node) => node.tagName === "td" || node.tagName === "th")
      : [];
    const numericCells = nodeMatches(tableNode, (node) => node.tagName === "td" || node.tagName === "th")
      .filter((node) => NUMERIC_CELL.test(textContent(node).replace(/\s+/g, " ").trim()));
    const targets = new Set([...firstRowCells, ...numericCells]);
    if (!targets.size) continue;
    for (const cell of targets) setCellCenter(cell);
    // §54 corrigendum: parse5.serialize(node) serializes a node's CHILDREN,
    // not the node itself — for a <table> it returns only <thead>/<tbody>,
    // silently dropping the wrapper (the exact J4 symptom). Re-attach the
    // original opening tag (attributes preserved) and the closing tag.
    const openTag = before.match(/^<table\b[^>]*>/i)?.[0] ?? "<table>";
    const after = openTag + parse5.serialize(tableNode) + "</table>";
    if (after !== before) output = output.slice(0, loc.startOffset) + after + output.slice(loc.endOffset);
  }
  // §57: center the bold title paragraph immediately above each rubric table.
  // Runs after cell alignment so both passes are one idempotent write-side step.
  return centerRubricTitleParagraphs(output);
}

module.exports = {
  BOOKS_HEADING,
  LIST_OPEN,
  LIST_CLOSE,
  ITEM_OPEN,
  ITEM_CLOSE,
  escapeHtml,
  bookItem,
  isFormattedReferencesCell,
  booksListEndOffset,
  appendBooksToReferences,
  appendReferenceGroups,
  groupHeading,
  canonicalizeBooksList,
  canonicalizePlainTextReferences,
  canonicalizeWholeReferenceCell,
  normalizeRubricTableAlignment,
  ensureTableWrappers,
};
