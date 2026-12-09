import { parseFragment, type DefaultTreeAdapterMap } from "parse5";

// Manual annotation layer (SDG / GAD / AI). Content stores ONLY the dimension
// key in a data-annotation attribute; the colour is resolved from this map at
// render and export time, so a palette change never rewrites stored documents.
//
// Round trip: the DOCX writer maps docxHighlight to a Word highlight, and the
// DOCX reader maps the same three values back on import (see
// readAnnotationKeyFromHighlight). Every other highlight value is dropped, as
// it was before annotations existed.
export const ANNOTATION_ATTRIBUTE = "data-annotation";

export type AnnotationKey = "sdg" | "gad" | "ai";

/** Word `w:highlight` value; the Office API `highlightColor` enumeration. */
export type AnnotationHighlightColor = "cyan" | "yellow" | "green";

export type AnnotationDimension = {
  key: AnnotationKey;
  /** Short ribbon label. */
  label: string;
  /** Long name used in warnings and tooltips. */
  name: string;
  docxHighlight: AnnotationHighlightColor;
  /** CSS class carrying the same colour as the attribute selector. */
  cssClass: string;
};

export const ANNOTATION_DIMENSIONS: readonly AnnotationDimension[] = [
  { key: "sdg", label: "SDG", name: "Sustainable Development Goal", docxHighlight: "cyan", cssClass: "annotation-sdg" },
  { key: "gad", label: "GAD", name: "Gender and Development", docxHighlight: "yellow", cssClass: "annotation-gad" },
  { key: "ai", label: "AI", name: "Artificial Intelligence", docxHighlight: "green", cssClass: "annotation-ai" },
];

export const ANNOTATION_KEYS: readonly AnnotationKey[] = ANNOTATION_DIMENSIONS.map(dimension => dimension.key);

export function isAnnotationKey(value: unknown): value is AnnotationKey {
  return typeof value === "string" && (ANNOTATION_KEYS as readonly string[]).includes(value);
}

export function getAnnotationDimension(key: unknown): AnnotationDimension | undefined {
  return ANNOTATION_DIMENSIONS.find(dimension => dimension.key === key);
}

/**
 * Import side of the same map: only the three exported highlights come back as
 * annotations. Any other Word highlight (red, magenta, darkYellow, …) is not a
 * dimension and is dropped exactly as before annotations existed.
 */
export function readAnnotationKeyFromHighlight(value: unknown): AnnotationKey | null {
  if (typeof value !== "string") return null;
  const highlight = value.trim().toLowerCase();
  return ANNOTATION_DIMENSIONS.find(dimension => dimension.docxHighlight === highlight)?.key ?? null;
}

/**
 * Normalises a stored/raw attribute value to a dimension key, or null when it
 * is not one. Every reader (frontend mark, DOCX parser, coverage) goes through
 * here so " SDG ", "DATA-ANNOTATION='sdg'" and "sdg" all mean the same mark.
 */
export function normalizeAnnotationKey(value: unknown): AnnotationKey | null {
  const key = typeof value === "string" ? value.trim().toLowerCase() : "";
  return isAnnotationKey(key) ? key : null;
}

/**
 * Key shape of a stored mark, built-in or PC-configured (`^[a-z][a-z0-9_]{1,31}$`).
 * The editor accepts any key of this shape so re-saving a field never deletes a
 * span that a custom dimension produced. Display names come from program
 * settings; coverage and the Word palette stay limited to the three built-ins.
 */
export const ANNOTATION_KEY_SLUG_RE = /^[a-z][a-z0-9_]{1,31}$/;

/** Trimmed, lowercased mark key of either kind, or null when it is not a key. */
export function normalizeAnnotationMarkKey(value: unknown): string | null {
  const key = typeof value === "string" ? value.trim().toLowerCase() : "";
  return ANNOTATION_KEY_SLUG_RE.test(key) ? key : null;
}

// Case-insensitive on the attribute name so DATA-ANNOTATION is the same mark as
// data-annotation (html-parse.js reads the tag the same way). parse5 already
// lowercases HTML attribute names; the check here also covers foreign content.
const ANNOTATION_ATTRIBUTE_RE = new RegExp(ANNOTATION_ATTRIBUTE, "i");

function readAnnotationKey(node: DefaultTreeAdapterMap["node"]): AnnotationKey | null {
  if (!("attrs" in node)) return null;
  const raw = node.attrs.find(attribute => attribute.name.toLowerCase() === ANNOTATION_ATTRIBUTE)?.value;
  return normalizeAnnotationKey(raw);
}

