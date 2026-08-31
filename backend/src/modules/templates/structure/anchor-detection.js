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

const PO_ANCHOR_VALUE_PATTERN = /PO\s*\d+\s*:/i;

function getLockedUnlockedCounts(loop) {
  const fields = loop?.fields ?? [];
  return {
    lockedCount: fields.filter((f) => f && f.locked).length,
    unlockedCount: fields.filter((f) => f && !f.locked && !isTemplateControlField(f.name)).length,
  };
}

module.exports = {
  PO_ANCHOR_VALUE_PATTERN,
  getLockedUnlockedCounts,
  isAnchorBasedLoop,
  isPoAnchoredLoop,
  findAnchorField,
  findPoAnchorField,
};
