const { isTemplateControlField } = require("./field-helpers");

/**
 * Why: name doesn't matter — any loop that pairs a locked anchor with unlocked
 * targets is anchored (creation-aware anchoring so matrix matches selected POs).
 */
function isAnchorBasedLoop(loop) {
  if (!["alignment", "course_outcomes", "curriculum_matrix"].includes(loop?.semantic?.role ?? loop?.semanticRole)) return false;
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

module.exports = {
  isAnchorBasedLoop,
  findAnchorField,
};