/** Keys present in the HTML, in dimension order, without duplicates. */
export function readAnnotationKeys(html: string): AnnotationKey[] {
  if (!html || typeof html !== "string" || !ANNOTATION_ATTRIBUTE_RE.test(html)) return [];
  const found = new Set<AnnotationKey>();
  const visit = (node: DefaultTreeAdapterMap["node"]) => {
    const key = readAnnotationKey(node);
    if (key !== null) found.add(key);
    if ("childNodes" in node) for (const child of node.childNodes) visit(child);
  };
  visit(parseFragment(html));
  return ANNOTATION_KEYS.filter(key => found.has(key));
}

/**
 * Per-dimension mark counts for one HTML string. Every reader that needs counts
 * (chair summary, coverage) goes through here so the attribute parsing can never
 * drift from `readAnnotationKeys` / `computeAnnotationCoverage`.
 */
export function countAnnotations(html: string): Record<AnnotationKey, number> {
  const counts = Object.fromEntries(ANNOTATION_KEYS.map(key => [key, 0])) as Record<AnnotationKey, number>;
  if (!html || typeof html !== "string" || !ANNOTATION_ATTRIBUTE_RE.test(html)) return counts;
  const visit = (node: DefaultTreeAdapterMap["node"]) => {
    const key = readAnnotationKey(node);
    if (key !== null) counts[key] += 1;
    if ("childNodes" in node) for (const child of node.childNodes) visit(child);
  };
  visit(parseFragment(html));
  return counts;
}

export type AnnotationCoverage = {
  /** A dimension that appears at least once anywhere in the contents. */
  keys: AnnotationKey[];
  /** Dimensions with no mark anywhere. */
  unmarked: AnnotationKey[];
  /** How many marks each dimension carries across the whole document. */
  counts: Record<AnnotationKey, number>;
  /** The document holds readable text, so marking is meaningful. */
  hasContent: boolean;
};

const HTML_TAG_RE = /<[^>]*>/g;
const ENTITY_RE = /&(?:amp|lt|gt|quot|#39|nbsp);/g;

// Zero-width characters survive trim(): a "<p>\u200b</p>" field is empty to a
// reader, so it must not count as written content either. Numeric entities are
// decoded first so "&#8203;" is the same empty field as the literal character.
const WHITESPACE_RE = /[\s\u00a0\u200b\u200c\u200d\u2060\ufeff]+/g;
const NUMERIC_ENTITY_RE = /&#(?:(\d+)|[xX]([0-9a-fA-F]+));/g;

function decodeNumericEntities(value: string): string {
  return value.replace(NUMERIC_ENTITY_RE, (_match, dec, hex) => {
    const code = dec !== undefined ? Number(dec) : parseInt(hex, 16);
    return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
  });
}

function hasReadableText(value: string): boolean {
  const text = decodeNumericEntities(value.replace(HTML_TAG_RE, " ").replace(ENTITY_RE, " "))
    .replace(WHITESPACE_RE, " ")
    .trim();
  return text.length > 0;
}

/**
 * Walks any contents shape (nested objects, arrays, strings) and reports which
 * dimensions are marked. Structure-agnostic on purpose: the submit gate must
 * stay non-blocking, so it only needs "is anything marked" and "what is left".
 */
export function computeAnnotationCoverage(contents: unknown): AnnotationCoverage {
  const counts = Object.fromEntries(ANNOTATION_KEYS.map(key => [key, 0])) as Record<AnnotationKey, number>;
  let hasContent = false;
  const visit = (value: unknown) => {
    if (typeof value === "string") {
      if (!hasContent && hasReadableText(value)) hasContent = true;
      const fieldCounts = countAnnotations(value);
      for (const key of ANNOTATION_KEYS) counts[key] += fieldCounts[key];
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (value && typeof value === "object") {
      // `_`-prefixed keys are private row metadata (`_rowId`, `_sdgIds`, …), not
      // visible content: an otherwise empty draft must not look "written".
      for (const [key, item] of Object.entries(value)) if (!key.startsWith("_")) visit(item);
    }
  };
  visit(contents);
  const keys = ANNOTATION_KEYS.filter(key => counts[key] > 0);
  return { keys, unmarked: ANNOTATION_KEYS.filter(key => counts[key] === 0), counts, hasContent };
}
