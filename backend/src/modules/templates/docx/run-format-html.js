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

// List markers are supplied by the extractor; never infer lists from prose.
function paragraphsToHtml(paragraphs) {
  const parts = [];
  const stack = [];
  const closeList = () => {
    const list = stack.pop();
    parts.push(`</li></${list.tag}>`);
  };
  for (const paragraph of paragraphs.flatMap(block => [block, ...(block.extraParagraphs ?? [])])) {
    const list = paragraph.list;
    if (!list || !["ordered", "bullet"].includes(list.kind)) {
      const continuation = stack.length && paragraph.indLeft > 0 && paragraph.indLeft >= stack.at(-1).indLeft;
      if (!continuation) while (stack.length) closeList();
      const html = runsToHtml(paragraph.runs, { align: paragraph.align });
      if (html) parts.push(/^<p[\s>]/.test(html) ? html : `<p>${html}</p>`);
      continue;
    }
    let remaining = list.markerLength ?? 0;
    const runs = (paragraph.runs ?? []).map(run => {
      const text = String(run.text ?? "");
      const removed = Math.min(remaining, text.length);
      remaining -= removed;
      return { ...run, text: text.slice(removed) };
    });
    const key = `${list.id}:${list.level}`;
    const existing = stack.findIndex(entry => entry.key === key);
    const parent = stack.at(-1);
    // Numbering definitions can use unrelated absolute levels. Indentation
    // retains their nesting across separate DOCX numbering IDs.
    const depth = existing >= 0 ? existing : !parent ? 0 :
      paragraph.indLeft > parent.indLeft || list.id === parent.id && list.level > parent.level
        ? stack.length : stack.length - 1;
    while (stack.length > depth + 1) closeList();
    const tag = list.kind === "ordered" ? "ol" : "ul";
    if (stack.length === depth + 1 && (stack.at(-1).key !== key || stack.at(-1).tag !== tag)) closeList();
    if (stack.length === depth + 1) parts.push("</li><li>");
    else {
      const start = tag === "ol" && Number.isInteger(list.start) && list.start > 1 ? ` start="${list.start}"` : "";
      const style = escapeHtml(list.style || (tag === "ol" ? "decimal" : "disc"));
      if (style === "outline") {
        for (const ancestor of stack.filter(entry => entry.tag === "ol" && entry.style === "decimal")) {
          parts[ancestor.openIndex] = parts[ancestor.openIndex].replaceAll('"decimal"', '"outline"').replaceAll('list-style-decimal', 'list-style-outline');
          ancestor.style = "outline";
        }
      }
      const openIndex = parts.length;
      parts.push(`<${tag}${start} data-list-style="${style}" class="list-style-${style}"><li>`);
      stack.push({ key, tag, style, openIndex, id: list.id, level: list.level, indLeft: paragraph.indLeft ?? 0 });
    }
    parts.push(paragraphHtml(runs.map(runToInlineHtml).join(""), paragraph.align));
  }
  while (stack.length) closeList();
  return parts.join("");
}

module.exports = { runsToHtml, alignToCss, paragraphsToHtml };
