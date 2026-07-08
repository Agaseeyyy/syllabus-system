import type {
  SyllabusContents,
  TemplateStructure,
} from "@/modules/syllabus/types/syllabus";
import {
  FIXED_LOOP_LENGTHS,
  MAX_LOOP_LENGTHS,
  MIN_LOOP_LENGTHS,
  NORMAL_ROW_TYPE,
} from "@/modules/syllabus/lib/constants/loop";
import { collapseCurriculumPoCoLoopRows } from "@/modules/syllabus/lib/helpers/curriculum-matrix";
import type { AiSuggestionPayload } from "@/modules/syllabus/lib/mappers/ai-suggestion-pick";
import {
  existingHasContent,
  fieldNamesForLoop,
  incomingHasContent,
  loopSupportsCareWeek,
  normalizeLoopRowFromAi,
  padLoopRows,
  resizeLoopRows,
} from "@/modules/syllabus/lib/mappers/ai-suggestion-loop-normalizer";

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
