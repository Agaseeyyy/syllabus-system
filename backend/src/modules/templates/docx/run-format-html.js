"use strict";

// Pure runs -> HTML converter for rich-text format inheritance (Layer 3).
// Emits only the inline tags parseHtmlToRuns decodes, so the round trip is lossless.
// A run's annotation key (from a mapped w:highlight, see the document adapter)
// is emitted as the OUTERMOST span so the export parser reads it back. Any
// other highlight value never reaches a run in the first place.

const { ANNOTATION_ATTRIBUTE, normalizeAnnotationMarkKey } = require("@syllabus-system/shared");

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

  return annotateRunHtml(tags.reduceRight((acc, tag) => `<${tag}>${acc}</${tag}>`, text), run);
}

/**
 * Wraps run HTML in its annotation span. A nested key is never added: if the
 * markup already carries one, the explicit inner tag wins.
 */
function annotateRunHtml(html, run) {
  const annotation = normalizeAnnotationMarkKey(run && run.annotation);
  if (!annotation || /data-annotation=/i.test(html)) return html;
  return `<span ${ANNOTATION_ATTRIBUTE}="${annotation}">${html}</span>`;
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

function paragraphsToHtml(paragraphs) {
  const blocks = paragraphs.flatMap(block => [block, ...(block.extraParagraphs ?? [])]);
  for (let index = 0; index < blocks.length; index += 1) {
    const parent = blocks[index];
    if (parent.list?.kind !== "ordered" || !["decimal", "outline"].includes(parent.list.style)) continue;
    const parentMarker = (parent.runs ?? []).map(run => run.text ?? "").join("").slice(0, parent.list.markerLength).trim().replace(/[.)]+$/, "");
    if (!/^\d+(?:\.\d+)*$/.test(parentMarker)) continue;
    const children = [];
    for (let next = index + 1; next < blocks.length; next += 1) {
      const child = blocks[next];
      if (child.list) break;
      const text = (child.runs ?? []).map(run => run.text ?? "").join("");
      const match = text.match(/^\s*(\d+(?:\.\d+)+)(\.)?\s+(?=\S)/);
      if (!match || match[1].split(".").slice(0, -1).join(".") !== parentMarker) break;
      const ordinal = Number(match[1].split(".").at(-1));
      if (ordinal !== children.length + 1) break;
      children.push({ next, child, match, ordinal });
    }
    if (children.length < 2) continue;
    blocks[index] = { ...parent, list: { ...parent.list, style: "outline" } };
    for (const { next, child, match, ordinal } of children) {
      const indentLeft = child.indLeft > (parent.list.indentLeft ?? parent.indLeft ?? 0)
        ? child.indLeft : (parent.list.indentLeft ?? parent.indLeft ?? 0) + 18;
      blocks[next] = { ...child, list: {
        id: `${parent.list.id}:typed:${index}`, level: parent.list.level + 1,
        kind: "ordered", style: "outline", start: ordinal,
        markerLength: match[0].length, indentLeft, hanging: 18,
        ...(match[2] ? {} : { trailingDot: false }),
      } };
    }
  }
  const parts = [];
  const stack = [];
  const closeList = () => {
    const list = stack.pop();
    parts.push(`</li></${list.tag}>`);
  };
  for (const paragraph of blocks) {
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
    const sourceIndent = Number.isFinite(list.indentLeft) ? list.indentLeft : undefined;
    const paragraphIndent = sourceIndent ?? paragraph.indLeft ?? 0;
    const existing = stack.findIndex(entry => entry.key === key);
    const parent = stack.at(-1);
    // Numbering definitions can use unrelated absolute levels. Indentation
    // retains their nesting across separate DOCX numbering IDs.
    const depth = existing >= 0 ? existing : !parent ? 0 :
      paragraphIndent > parent.indLeft || list.id === parent.id && list.level > parent.level
        ? stack.length : stack.length - 1;
    while (stack.length > depth + 1) closeList();
    const tag = list.kind === "ordered" ? "ol" : "ul";
    const hanging = Number.isFinite(list.hanging) ? list.hanging : 0;
    const parentIndent = depth > 0 ? stack[depth - 1].sourceIndent ?? 0 : 0;
    const indent = sourceIndent === undefined ? undefined : sourceIndent - parentIndent;
    if (stack.length === depth + 1 && (stack.at(-1).key !== key || stack.at(-1).tag !== tag || stack.at(-1).indent !== indent || stack.at(-1).hanging !== hanging)) closeList();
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
      const spacing = indent === undefined ? "" : ` data-list-indent="${indent}" data-list-hanging="${hanging}" style="--list-indent:${indent}pt;--list-hanging:${hanging}pt"`;
      const punctuation = list.trailingDot === false ? ' data-list-trailing-dot="false"' : "";
      parts.push(`<${tag}${start} data-list-style="${style}" class="list-style-${style}"${spacing}${punctuation}><li>`);
      stack.push({ key, tag, style, openIndex, id: list.id, level: list.level, indLeft: paragraphIndent, sourceIndent, indent, hanging });
    }
    parts.push(paragraphHtml(runs.map(runToInlineHtml).join(""), paragraph.align));
  }
  while (stack.length) closeList();
  return parts.join("");
}

module.exports = { runsToHtml, alignToCss, paragraphsToHtml };
