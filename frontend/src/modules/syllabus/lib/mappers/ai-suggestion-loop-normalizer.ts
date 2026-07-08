import type {
  SyllabusContents,
  SyllabusLoopRow,
  TemplateStructure,
} from "@/modules/syllabus/types/syllabus";
import {
  CARE_WEEK_ROW_TYPE,
  FIXED_LOOP_LENGTHS,
  MAX_LOOP_LENGTHS,
  MIN_LOOP_LENGTHS,
  NORMAL_ROW_TYPE,
  ROW_TYPE_FIELD,
} from "@/modules/syllabus/lib/constants/loop";
import {
  buildEmptyLoopRow,
  supportsCareWeekRows,
} from "@/modules/syllabus/lib/helpers/syllabus-contents";
import { getEditableLoopFields } from "@/modules/syllabus/lib/helpers/syllabus-sections";

export function getLoop(structure: TemplateStructure, name: string) {
  return structure.loops?.find((loop) => loop.name === name);
}

export function loopSupportsCareWeek(structure: TemplateStructure, name: string) {
  const loop = getLoop(structure, name);
  return loop ? supportsCareWeekRows(loop) : false;
}

export function fieldNamesForLoop(
  structure: TemplateStructure,
  loopName: string,
  contents: SyllabusContents,
): string[] {
  const loop = getLoop(structure, loopName);
  const structured = loop
    ? getEditableLoopFields(loop).map((field) => field.name)
    : [];

  if (structured.length > 0) return structured;

  const rows = contents[loopName];
  const first = Array.isArray(rows) ? rows[0] : undefined;
  if (first && typeof first === "object") {
    return Object.keys(first as SyllabusLoopRow);
  }

  return [];
}

export function normalizeLoopRowFromAi(
  row: unknown,
  fieldNames: string[],
  supportsCareWeek = false,
): SyllabusLoopRow {
  const record =
    row && typeof row === "object" && !Array.isArray(row)
      ? (row as Record<string, unknown>)
      : {};
  const base = buildEmptyLoopRow(fieldNames);

  for (const fieldName of fieldNames) {
    const raw = record[fieldName];
    base[fieldName] =
      raw === null || raw === undefined ? "" : String(raw);
  }

  if (supportsCareWeek) {
    base[ROW_TYPE_FIELD] =
      record[ROW_TYPE_FIELD] === CARE_WEEK_ROW_TYPE
        ? CARE_WEEK_ROW_TYPE
        : NORMAL_ROW_TYPE;
  }

  return base;
}

export function resizeLoopRows(
  rows: SyllabusLoopRow[],
  length: number,
  fieldNames: string[],
  emptyRowOptions?: { rowType?: string },
): SyllabusLoopRow[] {
  const resized = rows.slice(0, length);

  while (resized.length < length) {
    resized.push(buildEmptyLoopRow(fieldNames, emptyRowOptions));
  }

  return resized;
}

export function padLoopRows(
  rows: SyllabusLoopRow[],
  minLength: number,
  fieldNames: string[],
  emptyRowOptions?: { rowType?: string },
): SyllabusLoopRow[] {
  if (rows.length >= minLength) return rows;
  return resizeLoopRows(rows, minLength, fieldNames, emptyRowOptions);
}

export function existingHasContent(value: SyllabusContents[string] | undefined) {
  if (typeof value === "string") return value.trim().length > 0;
  if (!Array.isArray(value)) return false;

  return value.some((row) =>
    Object.values(row as SyllabusLoopRow).some(
      (cell) => typeof cell === "string" && cell.trim().length > 0,
    ),
  );
}

export function incomingHasContent(incoming: string | SyllabusLoopRow[]) {
  if (typeof incoming === "string") return incoming.trim().length > 0;

  return incoming.some((row) =>
    Object.values(row as SyllabusLoopRow).some(
      (cell) => typeof cell === "string" && cell.trim().length > 0,
    ),
  );
}
