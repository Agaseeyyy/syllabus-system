"use strict";

// Pure runs -> HTML converter for rich-text format inheritance (Layer 3).
// Emits only the inline tags parseHtmlToRuns decodes, so the round trip is lossless.

const ESCAPES = [
  ["&", "&amp;"],
  ["<", "&lt;"],
  [">", "&gt;"],
  ['"', "&quot;"],
  ["'", "&#39;"],
];

function escapeHtml(text) {
  let out = String(text ?? "");
  for (const [char, entity] of ESCAPES) out = out.split(char).join(entity);
  return out;
}

function alignToCss(align) {
  switch (align) {
    case "both":
      return "justify";
    case "center":
    case "right":
    case "left":
      return align;
    default:
      return null;
  }
}

function runToInlineHtml(run) {
  const text = escapeHtml(run && run.text);
  if (text === "") return "";
  const vertAlign = run && run.vertAlign;
  const sup = vertAlign === "superscript";
  const sub = vertAlign === "subscript";
  // Fixed nesting order so parseHtmlToRuns re-reads every flag unambiguously.
  const tags = [
    run && run.bold ? "strong" : "",
    run && run.italic ? "em" : "",
    run && run.underline ? "u" : "",
    run && run.strikeout ? "s" : "",
    sup ? "sup" : "",
    sub ? "sub" : "",
  ].filter(Boolean);

  return tags.reduceRight((acc, tag) => `<${tag}>${acc}</${tag}>`, text);
}

function runsToHtml(runs, { align, extraParagraphs } = {}) {
  const inline = Array.isArray(runs)
    ? runs.map(runToInlineHtml).join("")
    : "";
  if (inline.trim() === "") {
    // A cell whose first paragraph has no runs but whose later paragraphs do
    // still has formatting to inherit.
    if (!Array.isArray(extraParagraphs) || extraParagraphs.length === 0) return "";
  }

  const parts = [];
  const first = paragraphHtml(inline, align);
  if (first) parts.push(first);
  for (const p of Array.isArray(extraParagraphs) ? extraParagraphs : []) {
    const html = paragraphHtml(
      (p?.runs ?? []).map(runToInlineHtml).join(""),
      p?.align,
    );
    if (html) parts.push(html);
  }
  return parts.join("");
}

function paragraphHtml(inline, align) {
  if (inline.trim() === "") return "";
  const css = alignToCss(align);
  return css ? `<p style="text-align:${css}">${inline}</p>` : inline;
}

module.exports = { runsToHtml, alignToCss, runToInlineHtml, escapeHtml };
