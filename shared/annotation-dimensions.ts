import { parseFragment, type DefaultTreeAdapterMap } from "parse5";

// Manual annotation layer (SDG / GAD / AI plus PC-configured dimensions).
// Content stores ONLY the dimension key in a data-annotation attribute; the
// colour is resolved from the dimension record (ANNOTATION_PALETTE) at render
// and export time, so a palette change never rewrites stored documents.
//
// Round trip: the DOCX writer maps each dimension's colour to a Word
// highlight, and the DOCX reader maps the same palette values back on import
// (see readAnnotationKeyFromHighlight). Every other highlight value is
// dropped, as it was before annotations existed.
export const ANNOTATION_ATTRIBUTE = "data-annotation";

export type AnnotationKey = "sdg" | "gad" | "ai";

/**
 * The fixed highlight palette, shared by the UI and the Word export because
 * Word highlights are limited to this set. Each entry carries the Word
 * highlight name plus one CSS colour per theme; the frontend turns those into
 * `--annotation-color-<name>` tokens (globals.css) so a stored mark never
 * carries a colour itself.
 */
export type AnnotationColorName = "yellow" | "green" | "cyan" | "magenta" | "blue" | "red" | "darkBlue" | "lightGray";

/** Word `w:highlight` value; the Office API `highlightColor` enumeration. */
export type AnnotationHighlightColor = AnnotationColorName;

export type AnnotationPaletteEntry = {
  name: AnnotationColorName;
  label: string;
  cssLight: string;
  cssDark: string;
};

export const ANNOTATION_PALETTE: readonly AnnotationPaletteEntry[] = [
  { name: "yellow", label: "Yellow", cssLight: "oklch(0.93 0.14 100)", cssDark: "oklch(0.46 0.11 100)" },
  { name: "green", label: "Green", cssLight: "oklch(0.88 0.13 150)", cssDark: "oklch(0.45 0.1 150)" },
  { name: "cyan", label: "Cyan", cssLight: "oklch(0.86 0.1 205)", cssDark: "oklch(0.45 0.09 205)" },
  { name: "magenta", label: "Magenta", cssLight: "oklch(0.88 0.12 330)", cssDark: "oklch(0.46 0.12 330)" },
  { name: "blue", label: "Blue", cssLight: "oklch(0.86 0.08 250)", cssDark: "oklch(0.46 0.09 250)" },
  { name: "red", label: "Red", cssLight: "oklch(0.88 0.12 20)", cssDark: "oklch(0.46 0.12 20)" },
  { name: "darkBlue", label: "Dark Blue", cssLight: "oklch(0.75 0.1 260)", cssDark: "oklch(0.45 0.1 260)" },
  { name: "lightGray", label: "Light Gray", cssLight: "oklch(0.88 0.02 255)", cssDark: "oklch(0.46 0.02 255)" },
];

export const ANNOTATION_COLOR_NAMES: readonly AnnotationColorName[] = ANNOTATION_PALETTE.map(entry => entry.name);

/**
 * Canonical palette name for a raw colour value, matched case-insensitively
 * (Word writes `darkBlue`/`lightGray`; stored rows and imports may vary in
 * case). The retired `grey` name is an alias of `lightGray`: `grey` is not a
 * Word highlight value, so it must never reach SetHighlight or w:highlight.
 */
export function canonicalAnnotationColorName(value: unknown): AnnotationColorName | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "grey" || normalized === "gray") return "lightGray";
  return ANNOTATION_PALETTE.find(entry => entry.name.toLowerCase() === normalized)?.name ?? null;
}

export function isAnnotationColorName(value: unknown): value is AnnotationColorName {
  return canonicalAnnotationColorName(value) !== null;
}

export function getAnnotationPaletteEntry(name: unknown): AnnotationPaletteEntry | undefined {
  const canonical = canonicalAnnotationColorName(name);
  return canonical ? ANNOTATION_PALETTE.find(entry => entry.name === canonical) : undefined;
}

