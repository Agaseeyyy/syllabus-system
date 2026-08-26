const { isTemplateControlField } = require("./field-helpers");

// Generic anchor-based detection (name-agnostic, structural)
const PO_ANCHOR_VALUE_PATTERN = /PO\s*\d+\s*:/i;
const PO_LOOP_NAME_PATTERN = /program.?outcome/i;
const OUTCOME_ANCHOR_FIELD_PATTERN = /^outcome|program.?outcome/i;

function hasMatrixMetadata(loop) {
  if (Array.isArray(loop?.protectedColIndices) && loop.protectedColIndices.length > 0) return true;
  const rowSpan = Number(loop?.source?.rowSpan ?? loop?.rowSpan);
  if (Number.isInteger(rowSpan) && rowSpan > 1) return true;
  // rendering metadata fallback: tableBlockId indicates matrix-like repeat
  if (loop?.source?.tableBlockId) return true;
  return false;
}

function snapshotLooksLikePo(snapshotRows) {
  if (!Array.isArray(snapshotRows) || snapshotRows.length === 0) return false;
  const sample = snapshotRows.slice(0, Math.min(snapshotRows.length, 5));
  for (const row of sample) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    for (const val of Object.values(row)) {
      if (typeof val === "string" && PO_ANCHOR_VALUE_PATTERN.test(val)) return true;
      // also catch plain "PO1 text" without colon
      if (typeof val === "string" && /PO\s*\d+/i.test(val) && val.trim().length > 3) {
        // additional guard: contains colon or looks like outcome sentence
        if (PO_ANCHOR_VALUE_PATTERN.test(val) || val.includes(":")) return true;
      }
    }
  }
  return false;
}

function getLockedUnlockedCounts(loop) {
  const fields = loop?.fields ?? [];
  const lockedCount = fields.filter((f) => f && f.locked).length;
  const unlockedCount = fields.filter(
    (f) => f && !f.locked && !isTemplateControlField(f.name),
  ).length;
  return { lockedCount, unlockedCount };
}

function isPoNameFallback(loop) {
  const nameLabel = `${loop?.name ?? ""} ${loop?.label ?? ""}`;
  if (PO_LOOP_NAME_PATTERN.test(nameLabel)) return true;
  return (loop?.fields ?? []).some(
    (field) =>
      field && OUTCOME_ANCHOR_FIELD_PATTERN.test(`${field.name ?? ""} ${field.label ?? ""}`),
  );
}

function isAnchorBasedLoop(loop, snapshotRows) {
  const { lockedCount, unlockedCount } = getLockedUnlockedCounts(loop);
  if (lockedCount === 0 || unlockedCount === 0) return false;
  if (hasMatrixMetadata(loop)) return true;
  if (snapshotLooksLikePo(snapshotRows)) return true;
  if (isPoNameFallback(loop)) return true;
  return false;
}

function isPoAnchoredLoop(loop, snapshotRows) {
  if (isAnchorBasedLoop(loop, snapshotRows)) return true;
  const { lockedCount, unlockedCount } = getLockedUnlockedCounts(loop);
  if (lockedCount > 0 && unlockedCount === 0) {
    // Fully locked: require PO-like snapshot or name fallback (matrix alone is not enough to avoid false positives)
    if (snapshotLooksLikePo(snapshotRows)) return true;
    if (isPoNameFallback(loop)) return true;
    // Matrix + snapshot/fallback already handled; matrix alone does not qualify for fully locked
  }
  return false;
}

function findAnchorField(loop) {
  const fields = loop?.fields ?? [];
  const locked = fields.find((f) => f && f.locked && f.name);
  if (locked) return locked;
  const outcome = fields.find(
    (f) =>
      f &&
      OUTCOME_ANCHOR_FIELD_PATTERN.test(`${f.name ?? ""} ${f.label ?? ""}`) &&
      f.name,
  );
  if (outcome) return outcome;
  return fields.find((f) => f && f.name) || null;
}

function findPoAnchorField(loop) {
  return findAnchorField(loop);
}

module.exports = {
  PO_ANCHOR_VALUE_PATTERN,
  PO_LOOP_NAME_PATTERN,
  OUTCOME_ANCHOR_FIELD_PATTERN,
  hasMatrixMetadata,
  snapshotLooksLikePo,
  getLockedUnlockedCounts,
  isPoNameFallback,
  isAnchorBasedLoop,
  isPoAnchoredLoop,
  findAnchorField,
  findPoAnchorField,
};
