"use strict";

// §98 — deterministic ordered-list formatting for GENERATED topic-outcome cells.
//
// This module is deliberately scoped to values the AI has just produced. It is
// applied at proposal construction on fresh-generation paths only; existing
// drafts and previously saved content are never rewritten by it.
//
// A topic-outcome cell (template role "learning_outcome", e.g. the learning
// plan's `desired_learning_outcomes`) may come back from the model as:
//   - newline-separated plain lines,
//   - <p>/<br>-separated blocks,
//   - a <ul> (bullets) or a partially formatted <ol>,
//   - lines carrying manual "1." / "1)" / "(1)" / "1 -" prefixes.
// Two or more outcomes become ONE canonical <ol><li>…</li></ol>. A single
// outcome stays a paragraph. An already-canonical single <ol> is left alone.

const parse5 = require("parse5");

const LIST_TAGS = new Set(["ul", "ol"]);
const BLOCK_TAGS = new Set([
  "p", "div", "h1", "h2", "h3", "h4", "h5", "h6",
  "blockquote", "section", "article", "header", "footer",
]);
// Manual numbering we strip so the rendered <ol> is not double-numbered.
// Covers: "1.", "1)", "(1)", "1 -", with optional spaces and &nbsp;.
const MANUAL_NUMBER = /^((?:\s|&nbsp;|<[^>]+>)*?)(\(?\d{1,3}\s*(?:[.)]|(?:\s*-\s*))\s*)/u;

const isMeaningful = (node) =>
  node.nodeName !== "#comment" &&
  (node.nodeName !== "#text" || Boolean(node.value.trim()));

const escapeText = (value) =>
  String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function isEmptyHtml(html) {
  return !String(html ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .trim();
}

// Inner HTML of a block/list item, with inline formatting (strong/em/links)
// preserved. Nested list wrappers are flattened so we never emit nested lists.
function inlineInnerHtml(node) {
  return parse5.serialize(node)
    .replace(/<\/(?:ul|ol)>/gi, " ")
    .replace(/<(?:ul|ol)\b[^>]*>/gi, " ")
    .replace(/<\/?li\b[^>]*>/gi, " ")
    .trim();
}

function stripManualNumber(html) {
  return String(html ?? "").replace(MANUAL_NUMBER, "$1").trim();
}

function outerHtml(node) {
  return node.nodeName === "#text" ? escapeText(node.value) : parse5.serializeOuter(node);
}

// A single <ol> is already the canonical shape: leave it byte-for-byte (apart
// from outer whitespace). No renumbering, no re-nesting.
function isSingleOrderedList(fragment) {
  const meaningful = (fragment.childNodes ?? []).filter(isMeaningful);
  return meaningful.length === 1 && meaningful[0].nodeName === "ol";
}

// One existing list plus surrounding blocks (e.g. "<p><strong>Week 1
// objectives:</strong></p><ul>…</ul>"): convert only the list to <ol> and keep
// the surrounding blocks verbatim, so a topic heading is not numbered as if it
// were an outcome. Returns null when this special case does not apply.
function convertExistingList(fragment) {
  const top = (fragment.childNodes ?? []).filter(isMeaningful);
  const listIndices = top.flatMap((node, index) => LIST_TAGS.has(node.nodeName) ? [index] : []);
  if (listIndices.length !== 1) return null;
  const listIndex = listIndices[0];
  const items = (top[listIndex].childNodes ?? []).filter((node) => node.nodeName === "li");
  if (items.length < 2) return null;
  const units = items.map((item) => stripManualNumber(inlineInnerHtml(item))).filter((unit) => !isEmptyHtml(unit));
  if (units.length < 2) return null;
  const before = top.slice(0, listIndex).map(outerHtml).join("");
  const after = top.slice(listIndex + 1).map(outerHtml).join("");
  return `${before}<ol>${units.map((unit) => `<li>${unit}</li>`).join("")}</ol>${after}`;
}

// Walk the fragment and collect one HTML fragment per outcome unit. Block tags,
// <br> and newlines are separators; inline tags stay attached to their unit.
function collectUnits(fragment) {
  const units = [];
  let current = [];
  const flush = () => {
    const html = current.join("").trim();
    if (html && !isEmptyHtml(html)) units.push(html);
    current = [];
  };
  const walk = (nodes) => {
    for (const node of nodes ?? []) {
      if (!isMeaningful(node)) continue;
      const name = node.nodeName;
      if (name === "br") { flush(); continue; }
      if (name === "#text") {
        const parts = node.value.split(/\r?\n/u);
        parts.forEach((part, index) => {
          if (index > 0) flush();
          if (part) current.push(escapeText(part));
        });
        continue;
      }
      if (LIST_TAGS.has(name)) {
        flush();
        for (const item of node.childNodes ?? []) {
          if (item.nodeName !== "li") continue;
          const html = stripManualNumber(inlineInnerHtml(item));
          if (html && !isEmptyHtml(html)) units.push(html);
        }
        continue;
      }
      if (BLOCK_TAGS.has(name)) {
        flush();
        walk(node.childNodes);
        flush();
        continue;
      }
      current.push(parse5.serializeOuter(node));
    }
  };
  walk(fragment.childNodes);
  flush();
  return units;
}

/**
 * Normalize one generated topic-outcome value into a canonical ordered list.
 * Non-string inputs and empty/whitespace values are returned unchanged.
 *
 * @param {unknown} value
 * @returns {unknown}
 */
function toOrderedOutcomeList(value) {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (!trimmed) return value;
  let fragment;
  try {
    fragment = parse5.parseFragment(trimmed);
  } catch {
    return value;
  }
  if (isSingleOrderedList(fragment)) return trimmed;
  const existing = convertExistingList(fragment);
  if (existing !== null) return existing;
  const units = collectUnits(fragment).map(stripManualNumber).filter((unit) => !isEmptyHtml(unit));
  if (units.length >= 2) return `<ol>${units.map((unit) => `<li>${unit}</li>`).join("")}</ol>`;
  if (units.length === 1) {
    // Single outcome: a paragraph, not a one-item list. Preserve an existing
    // single <p>/<div> wrapper byte-for-byte.
    if (/^<(?:p|div)\b[^>]*>[\s\S]*<\/(?:p|div)>$/i.test(trimmed)) return trimmed;
    return `<p>${units[0]}</p>`;
  }
  return value;
}

function isLearningOutcomeField(field) {
  return Boolean(field && typeof field === "object" && field.name && field.semantic?.role === "learning_outcome");
}

/**
 * Apply the converter to freshly generated values only. For a loop entry, only
 * columns whose template role is "learning_outcome" are touched; a scalar
 * variable with that role is converted directly. Every other value keeps its
 * identity so callers see no behavior change outside the target role.
 *
 * @param {{ value: unknown, entry: object }} args
 */
function normalizeGeneratedValue({ value, entry }) {
  if (Array.isArray(value)) {
    const fields = (entry?.fields ?? []).filter(isLearningOutcomeField);
    if (!fields.length) return value;
    let changed = false;
    const rows = value.map((row) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) return row;
      let next = row;
      for (const field of fields) {
        if (!Object.hasOwn(next, field.name)) continue;
        const converted = toOrderedOutcomeList(next[field.name]);
        if (converted !== next[field.name]) {
          if (next === row) next = { ...row };
          next[field.name] = converted;
        }
      }
      if (next !== row) changed = true;
      return next;
    });
    return changed ? rows : value;
  }
  if (isLearningOutcomeField(entry)) return toOrderedOutcomeList(value);
  return value;
}

