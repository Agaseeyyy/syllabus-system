"use strict";

// Deterministic LP -> course-outline reprojection on bounded edit paths.
//
// Full generation already derives the outline from the learning plan
// (projectScheduledOutline). The edit path used to leave the two disagreeing:
// a week's topic changed in the plan while its outline row kept the old text.
// This helper computes a NARROW, row-indexed outline patch from the actual
// before/after contents of the approved learning-plan edit:
//   - only weeks whose teaching content (topic or topic-outcome) changed;
//   - only the matching outline week row(s);
//   - every unrelated outline row is left byte-for-byte untouched;
//   - no eligible outline (absent, complex, locked, excluded) -> null (no-op).
//
// Pure: no model calls, no I/O. The caller turns the patch into a separate,
// clearly labeled proposal group that the reviewer accepts or rejects.

const { isAiEditableTemplateField, removeMarkedSdgAnnotation } = require("@syllabus-system/shared");
const { learningPlanColumnRoles } = require("../../templates");
const { weekSpanFrom } = require("./delta-validator");

function isTeachingField(loop, fieldName) {
  const fields = loop?.fields ?? [];
  const field = fields.find(candidate => candidate.name === fieldName);
  if (!field) return false;
  const role = field.semantic?.confirmed ? field.semantic.role : field.binding;
  return role === "learning_content" || role === "learning_outcome";
}

function overlaps(a, b) {
  return Boolean(a && b && a.start <= b.end && b.start <= a.end);
}

/**
 * Compute the outline patch implied by a learning-plan edit.
 * @returns {null|{outlineKey, weekField, topicField, changes, rowIndices, sourceWeeks, planKeys}}
 */
function reprojectOutlineWeeks({ baselineContents = {}, candidateContents = {}, structure = null, lockedFields = {}, excludedKeys = [] }) {
  const excluded = new Set(excludedKeys.filter(Boolean));
  const plans = (structure?.loops ?? []).filter(loop =>
    loop.semantic?.confirmed && loop.semantic.role === "learning_plan" &&
    Array.isArray(candidateContents?.[loop.name]));
  if (plans.length === 0) return null;

  const outlines = (structure?.loops ?? []).filter(loop =>
    loop.semantic?.confirmed && loop.semantic.role === "course_outline" &&
    Array.isArray(baselineContents?.[loop.name]) &&
    !excluded.has(loop.name) &&
    !(Array.isArray(lockedFields[loop.name]) && lockedFields[loop.name].length > 0));
  if (outlines.length !== 1) return null; // absent or ambiguous -> no-op
  const outline = outlines[0];
  const outlineColumns = learningPlanColumnRoles(outline);
  if (!outlineColumns.weekField || !outlineColumns.topicField) return null;
  if (!Array.isArray(outline.fields) || outline.fields.length !== 2) return null;
  if (outline.fields.some(field => !isAiEditableTemplateField(field, outline))) return null;

  const changes = {};
  const rowIndices = new Set();
  const sourceWeeks = new Set();
  for (const plan of plans) {
    const columns = learningPlanColumnRoles(plan);
    if (!columns.weekField || !columns.topicField) continue;
    const beforeRows = Array.isArray(baselineContents[plan.name]) ? baselineContents[plan.name] : [];
    const afterRows = candidateContents[plan.name];
    for (let index = 0; index < afterRows.length; index += 1) {
      const before = beforeRows[index];
      const after = afterRows[index];
      if (!before || !after) continue;
      const teachingChanged = [columns.topicField, ...(plan.fields ?? [])
        .filter(field => isTeachingField(plan, field.name))
        .map(field => field.name)]
        .some(field => before[field] !== after[field]);
      if (!teachingChanged) continue;
      const span = weekSpanFrom(after[columns.weekField]);
      if (!span) continue;
      // The SDG footer is learning-plan-only server-rendered metadata: an
      // outline row must never inherit it from the plan's topic cell.
      const topic = removeMarkedSdgAnnotation(after[columns.topicField]);
      if (typeof topic !== "string" || !topic.trim()) continue;
      baselineContents[outline.name].forEach((outlineRow, outlineIndex) => {
        if (!overlaps(weekSpanFrom(outlineRow[outlineColumns.weekField]), span)) return;
        if (!changes[outlineIndex]) changes[outlineIndex] = {};
        changes[outlineIndex][outlineColumns.topicField] = topic;
        rowIndices.add(outlineIndex);
      });
      sourceWeeks.add(span.start === span.end ? `Week ${span.start}` : `Weeks ${span.start}-${span.end}`);
    }
  }
  if (rowIndices.size === 0) return null;
  return {
    outlineKey: outline.name,
    weekField: outlineColumns.weekField,
    topicField: outlineColumns.topicField,
    changes,
    rowIndices: [...rowIndices].sort((a, b) => a - b),
    sourceWeeks: [...sourceWeeks],
    planKeys: plans.map(plan => plan.name),
  };
}

module.exports = { reprojectOutlineWeeks };