/** Palette colour of a dimension record, or lightGray when missing/invalid. */
export function annotationDimensionColor(
  dimension: { color?: unknown; docxHighlight?: unknown } | null | undefined,
): AnnotationColorName {
  return canonicalAnnotationColorName(dimension?.color)
    ?? canonicalAnnotationColorName(dimension?.docxHighlight)
    ?? "lightGray";
}

/** First palette colour not in `used` (palette order), or null when exhausted. */
export function firstUnusedAnnotationColor(used: Iterable<unknown>): AnnotationColorName | null {
  const taken = new Set([...used].map(name => canonicalAnnotationColorName(name)).filter(name => name !== null));
  return ANNOTATION_PALETTE.find(entry => !taken.has(entry.name))?.name ?? null;
}

/** CSS var() reference to a palette colour token (globals.css defines both themes). */
export function annotationColorCssVariable(name: unknown): string {
  const entry = getAnnotationPaletteEntry(name);
  return `var(--annotation-color-${entry ? entry.name : "lightGray"})`;
}

/** globals.css palette class for a colour: `.annotation-color-<name>`. */
export function annotationColorClass(name: unknown): string {
  const entry = getAnnotationPaletteEntry(name);
  return `annotation-color-${entry ? entry.name : "lightGray"}`;
}

/**
 * globals.css class for a UI chip of that colour: `.annotation-swatch-<name>`.
 * Controls (palette buttons, dimension dots, the coverage legend, the ribbon dot)
 * use the chip-strength tokens so a 12-32 px swatch reads as colour on a card;
 * marked document text keeps `annotationColorClass` and its pastel background.
 */
export function annotationSwatchClass(name: unknown): string {
  const entry = getAnnotationPaletteEntry(name);
  return `annotation-swatch-${entry ? entry.name : "lightGray"}`;
}

const PALETTE_CLASS_RE = /\bannotation-color-[A-Za-z]+\b/g;
const TAG_WITH_ATTRS_RE = /<([a-zA-Z][\w-]*)(\s[^>]*)?>/g;
const ANNOTATION_VALUE_RE = /\bdata-annotation\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const CLASS_VALUE_RE = /\bclass\s*=\s*("([^"]*)"|'([^']*)')/i;

/**
 * Display-time mark colouring: adds the palette class of each mark's
 * configured dimension to elements carrying `data-annotation="<key>"`.
 * Stored content keeps only the key; the class is derived here from the
 * dimension record (configured dimensions, or the built-ins when none are
 * supplied) and any stale palette class is replaced. Elements whose key has
 * no dimension keep their classes, so the grey fallback rule applies.
 */
export function withAnnotationPaletteClasses(
  html: string,
  dimensions?: readonly AnnotationDimensionLike[] | null,
): string {
  if (!html || !ANNOTATION_ATTRIBUTE_RE.test(html)) return html;
  const list = Array.isArray(dimensions) && dimensions.length ? dimensions : ANNOTATION_DIMENSIONS;
  const colorByKey = new Map<string, AnnotationColorName>();
  for (const dimension of list) {
    const key = normalizeAnnotationMarkKey(dimension?.key);
    if (key && !colorByKey.has(key)) colorByKey.set(key, annotationDimensionColor(dimension));
  }
  if (colorByKey.size === 0) return html;
  return html.replace(TAG_WITH_ATTRS_RE, (tag, _name: string, attrs: string | undefined) => {
    if (!attrs) return tag;
    const keyMatch = attrs.match(ANNOTATION_VALUE_RE);
    if (!keyMatch) return tag;
    const key = normalizeAnnotationMarkKey(keyMatch[1] ?? keyMatch[2] ?? keyMatch[3] ?? "");
    const color = key ? colorByKey.get(key) : undefined;
    if (!color) return tag;
    const paletteClass = annotationColorClass(color);
    const classMatch = attrs.match(CLASS_VALUE_RE);
    if (!classMatch) return `${tag.slice(0, -1).replace(/\s+$/, "")} class="${paletteClass}">`;
    const quote = classMatch[1][0];
    const existing = (classMatch[2] ?? classMatch[3] ?? "").replace(PALETTE_CLASS_RE, "").trim().replace(/\s+/g, " ");
    const merged = existing ? `${existing} ${paletteClass}` : paletteClass;
    return tag.replace(classMatch[1], `${quote}${merged}${quote}`);
  });
}

