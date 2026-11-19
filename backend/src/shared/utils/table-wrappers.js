"use strict";

// RUBRIC TABLE WRAPPER NORMALIZATION (§54) — pure, deterministic, idempotent.
//
// Some generated rubric cells contain orphan HTML table sections (<thead> /
// <tbody> / bare <tr>) with NO <table> parent. The browser HTML parser drops
// those fragments outside a table (one dense run-on paragraph — §51 centering
// is lost with the tags), and the DOCX/PDF export parser (templates/builder/
// html-parse.js) only pre-extracts real <table>…</table> blocks, so it sees
// zero tables. This module wraps each orphan group in a real <table> WITHOUT
// re-serializing its inner bytes, so every rowspan / colspan / style attribute
// survives verbatim.
//
// Placement: this is a shared util (not ai/references/reference-html.js)
// because the read-time consumers live in the `templates` and `syllabus`
// modules, and this repo's eslint-plugin-boundaries policy only allows a
// cross-module import to target another module's index.js. A pure shared util
// is importable from every module with no new boundary edge and no barrel
// cycle. reference-html.js re-exports it as the §51-facing canonical home;
// reference-postprocess.js imports it there.

const SECTION_TAG_PAIRS = [
  ["thead", "<\\/thead\\s*>"],
  ["tbody", "<\\/tbody\\s*>"],
  ["tfoot", "<\\/tfoot\\s*>"],
  ["tr", "<\\/tr\\s*>"],
];

/** Byte ranges of every real <table> (matched open/close or unclosed to EOF). */
function tableRanges(html) {
  const ranges = [];
  const stack = [];
  const tag = /<\/?table\b[^>]*>/gi;
  let match;
  while ((match = tag.exec(html)) !== null) {
    if (/^<\/table/i.test(match[0])) {
      const start = stack.pop();
      if (start !== undefined) ranges.push({ start, end: match.index + match[0].length });
    } else if (!/\/>\s*$/.test(match[0])) {
      stack.push(match.index);
    }
  }
  for (const start of stack) ranges.push({ start, end: html.length });
  return ranges.sort((a, b) => a.start - b.start);
}

function insideTable(position, ranges) {
  for (const range of ranges) {
    if (position >= range.start && position < range.end) return true;
    if (range.start > position) break;
  }
  return false;
}

/**
 * Wrap every orphan table-section group (a <thead> optionally followed by a
 * <tbody>/<tfoot>/bare <tr> run) that is NOT already inside a <table> into a
 * real <table>…</table>. Idempotent: a second pass is a byte-for-byte no-op.
 * All inner attributes and bytes are preserved (only `<table>`/`</table>` are
 * inserted).
 *
 * @param {unknown} html rich-text HTML string
 * @returns {unknown} the same value when nothing needed wrapping
 */
function ensureTableWrappers(html) {
  if (typeof html !== "string" || html.length === 0) return html;
  if (!/<(thead|tbody|tfoot|tr)\b/i.test(html)) return html;

  const ranges = tableRanges(html);
  const regions = [];

  for (const [name, closePattern] of SECTION_TAG_PAIRS) {
    const open = new RegExp(`<${name}\\b`, "gi");
    // `g` is required so exec() honors lastIndex (finds the close AFTER this
    // opener, not the first close in the cell — critical for 4-rubric cells).
    const close = new RegExp(closePattern, "gi");
    let match;
    while ((match = open.exec(html)) !== null) {
      if (insideTable(match.index, ranges)) continue;
      close.lastIndex = match.index + match[0].length;
      const closing = close.exec(html);
      if (!closing) continue;
      const end = closing.index + closing[0].length;
      if (insideTable(closing.index, ranges)) continue;
      regions.push({ start: match.index, end });
      // Keep scanning after this opener; nested <tr> regions merge below.
    }
  }
  if (regions.length === 0) return html;

  regions.sort((a, b) => a.start - b.start || b.end - a.end);
  // Merge containment / whitespace-only gaps so one <table> wraps one rubric.
  const merged = [];
  for (const region of regions) {
    const last = merged[merged.length - 1];
    if (last && (region.start <= last.end || html.slice(last.end, region.start).trim() === "")) {
      last.end = Math.max(last.end, region.end);
    } else {
      merged.push({ start: region.start, end: region.end });
    }
  }

  let output = "";
  let cursor = 0;
  for (const region of merged) {
    if (region.start < cursor) continue;
    output += html.slice(cursor, region.start);
    output += "<table>" + html.slice(region.start, region.end) + "</table>";
    cursor = region.end;
  }
  output += html.slice(cursor);
  return output;
}

module.exports = { ensureTableWrappers };
