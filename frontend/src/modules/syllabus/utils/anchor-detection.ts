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

// Backward compat aliases
export function isPoAnchoredLoop(loop: TemplateLoop): boolean {
  return isAnchorBasedLoop(loop);
}
export function findPoAnchorField(loop: TemplateLoop) {
  return findAnchorField(loop);
}

// Deprecated stubs kept for import compat
export function hasMatrixMetadata(): boolean {
  return false;
}
export function snapshotLooksLikePo(): boolean {
  return false;
}
export function getLockedUnlockedCounts(loop: TemplateLoop) {
  const fields = (loop.fields ?? []) as Array<{ locked?: boolean; name?: string }>;
  return {
    lockedCount: fields.filter((f) => f && f.locked).length,
    unlockedCount: fields.filter((f) => f && !f.locked && !isTemplateControlField(f.name ?? "")).length,
  };
}
export function isPoNameFallback(): boolean {
  return false;
}

export const PO_ANCHOR_VALUE_REGEX = /PO\s*\d+\s*:/i; // value-based anchor code (locked cell value)
export const PO_LOOP_NAME_REGEX = /(?:)/; // deprecated: name-based removed
const PO_ANCHOR_VALUE_PATTERN = PO_ANCHOR_VALUE_REGEX;
const PO_LOOP_NAME_PATTERN = PO_LOOP_NAME_REGEX;
// deprecated field-name pattern removed
