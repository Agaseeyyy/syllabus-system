const { AppError } = require("../../../shared/utils/AppError");
const { deltaMerger, contentNodes } = require("../../ai");
const { richTextReviewUnits, richTextReviewShape } = require("@syllabus-system/shared");

function reviewContentFields({ group, contents, decisions, stage }) {
  const baseline = contents[group.targetSection] ?? "";
  if (["REGENERATE", "REPLACE"].includes(group.operation) && (group.authorization?.mode === "section_text" ||
    group.operation === "REGENERATE" && !group.authorization)) {
    return require("./ai-update-generated-content-review").reviewGeneratedContentFields({ group, contents, decisions, stage });
  }
  if (group.operation !== "REFINE" || group.authorization?.mode !== "content_ranges" || stage) {
    throw new AppError("These structure or linked changes must be reviewed as a section.", 400);
  }
  const proposed = deltaMerger.applyGroupToContents({ contents, group }).updatedContents[group.targetSection];
  if (richTextReviewShape(baseline) !== richTextReviewShape(proposed)) {
    throw new AppError("Changed document structure must be reviewed as a section.", 400);
  }
  const units = richTextReviewUnits(baseline);
  const ranges = group.authorization.ranges;
  const edits = group.changes.edits;
  const reviewed = { ...group.metadata?.fieldReview };
  const chosen = new Map();
  for (const decision of decisions ?? []) {
    const unit = units.find(unit => unit.key === decision.field);
    const indexes = ranges.flatMap((range, index) => unit?.nodeIds.includes(range.nodeId) ? [index] : []);
    const requiredIds = [...new Set(indexes.map(index => ranges[index].nodeId))];
    if (decision.rowIndex !== 0 || !unit || !indexes.length || !decision.nodeIds?.length ||
      new Set(decision.nodeIds).size !== decision.nodeIds.length ||
      decision.nodeIds.length !== requiredIds.length || requiredIds.some(id => !decision.nodeIds.includes(id))) {
      throw new AppError("This content decision does not match a changed cell or text block in the saved proposal.", 400);
    }
    const key = JSON.stringify([0, unit.key]);
    if (reviewed[key] || indexes.some(index => chosen.has(index))) throw new AppError("This content change has already been reviewed.", 409);
    reviewed[key] = decision.decision;
    for (const index of indexes) chosen.set(index, decision.decision);
  }
  const selected = decisions ? ranges.flatMap((_, index) => chosen.get(index) === "accept" ? [index] : []) : ranges.map((_, index) => index);
  const applied = { ...group, authorization: { ...group.authorization, ranges: selected.map(index => ranges[index]) },
    changes: { ...group.changes, edits: selected.map(index => edits[index]) } };
  const updated = deltaMerger.applyGroupToContents({ contents, group: applied }).updatedContents[group.targetSection];
  const beforeNodes = contentNodes(baseline);
  const afterNodes = contentNodes(updated);
  const afterUnits = richTextReviewUnits(updated);
  const remaining = decisions ? ranges.flatMap((_, index) => !chosen.has(index) ? [index] : []) : [];
  const pendingRanges = remaining.map(index => {
    const original = ranges[index];
    const unit = units.find(unit => unit.nodeIds.includes(original.nodeId));
    const position = unit?.nodeIds.indexOf(original.nodeId);
    const targetId = unit && afterUnits.find(entry => entry.key === unit.key)?.nodeIds[position];
    const beforeNode = beforeNodes.find(node => node.id === original.nodeId);
    const afterNode = afterNodes.find(node => node.id === targetId);
    if (!targetId || beforeNode?.text !== afterNode?.text) throw new AppError("A remaining change no longer has its original content address. Review this update as a section.", 409);
    return { ...original, nodeId: targetId };
  });
  return { group: applied, complete: !remaining.length, storedGroup: { ...group,
    metadata: { ...group.metadata, fieldReview: reviewed },
    authorization: { ...group.authorization, ranges: pendingRanges },
    changes: { ...group.changes, edits: remaining.map((index, position) => ({ ...edits[index], nodeId: pendingRanges[position].nodeId })) },
  } };
}
module.exports = { reviewContentFields };
