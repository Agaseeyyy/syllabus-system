"use strict";

const { AppError } = require("../../../shared/utils/AppError");
const { isAiEditableTemplateField } = require("@syllabus-system/shared");
const { rowDeclaresCare, weekSpanFrom } = require("./delta-validator");
const { hashSectionContent } = require("./proposal-service");

const WEEK_LABEL = /(\bweeks?\s+)(\d{1,2})(?:\s*[-–—]\s*(\d{1,2}))?/i;

/**
 * A term-level request typed into the box, as opposed to a row edit. Only the
 * whole-schedule shapes qualify: "fit the term", "extend the schedule",
 * "change the term to 18 weeks". A week number inside a row edit ("extend the
 * week 17 topic") names no term and must keep going to the ordinary path.
 */
function parseTermFitInstruction(instruction) {
  const text = String(instruction ?? "").trim();
  if (!text) return null;
  const termWithVerb = /\bterm\b[^.;]{0,40}\b(?:fit|fits|extend|cover|covers|stretch|align|adjust|change|set|make)\b/i.test(text)
    || /\b(?:fit|extend|cover|stretch|align|adjust|change|set|make)\b[^.;]{0,40}\bterm\b/i.test(text);
  const scheduleWithVerb = /\b(?:fit|fits|extend|cover|covers)\b[^.;]{0,40}\bschedul\w*/i.test(text)
    || /\bschedul\w*[^.;]{0,40}\b(?:fit|fits|extend|cover|covers)\b/i.test(text);
  if (!termWithVerb && !scheduleWithVerb) return null;
  const explicit = text.match(/\bterm\b[^.;]{0,20}?\b(\d{1,2})\b/i) ?? text.match(/\b(\d{1,2})\s*[- ]?\s*weeks?\b/i);
  return { requestedTerm: explicit ? Number(explicit[1]) : null };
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

function isCareRow(row) {
  return rowDeclaresCare(row);
}

function parseRows(rows, loop, weekField) {
  if (!Array.isArray(rows) || rows.length === 0) throw scheduleError(`The ${loop.label ?? loop.name} has no rows to adjust.`);
  const parsed = [];
  let previousEnd = 0;
  for (const row of rows) {
    if (!row || typeof row !== "object") throw scheduleError(`The ${loop.label ?? loop.name} contains an unreadable row.`);
    const care = isCareRow(row);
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
  return { parsed };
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
  if (outlineLoops.length > 1) throw scheduleError("The template has more than one confirmed course-outline section for an automatic schedule fit.");
  const outline = outlineLoops[0] ?? null;

  const planWeek = weekFieldOf(plan);
  const outlineWeek = outline ? weekFieldOf(outline) : null;
  if (!planWeek) throw scheduleError("The learning plan has no editable week column.");
  if (outline && !outlineWeek) throw scheduleError("The course outline has no editable week column.");

  const planRows = currentContents?.[plan.name];
  const outlineRows = outline ? currentContents?.[outline.name] : null;
  const planParsed = parseRows(planRows, plan, planWeek);
  const outlineParsed = outline ? parseRows(outlineRows, outline, outlineWeek) : null;
  if (!planParsed.parsed.length || (outline && !outlineParsed.parsed.length)) throw scheduleError("The schedule has no rows to adjust.");
  const mismatch = outline ? compareRows(planParsed.parsed, outlineParsed.parsed) : null;
  if (mismatch) throw scheduleError(`The course outline does not match the learning plan row-for-row at ${mismatch}. Map the outline before fitting the term.`);

  const final = planParsed.parsed[planParsed.parsed.length - 1];
  if (termWeeks < final.end) throw scheduleError(`The schedule already runs past the ${termWeeks}-week term.`);
  if (termWeeks === final.end) {
    return { unchanged: true, planKey: plan.name, outlineKey: outline?.name ?? null, planRows, outlineRows, groups: [], constraints: [] };
  }

  const nextPlanRows = planRows.map(row => ({ ...row }));
  const nextOutlineRows = outline ? outlineRows.map(row => ({ ...row })) : null;
  const finalIndex = planParsed.parsed.length - 1;
  let extendIndex = finalIndex;
  let extendStart = final.start;
  let extendEnd = termWeeks;
  let movedWeek = null;
  if (final.care) {
    if (planParsed.parsed.length < 2) throw scheduleError("The learning plan has no topic row before the final CARE week.");
    const previous = planParsed.parsed[planParsed.parsed.length - 2];
    if (previous.care) throw scheduleError("The learning plan has two consecutive CARE rows; map the schedule before fitting the term.");
    extendIndex = planParsed.parsed.length - 2;
    extendStart = previous.start;
    extendEnd = termWeeks - 1;
    if (extendEnd < extendStart) throw scheduleError("The final topic is too short to cover the missing weeks.");
    movedWeek = final.end;
  }

  const planWeekCell = rewriteWeekCell(planRows[extendIndex][planWeek.name], extendStart, extendEnd);
  if (planWeekCell === null) throw scheduleError("The final topic’s week cell cannot be extended.");
  nextPlanRows[extendIndex][planWeek.name] = planWeekCell;
  if (outline) {
    const outlineWeekCell = rewriteWeekCell(outlineRows[extendIndex][outlineWeek.name], extendStart, extendEnd);
    if (outlineWeekCell === null) throw scheduleError("The outline’s final topic week cell cannot be extended.");
    nextOutlineRows[extendIndex][outlineWeek.name] = outlineWeekCell;
  }

  if (final.care && final.numeric) {
    const planFinalWeek = rewriteWeekCell(planRows[finalIndex][planWeek.name], termWeeks, termWeeks);
    if (planFinalWeek === null) throw scheduleError("The final CARE week cell cannot be moved.");
    nextPlanRows[finalIndex][planWeek.name] = planFinalWeek;
    if (outline) {
      const outlineFinalWeek = rewriteWeekCell(outlineRows[finalIndex][outlineWeek.name], termWeeks, termWeeks);
      if (outlineFinalWeek === null) throw scheduleError("The final CARE week cell cannot be moved.");
      nextOutlineRows[finalIndex][outlineWeek.name] = outlineFinalWeek;
    }
  }

  const careWeeks = [];
  for (const row of nextPlanRows) {
    if (isCareRow(row)) {
      const span = weekSpanFrom(row[planWeek.name]);
      if (span) careWeeks.push(span.end);
    }
  }
  const constraints = { termWeeks, careWeeks: [...new Set(careWeeks)].sort((a, b) => a - b) };
  const planFields = editableFields(plan).map(field => field.name);
  const outlineFields = outline ? editableFields(outline).map(field => field.name) : null;
  const scheduleBundle = [
    { sectionKey: plan.name, baselineValueHash: hashSectionContent(planRows), approvedValueHash: hashSectionContent(nextPlanRows) },
  ];
  if (outline) {
    scheduleBundle.push({ sectionKey: outline.name, baselineValueHash: hashSectionContent(outlineRows), approvedValueHash: hashSectionContent(nextOutlineRows) });
  }
  const metadata = {
    scheduleBundle,
    plannerVersion: 1,
    contextReadKeys: outline ? [plan.name, outline.name] : [plan.name],
    scheduleFit: { termWeeks, careWeeks: constraints.careWeeks, movedWeek, extendedTo: extendEnd },
  };
  const authorizationSummary = `Adjust the schedule to cover Weeks 1–${termWeeks}; existing content is preserved.`;
  const groups = [
    { id: "group_1", operation: "REGENERATE", targetSection: plan.name,
      authorization: { mode: "section_rows", targetSection: plan.name, fields: planFields },
      authorizationSummary, constraints, changes: nextPlanRows, metadata },
  ];
  if (outline) {
    groups.push({ id: "group_2", operation: "REGENERATE", targetSection: outline.name,
      authorization: { mode: "section_rows", targetSection: outline.name, fields: outlineFields },
      authorizationSummary, constraints, changes: nextOutlineRows, metadata });
  }

  return {
    unchanged: false,
    planKey: plan.name,
    outlineKey: outline?.name ?? null,
    planRows: nextPlanRows,
    outlineRows: nextOutlineRows,
    constraints,
    groups,
  };
}

module.exports = {
  buildScheduleFit,
  parseTermFitInstruction,
  rewriteWeekCell,
  weekFieldOf,
  parseRows,
  isCareRow,
};
