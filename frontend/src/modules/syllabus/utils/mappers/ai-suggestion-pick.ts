import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import type { SyllabusContents } from "@/modules/syllabus/types/syllabus";
import { isAiCopilotEligibleSection } from "@/modules/syllabus/utils/ai-copilot";
import { isAiEditableTemplateField } from "@syllabus-system/shared";
import { hasAiContentChanges } from "@/modules/syllabus/utils/ai-field-content";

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

/** Drop metadata / landing sections — same eligibility predicate as the full-draft dropdown (aiConfig-driven, not the legacy heuristic). */
export function filterSuggestionToAiCopilotEligibleSections(
  suggestion: AiSuggestionPayload,
  sections: EditableSyllabusSection[],
  currentContents?: SyllabusContents,
): AiSuggestionPayload {
  const byId = new Map(sections.map((s) => [s.id, s]));
  const out: AiSuggestionPayload = {};

  for (const [key, value] of Object.entries(suggestion)) {
    if (value === undefined) continue;
    const sec = byId.get(key);
    if (!sec || !isAiCopilotEligibleSection(sec)) continue;
    if (currentContents) {
      const fields = sec.kind === "loop" ? sec.fields.filter(field => isAiEditableTemplateField(field)).map(field => field.name) : undefined;
      if (!hasAiContentChanges(currentContents[key], value, fields)) continue;
    }
    out[key] = value as SyllabusContents[string];
  }

  return out;
}
