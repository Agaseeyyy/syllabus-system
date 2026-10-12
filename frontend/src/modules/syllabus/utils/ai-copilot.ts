import type { CopilotContext } from "@/modules/syllabus/types/ai";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import { isDraftLandingExcludedSection } from "@/modules/syllabus/utils/course-metadata";

function inferCopilotContext(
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
function isInlineAiCopilotSection(
  section: EditableSyllabusSection | undefined,
): boolean {
  if (!section) return false;
  if (section.kind === "loop" && section.fields.every((field) => field.locked)) return false;
  const cfg = (section as unknown as { aiConfig?: { enabled?: boolean } })?.aiConfig;
  if (cfg && typeof cfg.enabled === "boolean") {
    if (cfg.enabled === false) return false;
    if (section.kind === "variable" && section.readOnly) return false;
    return true;
  }
  // Fallback for templates without aiConfig: respect locked and legacy heuristic
  if (section.kind === "variable" && section.readOnly) return false;
  return inferCopilotContext(section) !== "unsupported";
}

/**
 * Full-draft dropdown eligibility — mirrors backend enabled-by-default semantics
 * (!locked && aiConfig?.enabled !== false), excluding course-metadata landing sections.
 * Unlike isInlineAiCopilotSection, absent aiConfig does NOT fall back to the legacy heuristic.
 */
export function isAiCopilotEligibleSection(
  section: EditableSyllabusSection | undefined,
): boolean {
  if (!section) return false;
  if (section.kind === "loop" && section.fields.every((field) => field.locked)) return false;
  if (section.aiConfig?.enabled === false) return false;
  if (section.kind === "variable" && section.readOnly) return false;
  // Sign-off fields carry the author's identity; the copilot must not offer them.
  if (section.kind === "variable" && section.field.binding === "sign_off") return false;
  return !isDraftLandingExcludedSection(section);
}

/** Prefer Curriculum Framework, then other AI-support contexts, then first non-metadata section. */
export function getDraftLandingSectionIndex(
  sections: EditableSyllabusSection[],
): number {
  if (sections.length === 0) return 0;

  for (const section of sections) {
    if (isInlineAiCopilotSection(section)) return sections.indexOf(section);
  }
  return 0;
}

function hasAny(value: string, keywords: string[]) {
  return keywords.some((keyword) => value.includes(keyword));
}
