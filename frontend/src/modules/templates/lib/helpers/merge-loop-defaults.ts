import { cloneLockedValue } from "@/modules/templates/lib/helpers/value-utils";

export function mergeLoopDefaults(
  extractedRows: Array<Record<string, unknown>>,
  storedRows: Array<Record<string, unknown>>,
) {
  const maxLength = Math.max(extractedRows.length, storedRows.length);
  const merged: Array<Record<string, unknown>> = [];

  for (let index = 0; index < maxLength; index++) {
    merged.push(
      mergeLoopRowDefaults(
        extractedRows[index] ?? {},
        storedRows[index] ?? {},
      ),
    );
  }

  return merged.filter((row) => Object.keys(row).length > 0);
}

export function mergeLoopRowDefaults(
  extractedRow: Record<string, unknown>,
  storedRow: Record<string, unknown>,
) {
  const merged = cloneLockedValue(extractedRow) as Record<string, unknown>;

  for (const [key, storedValue] of Object.entries(storedRow)) {
    const extractedValue = merged[key];

    if (Array.isArray(extractedValue) && Array.isArray(storedValue)) {
      merged[key] = mergeLoopDefaults(
        extractedValue as Array<Record<string, unknown>>,
        storedValue as Array<Record<string, unknown>>,
      );
      continue;
    }

    merged[key] = cloneLockedValue(storedValue);
  }

  return merged;
}
