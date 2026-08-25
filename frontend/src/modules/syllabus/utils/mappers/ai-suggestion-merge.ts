import type {
  SyllabusContents,
  TemplateStructure,
} from "@/modules/syllabus/types/syllabus";
import {
  FIXED_LOOP_LENGTHS,
  MAX_LOOP_LENGTHS,
  MIN_LOOP_LENGTHS,
  NORMAL_ROW_TYPE,
} from "@/modules/syllabus/lib/constants";
import { collapseCurriculumPoCoLoopRows } from "@/modules/syllabus/utils/curriculum-matrix";
import type { AiSuggestionPayload } from "@/modules/syllabus/utils/mappers/ai-suggestion-pick";
import {
  fieldNamesForLoop,
  loopSupportsCareWeek,
  normalizeLoopRowFromAi,
  resizeLoopRows,
  padLoopRows,
  existingHasContent,
  incomingHasContent,
} from "@/modules/syllabus/utils/mappers/ai-suggestion-loop-normalizer";

export function mergeAiSuggestion(
  contents: SyllabusContents,
  suggestion: AiSuggestionPayload,
  structure: TemplateStructure,
  protectedKeys: string[] = [],
): SyllabusContents {
  const next = { ...contents };
  const protectedSet = new Set(protectedKeys);

  for (const [key, value] of Object.entries(suggestion)) {
    if (value === undefined) continue;
    // Locked template keys are never overwritten by AI suggestions.
    if (protectedSet.has(key)) continue;

    if (typeof value === "string") {
      next[key] = value;
      continue;
    }

    if (Array.isArray(value)) {
      if (value.length === 0) continue;

      const fieldNames = fieldNamesForLoop(structure, key, contents);
      const supportsCareWeek = loopSupportsCareWeek(structure, key);
      if (fieldNames.length === 0) {
        next[key] = value as SyllabusContents[string];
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

      // A suggestion that supplies rows owns the whole loop: replace rows
      // wholesale so stale cells/rows from a previous draft cannot survive.
      const incomingRows =
        collapsedRows.length > 0 ? collapsedRows : normalizedRows;

      const fixedLength = FIXED_LOOP_LENGTHS[key];
      const minLength = MIN_LOOP_LENGTHS[key];
      const maxLength = MAX_LOOP_LENGTHS[key];
      const emptyRowOptions = supportsCareWeek
        ? { rowType: NORMAL_ROW_TYPE }
        : undefined;

      if (typeof fixedLength === "number") {
        next[key] = resizeLoopRows(
          incomingRows,
          fixedLength,
          fieldNames,
          emptyRowOptions,
        );
      } else {
        let rows =
          typeof minLength === "number"
            ? padLoopRows(
                incomingRows,
                minLength,
                fieldNames,
                emptyRowOptions,
              )
            : incomingRows;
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
