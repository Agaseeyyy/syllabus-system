"use strict";

const { parseFragment } = require("parse5");
const { richTextReviewUnits, richTextReviewShape, hasShiftedRichTextRows } = require("@syllabus-system/shared");
const { AppError } = require("../../../shared/utils/AppError");

// Generated rich-text cells retain the proposed table layout. Their choices
// are staged, then rejected values are restored when the field is applied.
function reviewGeneratedContentFields({ group, contents, decisions, stage }) {
  const baseline = contents[group.targetSection] ?? "";
  if (typeof baseline !== "string" || typeof group.changes !== "string") {
    throw new AppError("Review generated text using its saved field identifier.", 400);
  }
  const wholeKey = JSON.stringify([0, group.targetSection]);
  const reviewed = { ...group.metadata?.fieldReview };
  const units = richTextReviewUnits(group.changes);
  const wholeField = decisions?.some(decision => decision.field === group.targetSection);
  const seen = new Set();
  for (const decision of decisions ?? []) {
    const unit = units.find(unit => unit.key === decision.field);
    if (decision.rowIndex !== 0 || seen.has(decision.field) ||
      (wholeField ? decisions.length !== 1 : !unit) ||
      reviewed[JSON.stringify([0, decision.field])] && reviewed[JSON.stringify([0, decision.field])] !== decision.decision ||
      decision.nodeIds?.length && (!unit || decision.nodeIds.length !== unit.nodeIds.length ||
        new Set(decision.nodeIds).size !== unit.nodeIds.length || unit.nodeIds.some(id => !decision.nodeIds.includes(id)))) {
      throw new AppError("This decision does not match an unreviewed generated field or cell.", 400);
    }
    seen.add(decision.field);
    reviewed[JSON.stringify([0, decision.field])] = decision.decision;
  }
  const staged = Boolean(decisions && (stage || !wholeField));
  let changes = group.changes;
  if (reviewed[wholeKey] === "reject") changes = baseline;
  else if (!staged) {
    const priorUnits = richTextReviewShape(baseline) === richTextReviewShape(changes) && !hasShiftedRichTextRows(baseline, changes)
      ? richTextReviewUnits(baseline) : [];
    const root = parseFragment(changes, { sourceCodeLocationInfo: true });
    const replacements = units.filter(unit => reviewed[JSON.stringify([0, unit.key])] === "reject").map(unit => {
      const node = JSON.parse(unit.key).reduce((parent, index) => parent?.childNodes?.[index], root);
      const location = node?.sourceCodeLocation;
      if (!location?.startTag) throw new AppError("The generated cell address changed. Generate a new suggestion.", 409);
      return { start: location.startTag.endOffset, end: location.endTag?.startOffset ?? location.endOffset,
        html: priorUnits.find(prior => prior.key === unit.key)?.html ?? "" };
    });
    for (const replacement of replacements.sort((a, b) => b.start - a.start)) {
      changes = changes.slice(0, replacement.start) + replacement.html + changes.slice(replacement.end);
    }
  }
  return {
    group: { ...group, changes: staged ? baseline : changes },
    storedGroup: { ...group, metadata: { ...group.metadata, fieldReview: reviewed, fieldReviewStaged: staged } },
    complete: !staged,
    staged,
  };
}

module.exports = { reviewGeneratedContentFields };
