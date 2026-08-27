const { isTemplateControlField } = require("./field-helpers");

/**
 * Why: name doesn't matter — any loop that pairs a locked anchor with unlocked
 * targets is anchored (creation-aware anchoring so matrix matches selected POs).
 */
function isAnchorBasedLoop(loop) {
  const fields = loop?.fields ?? [];
  const lockedCount = fields.filter((f) => f && f.locked).length;
  const unlockedCount = fields.filter(
    (f) => f && !f.locked && !isTemplateControlField(f.name),
  ).length;
  return lockedCount > 0 && unlockedCount > 0;
}

function findAnchorField(loop) {
  const fields = loop?.fields ?? [];
  return fields.find((f) => f && f.locked && f.name) || null;
}

// Backward compat aliases
function isPoAnchoredLoop(loop) {
  return isAnchorBasedLoop(loop);
}
function findPoAnchorField(loop) {
  return findAnchorField(loop);
}

// Value-based anchor pattern (locked cell value, not field name)
const PO_ANCHOR_VALUE_PATTERN = /PO\s*\d+\s*:/i;
// Deprecated name-based patterns — kept for import compat, not used in logic
const PO_LOOP_NAME_PATTERN = /(?:)/;
const OUTCOME_ANCHOR_FIELD_PATTERN = /(?:)/;

function hasMatrixMetadata() {
  return false;
}
function snapshotLooksLikePo() {
  return false;
}
function getLockedUnlockedCounts(loop) {
  const fields = loop?.fields ?? [];
  return {
    lockedCount: fields.filter((f) => f && f.locked).length,
    unlockedCount: fields.filter((f) => f && !f.locked && !isTemplateControlField(f.name)).length,
  };
}
function isPoNameFallback() {
  return false;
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