/**
 * §98 post-edit normalization. `value` is the candidate section value an edit
 * has just produced; `baseline` is the same section before the edit; `entry` is
 * the template entry for that section. Only topic-outcome cells whose value
 * actually CHANGED in this edit are normalized. Untouched cells keep their
 * exact bytes, so saved content (including an already-canonical <ol>) is never
 * rewritten just because a sibling cell was edited. course_outcome/alignment
 * fields are never selected because they carry a different semantic role.
 *
 * This is intentionally separate from `normalizeGeneratedValue`: edits arrive
 * as plain replacement text (the operation value schema does not accept
 * markup), so the converter runs on the candidate cell AFTER the operation.
 */
function normalizeEditedValue({ value, baseline, entry } = {}) {
  if (typeof value === "string") {
    if (!isLearningOutcomeField(entry) || value === baseline) return value;
    return toOrderedOutcomeList(value);
  }
  if (!Array.isArray(value)) return value;
  const fields = (entry?.fields ?? []).filter(isLearningOutcomeField);
  if (!fields.length) return value;
  const baselineById = new Map();
  (Array.isArray(baseline) ? baseline : []).forEach((row, index) => {
    if (!row || typeof row !== "object") return;
    baselineById.set(row._rowId ?? `__index_${index}`, row);
  });
  let changed = false;
  const rows = value.map((row, index) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) return row;
    // A new row (append / new week) has no baseline counterpart: all of its
    // cells are new, so its topic-outcome cell is normalized too.
    const base = baselineById.get(row._rowId ?? `__index_${index}`);
    let next = row;
    for (const field of fields) {
      if (!Object.hasOwn(next, field.name)) continue;
      const current = next[field.name];
      const previous = base ? base[field.name] : undefined;
      if (current === previous) continue;
      const converted = toOrderedOutcomeList(current);
      if (converted !== current) {
        if (next === row) next = { ...row };
        next[field.name] = converted;
      }
    }
    if (next !== row) changed = true;
    return next;
  });
  return changed ? rows : value;
}

module.exports = {
  toOrderedOutcomeList,
  normalizeGeneratedValue,
  normalizeEditedValue,
  isLearningOutcomeField,
};
