import {
  ANNOTATION_DIMENSIONS,
  getAnnotationDimension,
  type AnnotationDimensionLike,
} from "@syllabus-system/shared";

/**
 * One-line counts for the auto-highlight toast, in configured-dimension
 * order with each dimension's label ("SDG 2 · GAD 0 · AI 1 · DEI 3").
 * Dimensions with no applied marks still read 0. Applied keys the configured
 * list does not name (settings not loaded on this surface) are appended
 * after the built-ins rather than dropped, so a custom count never vanishes.
 */
export function annotationAppliedSummary(
  applied: Record<string, number>,
  dimensions?: readonly AnnotationDimensionLike[] | null,
): string {
  const ordered = new Map<string, string>();
  const source = dimensions?.length ? dimensions : ANNOTATION_DIMENSIONS;
  for (const dimension of source) {
    const key = typeof dimension?.key === "string" ? dimension.key.trim().toLowerCase() : "";
    if (key && !ordered.has(key)) {
      ordered.set(key, dimension.label?.trim() ? dimension.label : key);
    }
  }
  for (const key of Object.keys(applied)) {
    if (!ordered.has(key)) ordered.set(key, getAnnotationDimension(key)?.label ?? key);
  }
  return [...ordered.entries()]
    .map(([key, label]) => `${label} ${applied[key] ?? 0}`)
    .join(" · ");
}
