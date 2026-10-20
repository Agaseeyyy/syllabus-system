import type { Editor } from "@tiptap/react";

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

export function plainTextToHtml(text: string): string {
  if (!text) return text;
  if (isHtml(text)) return text;
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .split(/\n/)
    // Empty lines must survive round-trip: the backend's parser treats each
    // <p></p> as a blank paragraph, which preserves the user's Enter breaks.
    .map((line) => `<p>${line}</p>`)
    .join("")
    // Tiptap quirk: it strips leading/trailing empty paragraphs on load, so a
    // text that genuinely starts/ends with an Enter would lose one blank line
    // on every save→reload cycle. Trim exactly one here so round-trip is stable.
    .replace(/^(<p><\/p>)+/, "")
    .replace(/(<p><\/p>)+$/, "");
}

export function cleanHtmlForDisplay(value: string): string {
  if (!value) return "";
  const html = normalizeContentTypography(plainTextToHtml(value));
  const withoutBlankParagraphs = html.replace(/<p\b[^>]*>(?:\s|<br\s*\/?>|&nbsp;|&#160;|\u00a0)*<\/p>/gi, "");
  // Keep intentional blank paragraphs inside populated fields. Treat a field
  // containing only blank paragraphs as empty for preview layout.
  return withoutBlankParagraphs.trim() ? html.trim() : "";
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