export type AnnotationDimension = {
  key: AnnotationKey;
  /** Short ribbon label. */
  label: string;
  /** Long name used in warnings and tooltips. */
  name: string;
  docxHighlight: AnnotationHighlightColor;
  /** Palette colour; built-ins keep their historical colours. */
  color: AnnotationColorName;
  /** CSS class carrying the same colour as the attribute selector. */
  cssClass: string;
};

export const ANNOTATION_DIMENSIONS: readonly AnnotationDimension[] = [
  { key: "sdg", label: "SDG", name: "Sustainable Development Goal", docxHighlight: "cyan", color: "cyan", cssClass: "annotation-sdg" },
  { key: "gad", label: "GAD", name: "Gender and Development", docxHighlight: "yellow", color: "yellow", cssClass: "annotation-gad" },
  { key: "ai", label: "AI", name: "Artificial Intelligence", docxHighlight: "green", color: "green", cssClass: "annotation-ai" },
];

export const ANNOTATION_KEYS: readonly AnnotationKey[] = ANNOTATION_DIMENSIONS.map(dimension => dimension.key);

export function isAnnotationKey(value: unknown): value is AnnotationKey {
  return typeof value === "string" && (ANNOTATION_KEYS as readonly string[]).includes(value);
}

export function getAnnotationDimension(key: unknown): AnnotationDimension | undefined {
  return ANNOTATION_DIMENSIONS.find(dimension => dimension.key === key);
}

/** Minimal shape the palette-aware readers need from a dimension record. */
export type AnnotationDimensionLike = {
  key: string;
  label?: string;
  name?: string;
  color?: unknown;
  docxHighlight?: unknown;
};

/**
 * Import side of the same map. Without configured dimensions only the three
 * built-in highlights come back (historical behaviour); with them, a Word
 * highlight maps to whichever configured dimension carries that palette
 * colour. Any other Word highlight is dropped exactly as before.
 */
