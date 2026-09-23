import type { TemplateLoop } from "@/modules/syllabus/types/syllabus";

function isTemplateControlField(name: string) {
  return String(name ?? "").startsWith("show_");
}

/**
 * Why: single structural rule — locked anchor + unlocked target. Name-agnostic.
 */
export function isAnchorBasedLoop(loop: TemplateLoop): boolean {
  const fields = (loop.fields ?? []) as Array<{ locked?: boolean; name?: string }>;
  const lockedCount = fields.filter((f) => f && f.locked).length;
  const unlockedCount = fields.filter((f) => f && !f.locked && !isTemplateControlField(f.name ?? "")).length;
  return lockedCount > 0 && unlockedCount > 0;
}

export function findAnchorField(loop: TemplateLoop) {
  const fields = loop.fields ?? [];
  return fields.find((f) => f && f.locked && (f as { name?: string }).name) ?? null;
}
