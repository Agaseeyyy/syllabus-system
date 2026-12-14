import { z } from "zod";

import {
  ANNOTATION_COLOR_NAMES,
  ANNOTATION_DIMENSIONS,
  ANNOTATION_KEY_SLUG_RE,
  annotationDimensionColor,
  firstUnusedAnnotationColor,
  isAnnotationColorName,
  type AnnotationColorName,
  type AnnotationDimensionLike,
} from "../annotation-dimensions.js";

// PC-configurable highlight dimensions. The stored JSONB array is the source of
// truth for labels/guidance and each dimension's palette colour; the palette
// itself (Word highlight names + CSS pairs) stays in shared code.

// One dimension per palette colour, so the cap is the palette size: a
// dimension beyond the palette could not get a colour of its own.
export const ANNOTATION_MAX_DIMENSIONS = ANNOTATION_COLOR_NAMES.length;

/** A configured dimension key: lowercase slug, 2-32 chars. */
export function isAnnotationSlug(value: unknown): value is string {
  return typeof value === "string" && ANNOTATION_KEY_SLUG_RE.test(value);
}

const TAG_RE = /<[^>]*>/g;
// Control characters (except tab/newline) never belong in stored copy.
const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/**
 * Stored copy reaches the model prompt and the settings UI, so it is stripped
 * of markup and control characters before it is validated. It is NOT capped
 * here: an over-long value is refused by the schema, never silently truncated.
 */
export function sanitizeDimensionText(value: unknown): string {
  return String(value ?? "")
    .replace(TAG_RE, " ")
    .replace(CONTROL_RE, "")
    .replace(/\s+/g, " ")
    .trim();
}

const sanitized = (max: number, message: string) =>
  z.string().transform(sanitizeDimensionText).pipe(
    z.string().min(1, "This field cannot be empty.").max(max, message),
  );

export const AnnotationKeySlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(ANNOTATION_KEY_SLUG_RE, "Use 2-32 lowercase letters, digits or underscores, starting with a letter.");

export const AnnotationDimensionConfigSchema = z.object({
  key: AnnotationKeySlugSchema,
  label: sanitized(24, "Keep labels to 24 characters."),
  name: sanitized(80, "Keep names to 80 characters."),
  // Palette names only. Optional so rows stored before colours existed still
  // parse; mergeAnnotationDimensions fills the effective colour. The retired
  // `grey` name (never a valid Word highlight) reads as `lightGray`.
  color: z.preprocess(
    value => (typeof value === "string" && value.trim().toLowerCase() === "grey" ? "lightGray" : value),
    z.enum(ANNOTATION_COLOR_NAMES as [AnnotationColorName, ...AnnotationColorName[]]).optional(),
  ),
  guidance: z.string()
    .optional()
    .transform(value => sanitizeDimensionText(value))
    .pipe(z.string().max(2000, "Keep guidance to 2000 characters.")),
  auto: z.boolean().default(true),
  enabled: z.boolean().default(true),
  builtin: z.boolean().default(false),
});

export const AnnotationSettingsSchema = z
  .array(AnnotationDimensionConfigSchema)
  .max(ANNOTATION_MAX_DIMENSIONS, `At most ${ANNOTATION_MAX_DIMENSIONS} highlight dimensions per program.`)
  .refine(list => new Set(list.map(item => item.key)).size === list.length, {
    message: "Each dimension key must be unique.",
    path: ["key"],
  })
  .refine(list => list.some(item => item.enabled), {
    message: "Keep at least one dimension enabled.",
    path: ["enabled"],
  })
  .refine(list => {
    const colours = list.filter(item => item.color).map(item => item.color);
    return new Set(colours).size === colours.length;
  }, {
    message: "Each highlight colour can be used by only one dimension.",
    path: ["color"],
  });

type ParsedAnnotationDimensionConfig = z.infer<typeof AnnotationDimensionConfigSchema>;

/** Effective dimension config: `color` is always filled by the merge/defaults. */
export type AnnotationDimensionConfig = Omit<ParsedAnnotationDimensionConfig, "color"> & { color: AnnotationColorName };

/** Seed config for the three built-in dimensions (an untouched program). */
export function defaultAnnotationDimensions(): AnnotationDimensionConfig[] {
  return ANNOTATION_DIMENSIONS.map(dimension => ({
    key: dimension.key,
    label: dimension.label,
    name: dimension.name,
    color: dimension.color,
    guidance: "",
    auto: true,
    enabled: true,
    builtin: true,
  }));
}