export function readAnnotationKeyFromHighlight(
  value: unknown,
  dimensions?: readonly AnnotationDimensionLike[] | null,
): string | null {
  const highlight = canonicalAnnotationColorName(value);
  if (!highlight) return null;
  const list = Array.isArray(dimensions) && dimensions.length
    ? dimensions
    : ANNOTATION_DIMENSIONS;
  return list.find(dimension => annotationDimensionColor(dimension) === highlight)?.key ?? null;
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
 * span that a custom dimension produced. Display names and colours come from
 * program settings.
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

function readMarkKey(node: DefaultTreeAdapterMap["node"]): string | null {
  if (!("attrs" in node)) return null;
  const raw = node.attrs.find(attribute => attribute.name.toLowerCase() === ANNOTATION_ATTRIBUTE)?.value;
  return normalizeAnnotationMarkKey(raw);
}

/** Configured keys in order, or the three built-ins when none are supplied. */
function coverageKeys(dimensions?: readonly AnnotationDimensionLike[] | null): string[] {
  if (Array.isArray(dimensions) && dimensions.length) {
    return dimensions
      .map(dimension => normalizeAnnotationMarkKey(dimension?.key))
      .filter((key): key is string => key !== null);
  }
  return [...ANNOTATION_KEYS];
}

/** Keys present in the HTML, in dimension order, without duplicates. */
export function readAnnotationKeys(
  html: string,
  dimensions?: readonly AnnotationDimensionLike[] | null,
): string[] {
  if (!html || typeof html !== "string" || !ANNOTATION_ATTRIBUTE_RE.test(html)) return [];
  const found = new Set<string>();
  const visit = (node: DefaultTreeAdapterMap["node"]) => {
    const key = readMarkKey(node);
    if (key !== null) found.add(key);
    if ("childNodes" in node) for (const child of node.childNodes) visit(child);
  };
  visit(parseFragment(html));
  return coverageKeys(dimensions).filter(key => found.has(key));
}

/**
 * Per-dimension mark counts for one HTML string. Every reader that needs counts
 * (chair summary, coverage) goes through here so the attribute parsing can never
 * drift from `readAnnotationKeys` / `computeAnnotationCoverage`.
 */
export function countAnnotations(
  html: string,
  dimensions?: readonly AnnotationDimensionLike[] | null,
): Record<string, number> {
  return countMarkKeys(html, new Set(coverageKeys(dimensions)));
}

/**
 * The single parse loop behind `countAnnotations` and the coverage walk. With a
 * scope it reports that scope (zeroed); with `null` it reports every key the HTML
 * actually carries, so marks left behind by a dimension that settings no longer
 * define are still counted instead of silently dropped.
 */
function countMarkKeys(html: string, scope: ReadonlySet<string> | null): Record<string, number> {
  const counts = scope
    ? (Object.fromEntries([...scope].map(key => [key, 0])) as Record<string, number>)
    : {};
  if (!html || typeof html !== "string" || !ANNOTATION_ATTRIBUTE_RE.test(html)) return counts;
  const visit = (node: DefaultTreeAdapterMap["node"]) => {
    const key = readMarkKey(node);
    // Own-property reads only: a key can legitimately be a prototype name
    // (`constructor`, `toString`), and `counts[key]` would otherwise pick up the
    // inherited member instead of a mark count.
    if (key !== null && (scope === null || scope.has(key))) {
      counts[key] = (Object.hasOwn(counts, key) ? counts[key] : 0) + 1;
    }
    if ("childNodes" in node) for (const child of node.childNodes) visit(child);
  };
  visit(parseFragment(html));
  return counts;
}

export type AnnotationCoverage = {
  /** A dimension that appears at least once anywhere in the contents. */
  keys: string[];
  /** Dimensions with no mark anywhere. */
  unmarked: string[];
  /** How many marks each dimension carries across the whole document. */
  counts: Record<string, number>;
  /**
   * Marks whose key is not in the configured dimensions any more (the dimension
   * was deleted, or its marks predate a settings change). They are still on the
   * page, so a reader that shows counts must be able to show them.
   */
  orphans: Record<string, number>;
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
export function computeAnnotationCoverage(
  contents: unknown,
  dimensions?: readonly AnnotationDimensionLike[] | null,
): AnnotationCoverage {
  const keysInScope = coverageKeys(dimensions);
  const counts = Object.fromEntries(keysInScope.map(key => [key, 0])) as Record<string, number>;
  const orphans: Record<string, number> = {};
  let hasContent = false;
  const visit = (value: unknown) => {
    if (typeof value === "string") {
      if (!hasContent && hasReadableText(value)) hasContent = true;
      const fieldCounts = countMarkKeys(value, null);
      for (const key of keysInScope) {
        counts[key] += Object.hasOwn(fieldCounts, key) ? fieldCounts[key] : 0;
      }
      for (const [key, count] of Object.entries(fieldCounts)) {
        // Own-property test on purpose: `key in counts` is true for prototype
        // names (`constructor`), which would drop that mark from both the scoped
        // counts and the orphans.
        if (Object.hasOwn(counts, key)) continue;
        orphans[key] = (Object.hasOwn(orphans, key) ? orphans[key] : 0) + count;
      }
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
  const keys = keysInScope.filter(key => counts[key] > 0);
  return { keys, unmarked: keysInScope.filter(key => counts[key] === 0), counts, orphans, hasContent };
}
