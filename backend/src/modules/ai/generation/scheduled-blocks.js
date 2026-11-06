"use strict";

const { learningPlanColumnRoles } = require("../../templates");
const { weekSpanFrom, rowDeclaresCare } = require("./delta-validator");
const { buildTopicRequirements, topicSnapshotHash } = require("../references/plan-topics");
const { AppError } = require("../../../shared/utils/AppError");
const { randomUUID } = require("node:crypto");
const { isAiEditableTemplateField } = require("@syllabus-system/shared");

// Scheduled rows establish curriculum and assessment intent before sources or
// presentation detail. Read-only mode never chooses authority for linked edits.
function buildScheduledBlocks(contents, structure, { strict = true, renderFieldsByPlan = {}, itemClassifications = null } = {}) {
  const plans = (structure?.loops ?? []).filter(loop => loop.semantic?.confirmed && loop.semantic.role === "learning_plan" && Array.isArray(contents?.[loop.name]));
  const schedules = [];
  for (const plan of plans) {
    const columns = learningPlanColumnRoles(plan);
    if (!columns.weekField || !columns.topicField) continue;
    // Reading a partial saved schedule must not assign identities or pretend
    // it is a newly generated, contiguous whole-term schedule.
    const requirements = buildTopicRequirements(strict ? contents[plan.name] : structuredClone(contents[plan.name]), columns,
      { itemClassifications: itemClassifications?.[plan.name] ?? null });
    const renderFields = renderFieldsByPlan[plan.name] ?? [];
    if (renderFields.length) for (const requirement of requirements) {
      requirement.renderFields = renderFields;
      for (const field of renderFields) delete requirement.rowContext[field];
    }
    const scheduledRows = strict ? requirements : contents[plan.name].map((row, rowIndex) =>
      requirements.find(requirement => requirement.rowIndex === rowIndex) ??
        { rowIndex, topicHash: topicSnapshotHash(row[columns.topicField] ?? ""), classification: null });
    const issues = [];
    let previousEnd = 0;
    const blocks = scheduledRows.map(requirement => {
      const row = contents[plan.name][requirement.rowIndex];
      const care = rowDeclaresCare(row);
      const span = weekSpanFrom(row[columns.weekField]) ?? (strict && care ? { start: previousEnd + 1, end: previousEnd + 1 } : null);
      const validSpan = span && span.start >= 1 && span.end >= span.start && span.end <= 52;
      if (!validSpan || span.start !== previousEnd + 1) {
        if (strict) throw new AppError(`The generated learning plan '${plan.name}' has an unreadable, missing or overlapping week at row ${requirement.rowIndex + 1}. Regenerate the schedule. Your saved content has not changed.`, 422);
        issues.push({ rowIndex: requirement.rowIndex, reason: validSpan ? "noncontiguous_range" : "unreadable_range" });
      }
      previousEnd = validSpan ? span.end : null;
      return { rowId: strict ? requirement.rowId : row._rowId ?? null, rowIndex: requirement.rowIndex,
        startWeek: validSpan ? span.start : null, endWeek: validSpan ? span.end : null, care,
        topicHash: requirement.topicHash, classification: requirement.classification,
        content: Object.fromEntries(Object.entries(row).filter(([key]) => !key.startsWith("_") && key !== columns.referencesField && !["referenceMapping", "referenceReview", "referenceEvidence"].includes(key))) };
    });
    schedules.push({ planKey: plan.name, topicField: columns.topicField, ...(strict ? { requirements } : {}), blocks, ...(!strict ? { issues } : {}) });
  }
  return schedules;
}

function validateOutlineSchedule(contents, structure, schedules) {
  if (schedules.length !== 1) return;
  const blocks = schedules[0].blocks;
  for (const outline of (structure?.loops ?? []).filter(loop => loop.semantic?.confirmed && loop.semantic.role === "course_outline" && Array.isArray(contents?.[loop.name]))) {
    const { weekField, topicField } = learningPlanColumnRoles(outline);
    if (!weekField || !topicField) throw new AppError(`Map the Week range and Learning content columns in '${outline.label || outline.name}' before generating linked sections. Generic columns cannot validate the outline schedule. Your saved content has not changed.`, 422);
    const expected = new Map(blocks.flatMap(block => Array.from({ length: block.endWeek - block.startWeek + 1 }, (_, index) => [block.startWeek + index, block.care])));
    const seen = new Set();
    let previousEnd = 0;
    for (const [index, row] of contents[outline.name].entries()) {
      const span = weekSpanFrom(row[weekField]) ?? (rowDeclaresCare(row) ? { start: previousEnd + 1, end: previousEnd + 1 } : null);
      if (!span || span.start < 1 || span.end < span.start || span.end > 52) throw new AppError(`The generated outline '${outline.name}' has no valid week range at row ${index + 1}. Regenerate the outline from the learning plan.`, 422);
      for (let week = span.start; week <= span.end; week++) {
        if (seen.has(week) || !expected.has(week) || expected.get(week) !== rowDeclaresCare(row)) throw new AppError(`The generated outline '${outline.name}' conflicts with the learning-plan schedule at Week ${week}. Regenerate the linked sections. Your saved content has not changed.`, 422);
        seen.add(week);
      }
      previousEnd = span.end;
    }
    if (seen.size !== expected.size) throw new AppError(`The generated outline '${outline.name}' omits weeks from the learning plan. Regenerate the linked sections. Your saved content has not changed.`, 422);
  }
}

// A two-column outline is a projection, not another curriculum-writing task.
// Richer or partially locked outlines retain their scoped model generation.
function projectScheduledOutline(outline, schedules, currentRows = [], lockedRows = null) {
  if (schedules.length !== 1 || !outline?.semantic?.confirmed || outline.semantic.role !== "course_outline" ||
    (Array.isArray(lockedRows) ? lockedRows.length > 0 : Boolean(lockedRows))) return null;
  const { weekField, topicField } = learningPlanColumnRoles(outline);
  if (!weekField || !topicField || outline.fields.length !== 2 || outline.fields.some(field => !isAiEditableTemplateField(field, outline))) return null;
  const blocks = schedules[0].blocks;
  const rows = blocks.map(block => ({ startWeek: block.startWeek, endWeek: block.endWeek, topic: block.content[schedules[0].topicField] }));
  // Honor a template's weekly-row floor by splitting ranges, never by moving
  // topics or inventing another teaching block to reach a row count.
  for (let index = 0; rows.length < (outline.minRows ?? 1) && index < rows.length; index++) {
    const row = rows[index];
    if (row.endWeek <= row.startWeek) continue;
    rows.splice(index, 1, { ...row, endWeek: row.startWeek }, { ...row, startWeek: row.startWeek + 1 });
  }
  if (rows.length < (outline.minRows ?? 1)) return null;
  const usedRowIds = new Set();
  return rows.map(({ startWeek, endWeek, topic }) => {
    const previous = currentRows.find(row => {
      const span = weekSpanFrom(row[weekField]);
      return span?.start === startWeek && span?.end === endWeek;
    });
    const rowId = previous?._rowId && !usedRowIds.has(previous._rowId) ? previous._rowId : randomUUID();
    usedRowIds.add(rowId);
    return { _rowId: rowId, [weekField]: startWeek === endWeek ? `Week ${startWeek}` : `Weeks ${startWeek}–${endWeek}`, [topicField]: topic };
  });
}

module.exports = { buildScheduledBlocks, validateOutlineSchedule, projectScheduledOutline };
