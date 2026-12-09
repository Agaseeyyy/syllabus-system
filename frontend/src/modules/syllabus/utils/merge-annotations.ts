type ContentsLike = Record<string, unknown>;

function isRow(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function mergeCell(current: unknown, snapshot: unknown, annotated: unknown): unknown {
  if (typeof annotated !== "string") return current;
  // The pass only adds spans, so an untouched field (current === snapshot) takes
  // the annotated value. A field edited during the model call keeps the user's
  // text: their keystrokes are newer than the pass's snapshot.
  return current === snapshot ? annotated : current;
}

/**
 * Applies only the annotation spans the pass added, onto the live form values.
 * Never resets the form, so anything typed while the model ran survives.
 */
export function mergeAddedAnnotations(
  current: ContentsLike,
  snapshot: ContentsLike,
  annotated: ContentsLike,
): ContentsLike {
  const next: ContentsLike = { ...current };
  for (const [key, annotatedValue] of Object.entries(annotated)) {
    if (key.startsWith("_")) continue;
    const before = snapshot?.[key];
    const live = current?.[key];
    if (typeof annotatedValue === "string") {
      next[key] = mergeCell(live, before, annotatedValue);
      continue;
    }
    if (Array.isArray(annotatedValue) && Array.isArray(live)) {
      const beforeRows = Array.isArray(before) ? before : [];
      next[key] = live.map((row, index) => {
        if (!isRow(row)) return row;
        const annotatedRow = annotatedValue[index];
        if (!isRow(annotatedRow)) return row;
        const merged = { ...row };
        for (const [field, annotatedCell] of Object.entries(annotatedRow)) {
          merged[field] = mergeCell(row[field], beforeRows[index]?.[field], annotatedCell);
        }
        return merged;
      });
    }
  }
  return next;
}
