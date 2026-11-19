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
  return output;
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
  canonicalizeBooksList,
  normalizeRubricTableAlignment,
  ensureTableWrappers,
};
