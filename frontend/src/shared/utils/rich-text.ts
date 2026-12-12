import type { Editor } from "@tiptap/react";

import { getAnnotationDimension, normalizeAnnotationMarkKey } from "@syllabus-system/shared";

export function isHtml(value: unknown) {
  return typeof value === "string" && /<[a-z][\s\S]*>/i.test(value);
}

export function getImportedListDisplayOrigin(html: string): number {
  let listDepth = 0;
  let tableDepth = 0;
  const origins: number[] = [];
  let fixedOrigin: number | undefined;
  for (const match of html.matchAll(/<(\/?)(ol|ul|table)\b([^>]*)>/gi)) {
    const closing = match[1] === "/";
    if (match[2].toLowerCase() === "table") {
      tableDepth += closing ? -1 : 1;
      continue;
    }
    if (!closing && listDepth === 0 && tableDepth === 0) {
      const fixed = match[3].match(/\bdata-list-origin=["'](-?\d+(?:\.\d+)?)["']/i);
      if (fixedOrigin === undefined && fixed && Math.abs(Number(fixed[1])) <= 2000) fixedOrigin = Number(fixed[1]);
      const indent = match[3].match(/\bdata-list-indent=["'](-?\d+(?:\.\d+)?)["']/i);
      const hanging = match[3].match(/\bdata-list-hanging=["'](\d+(?:\.\d+)?)["']/i);
      if (indent && Math.abs(Number(indent[1])) <= 2000) {
        origins.push(Number(indent[1]) - (hanging ? Number(hanging[1]) : 18));
      }
    }
    listDepth = Math.max(0, listDepth + (closing ? -1 : 1));
  }
  return fixedOrigin ?? (origins.length ? Math.max(0, Math.min(...origins)) : 0);
}

// A "rich" field may still be stored as newline-delimited plain text with a
// few inline marks (`<em>`, `<strong>`, …). Treating any tag as block HTML
// collapses those newlines in the browser, so the blank lines the reference
// pipeline writes with joinReferenceLines() disappear. Only a value that
// starts with block-level markup owns its own layout; every other value
// keeps one <p> per line, so a block-looking tag inside plain text (a
// literal `<p>` in a course description) stays literal.
const BLOCK_HTML_TAG = /^\s*<\/?(?:p|div|h[1-6]|ul|ol|li|table|thead|tbody|tfoot|tr|td|th|blockquote|pre|br)\b/i;
const INLINE_MARK_TAG = /<\/?(?:em|strong|b|i|u|s|a|span|sup|sub|code)\b[^>]*>/i;

function isBlockHtml(value: unknown): boolean {
  return typeof value === "string" && BLOCK_HTML_TAG.test(value);
}

function escapePlainLine(line: string): string {
  return line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// A line carrying recognised inline marks (the reference pipeline writes
// these without block wrappers) keeps its marks and its existing entities,
// but any other `<`/`>` is literal text and must be escaped: keeping a
// plain `<notes>` raw lets the browser/TipTap parse it as an element and
// the characters vanish on display and on the next save.
function escapeInlineMarkLine(line: string): string {
  return line.replace(
    /<\/?(?:em|strong|b|i|u|s|a|span|sup|sub|code)\b[^>]*>|&(?!(?:[a-zA-Z][a-zA-Z0-9]*|#\d+|#x[0-9a-fA-F]+);)|<|>/gi,
    (match) => match === "&" ? "&amp;" : match === "<" ? "&lt;" : match === ">" ? "&gt;" : match,
  );
}

export function plainTextToHtml(text: string): string {
  if (!text) return text;
  if (isBlockHtml(text)) return text;
  return text
    .split(/\r?\n/)
    // Empty lines must survive round-trip: the backend's parser treats each
    // <p></p> as a blank paragraph, which preserves the user's Enter breaks.
    // Inline-mark lines keep recognised marks and existing entities so
    // reference-pipeline lines are not double-encoded; every other angle
    // bracket is literal text.
    .map((line) => `<p>${INLINE_MARK_TAG.test(line) ? escapeInlineMarkLine(line) : escapePlainLine(line)}</p>`)
    .join("")
    // Tiptap quirk: it strips leading/trailing empty paragraphs on load, so a
    // text that genuinely starts/ends with an Enter would lose one blank line
    // on every save→reload cycle. Trim exactly one here so round-trip is stable.
    .replace(/^(<p><\/p>)+/, "")
    .replace(/(<p><\/p>)+$/, "");
}

/** Display-time only: a hover label on annotation spans ("<Dimension name>
 * highlight"), matching the TipTap mark's render. Title only — an
 * aria-label would be announced over the marked text itself. The stored
 * value is never touched: callers render this string, they do not save it. */
function addAnnotationSpanTitles(html: string): string {
  return html.replace(/<span\b(?=[^>]*\bdata-annotation\s*=\s*["']([^"']+)["'])[^>]*>/gi, (tag: string, key: string) => {
    if (/\btitle\s*=/i.test(tag)) return tag;
    const normalized = normalizeAnnotationMarkKey(key);
    if (!normalized) return tag;
    const name = getAnnotationDimension(normalized)?.name
      ?? normalized.replace(/[_-]+/g, " ").replace(/^./, character => character.toUpperCase());
    const label = `${name} highlight`.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    return `${tag.slice(0, -1)} title="${label}">`;
  });
}

export function cleanHtmlForDisplay(value: string): string {
  if (!value) return "";
  const html = normalizeContentTypography(plainTextToHtml(value));
  const withoutBlankParagraphs = html.replace(/<p\b[^>]*>(?:\s|<br\s*\/?>|&nbsp;|&#160;|\u00a0)*<\/p>/gi, "");
  // Keep intentional blank paragraphs inside populated fields. Treat a field
  // containing only blank paragraphs as empty for preview layout.
  return withoutBlankParagraphs.trim() ? addAnnotationSpanTitles(html.trim()) : "";
}

/** Older imports contain fixed document colors and sizes. Inherit the editor
 * font and theme while retaining paragraph spacing and structural formatting. */
export function normalizeContentTypography(html: string): string {
  return html.replace(/\bstyle\s*=\s*("[^"]*"|'[^']*')/gi, (_attribute, quoted: string) => {
    const style = quoted.slice(1, -1).split(";").filter(declaration => {
      const property = declaration.split(":", 1)[0].trim().toLowerCase();
      return !["font-size", "font-family", "color"].includes(property);
    }).join(";").trim();
    return style ? `style=${quoted[0]}${style}${quoted[0]}` : "";
  });
}

const TRACKED_MARKS = [
  "bold",
  "italic",
  "underline",
  "strike",
  "superscript",
  "subscript",
  "bulletList",
  "orderedList",
] as const;

export function getActiveMarks(editor: Editor): string[] {
  return TRACKED_MARKS.filter((mark) => editor.isActive(mark));
}