const BUILTIN_COLORS: ReadonlyMap<string, AnnotationColorName> = new Map(
  ANNOTATION_DIMENSIONS.map(dimension => [dimension.key as string, dimension.color]),
);

const isBuiltinKey = (key: string) => ANNOTATION_DIMENSIONS.some(dimension => dimension.key === key);

/**
 * Effective dimensions for a program: defaults when the column is empty, and
 * built-ins are restored (defaults + stored overrides) when a stored array is
 * partial, so a program can never lose the three keys the DOCX palette maps.
 */
export function mergeAnnotationDimensions(stored: unknown): AnnotationDimensionConfig[] {
  const defaults = defaultAnnotationDimensions();
  const list = Array.isArray(stored) ? stored : [];
  const parsed = list
    .map(item => AnnotationDimensionConfigSchema.safeParse(item))
    .filter(result => result.success)
    .map(result => result.data);
  if (parsed.length === 0) return defaults;

  const byKey = new Map(parsed.map(item => [item.key, item]));
  const merged: ParsedAnnotationDimensionConfig[] = defaults.map(fallback => {
    const storedItem = byKey.get(fallback.key);
    return storedItem ? { ...storedItem, builtin: true } : fallback;
  });
  for (const item of parsed) {
    if (!isBuiltinKey(item.key) && !merged.some(entry => entry.key === item.key)) {
      merged.push({ ...item, builtin: false });
    }
  }
  // No truncation: callers validate the merged length and refuse the write
  // instead of silently dropping configured dimensions.
  return resolveDimensionColors(merged);
}

/**
 * Fills each dimension's effective colour in merged order: the stored palette
 * colour wins (legacy rows fall back to the built-in default, then to the
 * first unused palette colour); a colour already taken by an earlier
 * dimension is reassigned to the first unused one, lightGray when the palette
 * is exhausted. Writes therefore never store two dimensions on one colour while
 * the list fits the palette.
 */
function resolveDimensionColors(dimensions: ParsedAnnotationDimensionConfig[]): AnnotationDimensionConfig[] {
  const used = new Set<AnnotationColorName>();
  return dimensions.map(item => {
    const desired = isAnnotationColorName(item.color) ? item.color : BUILTIN_COLORS.get(item.key);
    const color = desired && !used.has(desired)
      ? desired
      : firstUnusedAnnotationColor(used) ?? "lightGray";
    used.add(color);
    return { ...item, color };
  });
}

/**
 * Clamp a stored value that predates the cap. Built-ins come first so the Word
 * palette always survives, then customs in their stored order. The caller gets
 * `overflow` so the UI can say the row is oversized instead of loading it
 * silently.
 */
export function clampAnnotationDimensions(
  dimensions: AnnotationDimensionConfig[],
  max: number = ANNOTATION_MAX_DIMENSIONS,
): { dimensions: AnnotationDimensionConfig[]; overflow: boolean; dropped: number } {
  if (dimensions.length <= max) return { dimensions, overflow: false, dropped: 0 };
  const ordered = [
    ...dimensions.filter(item => isBuiltinKey(item.key)),
    ...dimensions.filter(item => !isBuiltinKey(item.key)),
  ];
  return { dimensions: ordered.slice(0, max), overflow: true, dropped: dimensions.length - max };
}

/** Dimensions the AI pass may mark: enabled AND auto. */
export function autoAnnotationDimensions(dimensions: AnnotationDimensionConfig[] = []) {
  return dimensions.filter(dimension => dimension.enabled && dimension.auto);
}

export type AnnotationFieldError = { path: string; message: string };

/** Flattens a ZodError into field-level messages (never raw JSON). */
export function annotationFieldErrors(error: z.ZodError): AnnotationFieldError[] {
  return error.issues.map(issue => ({
    path: issue.path.length ? issue.path.join(".") : "dimensions",
    message: issue.message,
  }));
}

/**
 * Word highlight colour name for a dimension key. With configured dimensions
 * a custom key resolves to its palette colour; without them only the three
 * built-ins resolve (historical behaviour for unconfigured callers).
 */
export function annotationHighlightKey(
  key: string,
  dimensions?: readonly AnnotationDimensionLike[] | null,
): AnnotationColorName | null {
  if (Array.isArray(dimensions) && dimensions.length) {
    const dimension = dimensions.find(entry => entry.key === key);
    return dimension ? annotationDimensionColor(dimension) : null;
  }
  return ANNOTATION_DIMENSIONS.some(dimension => dimension.key === key)
    ? annotationDimensionColor(ANNOTATION_DIMENSIONS.find(dimension => dimension.key === key))
    : null;
}
