import type { CopilotContext } from "@/modules/syllabus/types/ai";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import { isDraftLandingExcludedSection } from "@/modules/syllabus/utils/syllabus-sections";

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
    section.kind === "variable" ? section.field.name : undefined,
  ]
    .join(" ")
    .toLowerCase();

  if (hasAny(searchable, ["requirement", "requirements", "requir"])) {
    return "requirements";
  }

  if (
    hasAny(searchable, [
      "refer",
      "reference",
      "references",
      "resource",
      "resources",
      "resour",
    ])
  ) {
    return "resources";
  }

  if (
    hasAny(searchable, [
      "tlm",
      "TLM",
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
      "PO",
      "CO",
      "outcome",
    ])
  ) {
    return "framework";
  }

  return "unsupported";
}

/** Inline field AI (regenerate / accept) — template-driven via aiConfig.enabled, fallback to legacy heuristic. */
export function isInlineAiCopilotSection(
  section: EditableSyllabusSection | undefined,
): boolean {
  if (!section) return false;
  const cfg = (section as unknown as { aiConfig?: { enabled?: boolean } })?.aiConfig;
  if (cfg && typeof cfg.enabled === "boolean") {
    if (cfg.enabled === false) return false;
    if (section.kind === "variable" && section.field.locked) return false;
    return true;
  }
  // Fallback for templates without aiConfig: respect locked and legacy heuristic
  if (section.kind === "variable" && section.field.locked) return false;
  return inferCopilotContext(section) !== "unsupported";
}

/** Prefer Curriculum Framework, then other AI-support contexts, then first non-metadata section. */
export function getDraftLandingSectionIndex(
  sections: EditableSyllabusSection[],
): number {
  if (sections.length === 0) return 0;

  const excluded = new Set<number>();
  sections.forEach((s, i) => {
    if (isDraftLandingExcludedSection(s)) excluded.add(i);
  });

  const pick = (
    predicate: (section: EditableSyllabusSection) => boolean,
  ): number => {
    const idx = sections.findIndex(
      (s, i) => !excluded.has(i) && predicate(s),
    );
    return idx;
  };

  const contextOrder: CopilotContext[] = [
    "framework",
    "tlm",
    "requirements",
    "resources",
  ];

  for (const ctx of contextOrder) {
    const idx = pick((s) => inferCopilotContext(s) === ctx);
    if (idx !== -1) return idx;
  }

  const aiIdx = pick((s) => isInlineAiCopilotSection(s));
  if (aiIdx !== -1) return aiIdx;

  const fallback = sections.findIndex((_, i) => !excluded.has(i));
  return fallback !== -1 ? fallback : 0;
}

function hasAny(value: string, keywords: string[]) {
  return keywords.some((keyword) => value.includes(keyword));
}
