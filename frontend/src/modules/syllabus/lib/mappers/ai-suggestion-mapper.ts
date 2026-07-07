import type {
  EditableSyllabusSection,
  SyllabusContents,
  SyllabusLoopRow,
  TemplateStructure,
} from "@/modules/syllabus/types";
import { isInlineAiCopilotSection } from "@/modules/syllabus/lib/helpers/ai-copilot-helpers";
import {
  buildEmptyLoopRow,
  CARE_WEEK_ROW_TYPE,
  collapseCurriculumPoCoLoopRows,
  FIXED_LOOP_LENGTHS,
  MAX_LOOP_LENGTHS,
  MIN_LOOP_LENGTHS,
  NORMAL_ROW_TYPE,
  ROW_TYPE_FIELD,
  getEditableLoopFields,
  supportsCareWeekRows,
} from "@/shared/utils/syllabus-utils";

/** Keys match template JSON output from the API (variable strings + loop row arrays). */
export type AiSuggestionPayload = Partial<SyllabusContents>;

/** Keep only keys that exist in the syllabus editor (editable section ids). */
export function pickEditableSuggestionKeys(
  suggestion: AiSuggestionPayload,
  editableSectionIds: ReadonlySet<string>,
): AiSuggestionPayload {
  const out: AiSuggestionPayload = {};

  for (const [key, value] of Object.entries(suggestion)) {
    if (!editableSectionIds.has(key) || value === undefined) continue;
    out[key] = value as SyllabusContents[string];
  }

  return out;
}

/** Drop metadata / source-of-truth sections — only framework, TLM, requirements, resources (inferCopilotContext). */
export function filterSuggestionToInlineAiCopilotSections(
  suggestion: AiSuggestionPayload,
  sections: EditableSyllabusSection[],
): AiSuggestionPayload {
  const byId = new Map(sections.map((s) => [s.id, s]));
  const out: AiSuggestionPayload = {};

  for (const [key, value] of Object.entries(suggestion)) {
    if (value === undefined) continue;
    const sec = byId.get(key);
    if (!sec || !isInlineAiCopilotSection(sec)) continue;
    out[key] = value as SyllabusContents[string];
  }

  return out;
}

export function mergeAiSuggestion(
  contents: SyllabusContents,
  suggestion: AiSuggestionPayload,
  structure: TemplateStructure,
): SyllabusContents {
  const next = { ...contents };

  for (const [key, value] of Object.entries(suggestion)) {
    if (value === undefined) continue;

    if (typeof value === "string") {
      next[key] = value;
      continue;
    }

    if (Array.isArray(value)) {
      const fieldNames = fieldNamesForLoop(structure, key, contents);
      const supportsCareWeek = loopSupportsCareWeek(structure, key);
      if (fieldNames.length === 0) {
        next[key] = value as SyllabusLoopRow[];
        continue;
      }

      const normalizedRows = value.map((row) =>
        normalizeLoopRowFromAi(row, fieldNames, supportsCareWeek),
      );

      const collapsedRows = collapseCurriculumPoCoLoopRows(
        key,
        normalizedRows,
        fieldNames,
      );

      const fixedLength = FIXED_LOOP_LENGTHS[key];
      const minLength = MIN_LOOP_LENGTHS[key];
      const maxLength = MAX_LOOP_LENGTHS[key];
      const emptyRowOptions = supportsCareWeek
        ? { rowType: NORMAL_ROW_TYPE }
        : undefined;

      if (typeof fixedLength === "number") {
        next[key] = resizeLoopRows(
          collapsedRows,
          fixedLength,
          fieldNames,
          emptyRowOptions,
        );
      } else {
        let rows =
          typeof minLength === "number"
            ? padLoopRows(
                collapsedRows,
                minLength,
                fieldNames,
                emptyRowOptions,
              )
            : collapsedRows;
        if (typeof maxLength === "number" && rows.length > maxLength) {
          rows = rows.slice(0, maxLength);
        }
        next[key] = rows;
      }
    }
  }

  return next;
}

export function hasExistingAiTargets(
  contents: SyllabusContents,
  suggestion: AiSuggestionPayload,
): boolean {
  for (const [key, incoming] of Object.entries(suggestion)) {
    if (incoming === undefined) continue;
    if (!existingHasContent(contents[key])) continue;
    if (!incomingHasContent(incoming)) continue;
    return true;
  }

  return false;
}

function getLoop(structure: TemplateStructure, name: string) {
  return structure.loops?.find((loop) => loop.name === name);
}

function loopSupportsCareWeek(structure: TemplateStructure, name: string) {
  const loop = getLoop(structure, name);
  return loop ? supportsCareWeekRows(loop) : false;
}

function fieldNamesForLoop(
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

function normalizeLoopRowFromAi(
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

function resizeLoopRows(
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

function padLoopRows(
  rows: SyllabusLoopRow[],
  minLength: number,
  fieldNames: string[],
  emptyRowOptions?: { rowType?: string },
): SyllabusLoopRow[] {
  if (rows.length >= minLength) return rows;
  return resizeLoopRows(rows, minLength, fieldNames, emptyRowOptions);
}

function existingHasContent(value: SyllabusContents[string] | undefined) {
  if (typeof value === "string") return value.trim().length > 0;
  if (!Array.isArray(value)) return false;

  return value.some((row) =>
    Object.values(row as SyllabusLoopRow).some(
      (cell) => typeof cell === "string" && cell.trim().length > 0,
    ),
  );
}

function incomingHasContent(incoming: string | SyllabusLoopRow[]) {
  if (typeof incoming === "string") return incoming.trim().length > 0;

  return incoming.some((row) =>
    Object.values(row as SyllabusLoopRow).some(
      (cell) => typeof cell === "string" && cell.trim().length > 0,
    ),
  );
}
