import type { TemplateLoop, SyllabusContents } from "@/modules/syllabus/types/syllabus";

const PO_ANCHOR_VALUE_PATTERN = /PO\s*\d+\s*:/i;
const PO_LOOP_NAME_PATTERN = /program.?outcome/i;
const OUTCOME_ANCHOR_FIELD_PATTERN = /^outcome|program.?outcome/i;

function isTemplateControlField(name: string) {
  return String(name ?? "").startsWith("show_");
}

export function hasMatrixMetadata(loop: TemplateLoop): boolean {
  const protectedCols = (loop as unknown as { protectedColIndices?: unknown }).protectedColIndices;
  if (Array.isArray(protectedCols) && protectedCols.length > 0) return true;
  const rowSpan = Number((loop.source as { rowSpan?: unknown } | undefined)?.rowSpan ?? (loop as unknown as { rowSpan?: unknown }).rowSpan);
  if (Number.isInteger(rowSpan) && rowSpan > 1) return true;
  if ((loop.source as { tableBlockId?: unknown } | undefined)?.tableBlockId) return true;
  return false;
}

export function snapshotLooksLikePo(snapshotRows: unknown): boolean {
  if (!Array.isArray(snapshotRows) || snapshotRows.length === 0) return false;
  const sample = snapshotRows.slice(0, Math.min(snapshotRows.length, 5));
  for (const row of sample) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    for (const val of Object.values(row as Record<string, unknown>)) {
      if (typeof val === "string" && PO_ANCHOR_VALUE_PATTERN.test(val)) return true;
      if (typeof val === "string" && /PO\s*\d+/i.test(val) && val.trim().length > 3 && val.includes(":")) return true;
    }
  }
  return false;
}

export function getLockedUnlockedCounts(loop: TemplateLoop) {
  const fields = (loop.fields ?? []) as Array<{ locked?: boolean; name?: string }>;
  const lockedCount = fields.filter((f) => f && f.locked).length;
  const unlockedCount = fields.filter((f) => f && !f.locked && !isTemplateControlField(f.name ?? "")).length;
  return { lockedCount, unlockedCount };
}

export function isPoNameFallback(loop: TemplateLoop): boolean {
  const nameLabel = `${loop.name ?? ""} ${loop.label ?? ""}`;
  if (PO_LOOP_NAME_PATTERN.test(nameLabel)) return true;
  return ((loop.fields ?? []) as Array<{ name?: string; label?: string }>).some(
    (f) => f && OUTCOME_ANCHOR_FIELD_PATTERN.test(`${f.name ?? ""} ${f.label ?? ""}`),
  );
}

export function isAnchorBasedLoop(loop: TemplateLoop, snapshotRows?: unknown): boolean {
  const { lockedCount, unlockedCount } = getLockedUnlockedCounts(loop);
  if (lockedCount === 0 || unlockedCount === 0) return false;
  if (hasMatrixMetadata(loop)) return true;
  if (snapshotLooksLikePo(snapshotRows)) return true;
  if (isPoNameFallback(loop)) return true;
  return false;
}

export function isPoAnchoredLoop(loop: TemplateLoop, snapshotRows?: unknown): boolean {
  if (isAnchorBasedLoop(loop, snapshotRows)) return true;
  const { lockedCount, unlockedCount } = getLockedUnlockedCounts(loop);
  if (lockedCount > 0 && unlockedCount === 0) {
    if (snapshotLooksLikePo(snapshotRows)) return true;
    if (isPoNameFallback(loop)) return true;
  }
  return false;
}

export function findAnchorField(loop: TemplateLoop) {
  const fields = loop.fields ?? [];
  const locked = fields.find((f) => f && f.locked && f.name);
  if (locked) return locked;
  const outcome = fields.find(
    (f) => f && OUTCOME_ANCHOR_FIELD_PATTERN.test(`${f.name ?? ""} ${f.label ?? ""}`) && f.name,
  );
  if (outcome) return outcome;
  return fields.find((f) => f && f.name) ?? null;
}

export const PO_ANCHOR_VALUE_REGEX = PO_ANCHOR_VALUE_PATTERN;
export const PO_LOOP_NAME_REGEX = PO_LOOP_NAME_PATTERN;
