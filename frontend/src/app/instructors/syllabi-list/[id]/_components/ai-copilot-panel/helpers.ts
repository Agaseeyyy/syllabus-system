import { MOCK_SUGGESTIONS } from "./data";
import type { CopilotContext } from "./types";
import type { EditableSyllabusSection } from "../../types";

export function getSuggestions(
  context: CopilotContext,
  selectedOutcomeIds: string[],
) {
  const suggestions = MOCK_SUGGESTIONS[context];

  if (context !== "framework" || selectedOutcomeIds.length === 0) {
    return suggestions;
  }

  const matching = suggestions.filter((suggestion) =>
    suggestion.tags.some((tag) => selectedOutcomeIds.includes(tag)),
  );

  return matching.length > 0 ? matching : suggestions;
}

export function inferCopilotContext(
  section: EditableSyllabusSection | undefined,
): CopilotContext {
  if (!section) return "unsupported";

  const searchable = [
    section.id,
    section.label,
    section.kind === "loop"
      ? section.fields.map((field) => field.name).join(" ")
      : section.field.name,
  ]
    .join(" ")
    .toLowerCase();

  if (hasAny(searchable, ["requirement", "requirements"])) {
    return "requirements";
  }

  if (
    hasAny(searchable, [
      "tlm",
      "teaching learning",
      "teacher learning",
      "learning matrix",
      "weekly plan",
      "week",
      "topics",
      "activities",
    ])
  ) {
    return "tlm";
  }

  if (
    hasAny(searchable, [
      "curriculum framework",
      "framework",
      "program outcome",
      "course outcome",
      "po",
      "co",
      "outcome",
    ])
  ) {
    return "framework";
  }

  return "unsupported";
}

function hasAny(value: string, keywords: string[]) {
  return keywords.some((keyword) => value.includes(keyword));
}
