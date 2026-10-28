"use strict";

const { AppError } = require("../../../shared/utils/AppError");
const { isAiEditableTemplateField } = require("@syllabus-system/shared");
const { weekSpanFrom } = require("./delta-validator");
const { hashSectionContent } = require("./proposal-service");

const CARE = /\bcare\s*week\b/i;
const WEEK_LABEL = /(\bweeks?\s+)(\d{1,2})(?:\s*[-–—]\s*(\d{1,2}))?/i;

function plain(value) {
  return String(value ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
}

function scheduleError(message, requiresClarification = true) {
  const error = new AppError(`${message} Your saved content has not changed.`, 422);
  error.reasonCode = "SCHEDULE_FIT_UNSUPPORTED";
  error.requiresClarification = requiresClarification;
  return error;
}

function editableFields(loop) {
  return (loop?.fields ?? []).filter(field => isAiEditableTemplateField(field, loop));
}

function weekFieldOf(loop) {
  return editableFields(loop).find(field =>
    field.semantic?.role === "week_range" || field.binding === "week_range" || /week|time_frame/i.test(field.name)) ?? null;
}

function contentFieldsOf(loop, weekField) {
  return editableFields(loop).map(field => field.name).filter(name => name !== weekField.name);
}

function isCareRow(row, weekField, contentFields) {
  if (CARE.test(plain(row?.[weekField]))) return true;
  return contentFields.some(name => CARE.test(plain(row?.[name])));
}

function parseRows(rows, loop, weekField) {
  if (!Array.isArray(rows) || rows.length === 0) throw scheduleError(`The ${loop.label ?? loop.name} has no rows to adjust.`);
  const contentFields = contentFieldsOf(loop, weekField);
  const parsed = [];
  let previousEnd = 0;
  for (const row of rows) {
    if (!row || typeof row !== "object") throw scheduleError(`The ${loop.label ?? loop.name} contains an unreadable row.`);
    const care = isCareRow(row, weekField.name, contentFields);
    const span = weekSpanFrom(row[weekField.name]);
    if (span) {
      if (span.start !== previousEnd + 1) {
        throw scheduleError(`The ${loop.label ?? loop.name} has a gap or overlap before Week ${span.start}. Fix it before fitting the term.`);
      }
      parsed.push({ row, start: span.start, end: span.end, care, numeric: true, weekValue: row[weekField.name] });
      previousEnd = span.end;
      continue;
    }
    if (!care) throw scheduleError(`A ${loop.label ?? loop.name} row has no readable week range.`);
    const assigned = previousEnd + 1;
    parsed.push({ row, start: assigned, end: assigned, care, numeric: false, weekValue: row[weekField.name] });
    previousEnd = assigned;
  }
  return { parsed, contentFields };
}

function rewriteWeekCell(value, start, end) {
  if (typeof value !== "string") throw scheduleError("A week cell is not editable text.");
  const match = value.match(WEEK_LABEL);
  if (!match) return null;
  const label = start === end ? `Week ${start}` : `Weeks ${start} – ${end}`;
  return value.slice(0, match.index) + label + value.slice(match.index + match[0].length);
}

function compareRows(plan, outline) {
  if (plan.length !== outline.length) return "row count";
  for (let index = 0; index < plan.length; index += 1) {
    if (plan[index].start !== outline[index].start || plan[index].end !== outline[index].end || plan[index].care !== outline[index].care) {
      return `Week ${plan[index].start}`;
    }
  }
  return null;
}

function buildScheduleFit({ currentContents, structure, termWeeks }) {
  if (!Number.isInteger(termWeeks) || termWeeks < 1) throw scheduleError("The term length is not configured.", false);
  const planLoops = (structure?.loops ?? []).filter(loop => loop.semantic?.confirmed && loop.semantic.role === "learning_plan" && Array.isArray(loop.fields));
  if (planLoops.length !== 1) throw scheduleError("The template needs exactly one confirmed learning-plan section for an automatic schedule fit.");
  const plan = planLoops[0];
  const outlineLoops = (structure?.loops ?? []).filter(loop => loop.name !== plan.name && loop.semantic?.confirmed && loop.semantic.role === "course_outline" && Array.isArray(loop.fields));
  if (outlineLoops.length !== 1) throw scheduleError("The template needs exactly one confirmed course-outline section for an automatic schedule fit.");
  const outline = outlineLoops[0];

  const planWeek = weekFieldOf(plan);
  const outlineWeek = weekFieldOf(outline);
  if (!planWeek) throw scheduleError("The learning plan has no editable week column.");
  if (!outlineWeek) throw scheduleError("The course outline has no editable week column.");

  const planRows = currentContents?.[plan.name];
  const outlineRows = currentContents?.[outline.name];
  const planParsed = parseRows(planRows, plan, planWeek);
  const outlineParsed = parseRows(outlineRows, outline, outlineWeek);
  if (!planParsed.parsed.length || !outlineParsed.parsed.length) throw scheduleError("The schedule has no rows to adjust.");
  const mismatch = compareRows(planParsed.parsed, outlineParsed.parsed);
  if (mismatch) throw scheduleError(`The course outline does not match the learning plan row-for-row at ${mismatch}. Map the outline before fitting the term.`);

  const final = planParsed.parsed[planParsed.parsed.length - 1];
  if (!final.care) throw scheduleError("The final learning-plan row is not a CARE week, so the automatic fit cannot choose where the term ends.");
  if (termWeeks < final.end) throw scheduleError(`The schedule already runs past the ${termWeeks}-week term.`);
  if (termWeeks === final.end) {
    return { unchanged: true, planKey: plan.name, outlineKey: outline.name, planRows, outlineRows, groups: [], constraints: [] };
  }
  if (planParsed.parsed.length < 2) throw scheduleError("The learning plan has no topic row before the final CARE week.");
  const previous = planParsed.parsed[planParsed.parsed.length - 2];
  if (previous.care) throw scheduleError("The learning plan has two consecutive CARE rows; map the schedule before fitting the term.");
  const newPreviousEnd = termWeeks - 1;
  if (newPreviousEnd < previous.start) throw scheduleError("The final topic is too short to cover the missing weeks.");

  const nextPlanRows = planRows.map(row => ({ ...row }));
  const nextOutlineRows = outlineRows.map(row => ({ ...row }));
  const previousIndex = planParsed.parsed.length - 2;
  const finalIndex = planParsed.parsed.length - 1;
  const planPreviousWeek = rewriteWeekCell(planRows[previousIndex][planWeek.name], previous.start, newPreviousEnd);
  if (planPreviousWeek === null) throw scheduleError("The final topic’s week cell cannot be extended.");
  nextPlanRows[previousIndex][planWeek.name] = planPreviousWeek;
  const outlinePreviousWeek = rewriteWeekCell(outlineRows[previousIndex][outlineWeek.name], previous.start, newPreviousEnd);
  if (outlinePreviousWeek === null) throw scheduleError("The outline’s final topic week cell cannot be extended.");
  nextOutlineRows[previousIndex][outlineWeek.name] = outlinePreviousWeek;

  if (final.numeric) {
    const planFinalWeek = rewriteWeekCell(planRows[finalIndex][planWeek.name], termWeeks, termWeeks);
    const outlineFinalWeek = rewriteWeekCell(outlineRows[finalIndex][outlineWeek.name], termWeeks, termWeeks);
    if (planFinalWeek === null || outlineFinalWeek === null) throw scheduleError("The final CARE week cell cannot be moved.");
    nextPlanRows[finalIndex][planWeek.name] = planFinalWeek;
    nextOutlineRows[finalIndex][outlineWeek.name] = outlineFinalWeek;
  }

  const careWeeks = [];
  for (const row of nextPlanRows) {
    if (isCareRow(row, planWeek.name, planParsed.contentFields)) {
      const span = weekSpanFrom(row[planWeek.name]);
      if (span) careWeeks.push(span.end);
    }
  }
  const constraints = { termWeeks, careWeeks: [...new Set(careWeeks)].sort((a, b) => a - b) };
  const planFields = editableFields(plan).map(field => field.name);
  const outlineFields = editableFields(outline).map(field => field.name);
  const scheduleBundle = [
    { sectionKey: plan.name, baselineValueHash: hashSectionContent(planRows), approvedValueHash: hashSectionContent(nextPlanRows) },
    { sectionKey: outline.name, baselineValueHash: hashSectionContent(outlineRows), approvedValueHash: hashSectionContent(nextOutlineRows) },
  ];
  const metadata = {
    scheduleBundle,
    plannerVersion: 1,
    contextReadKeys: [plan.name, outline.name],
    scheduleFit: { termWeeks, careWeeks: constraints.careWeeks, movedWeek: final.end, extendedTo: newPreviousEnd },
  };
  const authorizationSummary = `Adjust the schedule to cover Weeks 1–${termWeeks}; existing content is preserved.`;

  return {
    unchanged: false,
    planKey: plan.name,
    outlineKey: outline.name,
    planRows: nextPlanRows,
    outlineRows: nextOutlineRows,
    constraints,
    groups: [
      { id: "group_1", operation: "REGENERATE", targetSection: plan.name,
        authorization: { mode: "section_rows", targetSection: plan.name, fields: planFields },
        authorizationSummary, constraints, changes: nextPlanRows, metadata },
      { id: "group_2", operation: "REGENERATE", targetSection: outline.name,
        authorization: { mode: "section_rows", targetSection: outline.name, fields: outlineFields },
        authorizationSummary, constraints, changes: nextOutlineRows, metadata },
    ],
  };
}

module.exports = {
  buildScheduleFit,
  rewriteWeekCell,
  weekFieldOf,
  parseRows,
  isCareRow,
};
