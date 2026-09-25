import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";
import { ROW_TYPE_FIELD } from "@/modules/syllabus/lib/constants";

export function buildEmptyLoopRow(
  fieldNames: string[],
  options?: { rowType?: string },
): SyllabusLoopRow {
  const row = Object.fromEntries(fieldNames.map((name) => [name, ""]));
  if (options?.rowType) {
    row[ROW_TYPE_FIELD] = options.rowType;
  }
  return row;
}

export function toStringValue(value: unknown) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  return String(value);
}
