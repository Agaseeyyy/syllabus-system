import { z } from "zod";

import { ANNOTATION_DIMENSIONS, ANNOTATION_KEY_SLUG_RE, type AnnotationKey } from "../annotation-dimensions.js";

// PC-configurable highlight dimensions. The stored JSONB array is the source of
// truth for labels/guidance; the Word palette stays in code and only the three
// built-in keys map to a highlight colour.

export const ANNOTATION_MAX_DIMENSIONS = 8;
export const ANNOTATION_MAX_SOURCES = 5;
export const ANNOTATION_SOURCE_MAX_BYTES = 20 * 1024 * 1024;
export const ANNOTATION_SOURCE_MAX_PAGES = 200;
export const ANNOTATION_SOURCE_MAX_CHARS = 200_000;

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

export const AnnotationSourceSchema = z.object({
  kind: z.enum(["url", "pdf"]),
  url: z.string().trim().url("Enter a valid http(s) URL.").max(2000).optional(),
  filename: sanitized(200, "Keep file names to 200 characters.").optional(),
  sha256: z.string().trim().length(64).optional(),
  /** Extracted snapshot used as grounding; never the binary. */
  text: z.string()
    // Newlines are meaningful in an extracted page, so only control characters
    // are stripped. The cap is validated, not applied, so nothing is truncated
    // behind the chair's back.
    .transform(value => String(value ?? "").replace(CONTROL_RE, ""))
    .pipe(z.string().max(ANNOTATION_SOURCE_MAX_CHARS, "A source may store at most 200k characters."))
    .optional(),
  fetchedAt: z.string().trim().max(40).optional(),
  state: z.enum(["pending", "ready", "failed"]).optional(),
  message: sanitized(300, "Keep the note to 300 characters.").optional(),
});

export const AnnotationDimensionConfigSchema = z.object({
  key: AnnotationKeySlugSchema,
  label: sanitized(24, "Keep labels to 24 characters."),
  name: sanitized(80, "Keep names to 80 characters."),
  guidance: z.string()
    .optional()
    .transform(value => sanitizeDimensionText(value))
    .pipe(z.string().max(2000, "Keep guidance to 2000 characters.")),
  sources: z.array(AnnotationSourceSchema).max(ANNOTATION_MAX_SOURCES, "At most 5 sources per dimension.").default([]),
  required: z.boolean().default(false),
  auto: z.boolean().default(true),
  enabled: z.boolean().default(true),
  builtin: z.boolean().default(false),
});

export const AnnotationSettingsSchema = z
  .array(AnnotationDimensionConfigSchema)
  .max(ANNOTATION_MAX_DIMENSIONS, "At most 8 highlight dimensions per program.")
  .refine(list => new Set(list.map(item => item.key)).size === list.length, {
    message: "Each dimension key must be unique.",
    path: ["key"],
  })
  .refine(list => list.some(item => item.enabled), {
    message: "Keep at least one dimension enabled.",
    path: ["enabled"],
  });

export type AnnotationSource = z.infer<typeof AnnotationSourceSchema>;
export type AnnotationDimensionConfig = z.infer<typeof AnnotationDimensionConfigSchema>;

/** Seed config for the three built-in dimensions (an untouched program). */
export function defaultAnnotationDimensions(): AnnotationDimensionConfig[] {
  return ANNOTATION_DIMENSIONS.map(dimension => ({
    key: dimension.key,
    label: dimension.label,
    name: dimension.name,
    guidance: "",
    sources: [],
    required: false,
    auto: true,
    enabled: true,
    builtin: true,
  }));
}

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
  const merged: AnnotationDimensionConfig[] = defaults.map(fallback => {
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
  return merged;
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

// The Word palette only knows the three built-ins; a custom key renders plain.
export function annotationHighlightKey(key: string): AnnotationKey | null {
  return ANNOTATION_DIMENSIONS.some(dimension => dimension.key === key) ? (key as AnnotationKey) : null;
}
