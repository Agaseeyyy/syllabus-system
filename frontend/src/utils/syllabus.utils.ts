import type {
  EditableSyllabusSection,
  SectionProgress,
  SyllabusContents,
  SyllabusLoopRow,
  TemplateLoop,
  TemplateStructure,
} from "@/app/instructors/syllabi-list/[id]/types";
import { toSafeHeaderCase } from "@/lib/utils";

export const FIXED_LOOP_LENGTHS: Record<string, number> = {
  TLM: 18,
};

export const MIN_LOOP_LENGTHS: Record<string, number> = {
  references: 10,
};

export function getEditableSections(
  structure: TemplateStructure,
): EditableSyllabusSection[] {
  const variableSections =
    structure.variables
      ?.filter((field) => !field.locked)
      .map((field) => ({
        id: field.name,
        label: toSafeHeaderCase(field.name),
        kind: "variable" as const,
        field,
      })) ?? [];

  const loopSections =
    structure.loops?.flatMap((loop) => {
      const fields = getEditableLoopFields(loop);
      if (fields.length === 0) return [];

      return [
        {
          id: loop.name,
          label: toSafeHeaderCase(loop.name),
          kind: "loop" as const,
          fields,
          fixedLength: FIXED_LOOP_LENGTHS[loop.name],
          minLength: MIN_LOOP_LENGTHS[loop.name],
        },
      ];
    }) ?? [];

  return [...variableSections, ...loopSections];
}

export function getEditableLoopFields(loop: TemplateLoop) {
  return loop.fields?.filter((field) => !field.locked) ?? [];
}

export function normalizeDraftContents({
  contents,
  structure,
}: {
  contents: Record<string, unknown>;
  structure: TemplateStructure;
}): SyllabusContents {
  const normalized: SyllabusContents = {};

  for (const variable of structure.variables ?? []) {
    if (variable.locked) continue;
    normalized[variable.name] = toStringValue(contents[variable.name]);
  }

  for (const loop of structure.loops ?? []) {
    const editableFields = getEditableLoopFields(loop);
    if (editableFields.length === 0) continue;

    const rows = Array.isArray(contents[loop.name])
      ? (contents[loop.name] as unknown[])
      : [];

    const normalizedRows = rows.map((row) =>
      normalizeLoopRow(
        row,
        editableFields.map((field) => field.name),
      ),
    );

    const fixedLength = FIXED_LOOP_LENGTHS[loop.name];
    const minLength = MIN_LOOP_LENGTHS[loop.name];
    const fieldNames = editableFields.map((field) => field.name);

    if (typeof fixedLength === "number") {
      normalized[loop.name] = resizeRows(
        normalizedRows,
        fixedLength,
        fieldNames,
      );
      continue;
    }

    normalized[loop.name] =
      typeof minLength === "number"
        ? padRows(normalizedRows, minLength, fieldNames)
        : normalizedRows;
  }

  return normalized;
}

export function buildEmptyLoopRow(fieldNames: string[]): SyllabusLoopRow {
  return Object.fromEntries(fieldNames.map((name) => [name, ""]));
}

export function getSectionProgress(
  section: EditableSyllabusSection,
  contents: SyllabusContents,
): SectionProgress {
  if (section.kind === "variable") {
    const completed = isFilled(contents[section.id]) ? 1 : 0;
    return toProgress(completed, 1);
  }

  const rows = Array.isArray(contents[section.id])
    ? (contents[section.id] as SyllabusLoopRow[])
    : [];
  const total = Math.max(1, rows.length * section.fields.length);
  const completed = rows.reduce((count, row) => {
    return (
      count + section.fields.filter((field) => isFilled(row[field.name])).length
    );
  }, 0);

  return toProgress(completed, total);
}

function normalizeLoopRow(row: unknown, fieldNames: string[]): SyllabusLoopRow {
  const record =
    row && typeof row === "object" && !Array.isArray(row)
      ? (row as Record<string, unknown>)
      : {};

  return Object.fromEntries(
    fieldNames.map((fieldName) => [
      fieldName,
      toStringValue(record[fieldName]),
    ]),
  );
}

function resizeRows(
  rows: SyllabusLoopRow[],
  length: number,
  fieldNames: string[],
) {
  const resized = rows.slice(0, length);
  while (resized.length < length) {
    resized.push(buildEmptyLoopRow(fieldNames));
  }
  return resized;
}

function padRows(
  rows: SyllabusLoopRow[],
  minLength: number,
  fieldNames: string[],
) {
  if (rows.length >= minLength) return rows;
  return resizeRows(rows, minLength, fieldNames);
}

function toStringValue(value: unknown) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  return String(value);
}

function isFilled(value: unknown) {
  return typeof value === "string" && value.trim().length > 0;
}

function toProgress(completed: number, total: number): SectionProgress {
  if (completed === 0) {
    return { completed, total, status: "empty" };
  }

  if (completed >= total) {
    return { completed, total, status: "done" };
  }

  return { completed, total, status: "active" };
}
