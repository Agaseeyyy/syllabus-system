import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import type { SyllabusContents } from "@/modules/syllabus/types/syllabus";
import { isInlineAiCopilotSection } from "@/modules/syllabus/lib/helpers/ai-copilot";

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
