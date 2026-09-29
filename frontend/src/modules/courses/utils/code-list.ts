/**
 * Placements store prerequisite/co-requisite course codes as one
 * comma-separated string (what every syllabus/template consumer reads),
 * while the forms edit arrays.
 */

/** Split a stored CSV into trimmed codes, dropping empties. */
export function parseCodeList(value: unknown): string[] {  if (Array.isArray(value)) {
    return value.filter((v): v is string => typeof v === "string" && !!v.trim());
  }
  if (typeof value !== "string") return [];
  return value
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

/** Serialize form codes back to the stored CSV (null when empty). */
export function serializeCodeList(codes: string[]): string | null {
  const cleaned = parseCodeList(codes);
  return cleaned.length > 0 ? cleaned.join(", ") : null;
}
