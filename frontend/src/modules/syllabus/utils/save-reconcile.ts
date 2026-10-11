import type { SyllabusContents, SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";

// WHY: after a save resolves we must know which sections the user changed while the
// request was in flight (so the canonical response does not clobber them) versus
// which are genuinely saved. Structural equality, not reference equality.

function scalar(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

function rowEquals(a: SyllabusLoopRow | undefined, b: SyllabusLoopRow | undefined): boolean {
  if (a === b) return true;
  const left = a ?? {};
  const right = b ?? {};
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) {
    if (!sectionEquals(left[key], right[key])) return false;
  }
  return true;
}

export function sectionEquals(
  a: SyllabusContents[string] | undefined,
  b: SyllabusContents[string] | undefined,
): boolean {
  if (a === b) return true;
  const aArray = Array.isArray(a);
  const bArray = Array.isArray(b);
  if (aArray || bArray) {
    if (!aArray || !bArray) return false;
    const left = (a as SyllabusLoopRow[]) ?? [];
    const right = (b as SyllabusLoopRow[]) ?? [];
    if (left.length !== right.length) return false;
    return left.every((row, index) => rowEquals(row, right[index]));
  }
  return scalar(a) === scalar(b);
}

/** Keys whose value differs between the captured snapshot and the latest editor state. */
export function changedSectionKeys(
  submitted: SyllabusContents,
  latest: SyllabusContents,
): string[] {
  const keys = new Set([...Object.keys(submitted ?? {}), ...Object.keys(latest ?? {})]);
  const changed: string[] = [];
  for (const key of keys) {
    if (!sectionEquals(submitted?.[key], latest?.[key])) changed.push(key);
  }
  return changed;
}
