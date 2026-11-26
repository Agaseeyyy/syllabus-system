"use strict";

const { AppError } = require("../../../shared/utils/AppError");
const { isAiEditableTemplateField } = require("@syllabus-system/shared");
const { rowDeclaresCare, weekSpanFrom, deepEquals } = require("./delta-validator");
const { hashSectionContent } = require("./proposal-service");

const WEEK_LABEL = /(\bweeks?\s+)(\d{1,2})(?:\s*[-–—]\s*(\d{1,2}))?/i;

// The institutional CARE target. This is the same formula as prompts.js:506,
// so the deterministic fit and the generation prompt cannot disagree about
// the mid-term CARE week for any configured term length.
function careTargetsFor(termWeeks) {
  const midtermWeek = Math.max(2, Math.floor((termWeeks - 2) / 2) + 1) + 1;
  return [midtermWeek, termWeeks];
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

/**
 * Deterministic CARE alignment. Only week cells move: the row order, row
 * count and every non-week cell are copied byte-for-byte. The relayout is the
 * least invasive contiguous one that reaches [midtermWeek, termWeeks]:
 *   - the topic row before mid-term CARE absorbs the gap (7–8 -> 7–9),
 *   - mid-term CARE moves to the target week (Week 9 -> Week 10),
 *   - every following row shifts by that same gap,
 *   - the last topic row ends at termWeeks-1 (it is the only row that may
 *     shrink, by at most one week in the 19-week case), and
 *   - the final CARE row sits at termWeeks.
 * Returns null when the CARE rows are already at target, so the caller keeps
 * the existing coverage fit / no-op. Any layout we cannot represent without
 * inventing content fails closed with an honest 422 before a proposal exists.
 */
function alignedCareLayout({ parsed, rows, weekField, outlineRows, outlineWeekField, termWeeks, label }) {
  const targets = careTargetsFor(termWeeks);
  const careIndices = [];
  parsed.forEach((entry, index) => { if (entry.care) careIndices.push(index); });
  if (careIndices.length !== 2) {
    throw scheduleError(`The ${label} must have exactly two CARE rows to align CARE weeks (found ${careIndices.length}). Map the schedule before fitting the term.`);
  }
  const [midtermIndex, finalIndex] = careIndices;
  if (finalIndex !== parsed.length - 1) {
    throw scheduleError(`The ${label} must end with the final CARE week to align CARE weeks.`);
  }
  if (midtermIndex === 0 || finalIndex - midtermIndex < 2) {
    throw scheduleError(`The ${label} needs topic rows before and between the CARE weeks to align CARE weeks.`);
  }
  const midterm = parsed[midtermIndex];
  const final = parsed[finalIndex];
  if (midterm.end === targets[0] && final.end === termWeeks) return null;

  if (midterm.end > targets[0]) {
    throw scheduleError(`The mid-term CARE week is Week ${midterm.end}, after the standard Week ${targets[0]}; CARE cannot be moved earlier without rewriting content.`);
  }
  const gap = targets[0] - midterm.end;
  if (final.end + gap < termWeeks) {
    throw scheduleError(`The final CARE week is Week ${final.end}; the target Week ${termWeeks} cannot be reached by shifting the existing rows.`);
  }

  const spans = parsed.map(entry => ({ start: entry.start, end: entry.end }));
  spans[midtermIndex - 1].end += gap;
  spans[midtermIndex] = { start: targets[0], end: targets[0] };
  for (let index = midtermIndex + 1; index < finalIndex; index += 1) {
    spans[index] = { start: parsed[index].start + gap, end: parsed[index].end + gap };
  }
  const lastTeachingIndex = finalIndex - 1;
  // The final topic row is the one row that may shrink, so the final CARE row
  // lands on termWeeks instead of termWeeks+1 on an already-complete schedule.
  spans[lastTeachingIndex] = { start: parsed[lastTeachingIndex].start + gap, end: termWeeks - 1 };
  spans[finalIndex] = { start: termWeeks, end: termWeeks };

  let previousEnd = 0;
  for (let index = 0; index < spans.length; index += 1) {
    const span = spans[index];
    if (span.start !== previousEnd + 1 || span.end < span.start || span.end > termWeeks) {
      throw scheduleError(`The ${label} cannot be relaid out contiguously across Weeks 1–${termWeeks} without changing content.`);
    }
    previousEnd = span.end;
  }
  if (previousEnd !== termWeeks || spans[midtermIndex].end !== targets[0] || spans[finalIndex].end !== termWeeks) {
    throw scheduleError(`The ${label} cannot place CARE at Weeks ${targets[0]} and ${termWeeks} without changing content.`);
  }

  const rewrite = (sourceRows, field) => sourceRows.map((row, index) => {
    const span = spans[index];
    const original = parsed[index];
    if (span.start === original.start && span.end === original.end) return { ...row };
    const cell = rewriteWeekCell(row[field.name], span.start, span.end);
    if (cell === null) throw scheduleError(`The ${label} week cell at row ${index + 1} cannot be rewritten.`);
    return { ...row, [field.name]: cell };
  });
  const nextPlanRows = rewrite(rows, weekField);
  const nextOutlineRows = outlineRows ? rewrite(outlineRows, outlineWeekField) : null;

  // Content-preservation proof: restore each original week cell in the
  // candidate and demand deep (byte-exact) equality with the saved row.
  const preserved = (originalRows, candidateRows, field) => originalRows.every((row, index) =>
    deepEquals({ ...candidateRows[index], [field.name]: row[field.name] }, row));
  if (!preserved(rows, nextPlanRows, weekField) || (outlineRows && !preserved(outlineRows, nextOutlineRows, outlineWeekField))) {
    throw scheduleError(`The ${label} alignment would change content, not just week ranges.`);
  }

  return {
    targets,
    nextPlanRows,
    nextOutlineRows,
    midtermFrom: midterm.end,
    extendedTo: spans[midtermIndex - 1].end,
    shrunkRow: termWeeks - 1 < parsed[lastTeachingIndex].end + gap ? lastTeachingIndex + 1 : null,
  };
}

function buildScheduleFit({ currentContents, structure, termWeeks, normalizeCare = false }) {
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

  // Explicit request flag only: an absent/false flag, or SCHEDULE_CARE_ALIGN=false,
  // keeps today's exact coverage/final-CARE-only behavior.
  const alignment = normalizeCare === true && process.env.SCHEDULE_CARE_ALIGN !== "false"
    ? alignedCareLayout({
      parsed: planParsed.parsed,
      rows: planRows,
      weekField: planWeek,
      outlineRows,
      outlineWeekField: outlineWeek,
      termWeeks,
      label: plan.label ?? plan.name,
    })
    : null;
  if (termWeeks === final.end && !alignment) {
    return { unchanged: true, planKey: plan.name, outlineKey: outline?.name ?? null, planRows, outlineRows, groups: [], constraints: [] };
  }

  let nextPlanRows;
  let nextOutlineRows;
  let extendEnd;
  let movedWeek = null;
  if (alignment) {
    ({ nextPlanRows, nextOutlineRows, extendedTo: extendEnd, midtermFrom: movedWeek } = alignment);
  } else {
    nextPlanRows = planRows.map(row => ({ ...row }));
    nextOutlineRows = outline ? outlineRows.map(row => ({ ...row })) : null;
    const finalIndex = planParsed.parsed.length - 1;
    let extendIndex = finalIndex;
    let extendStart = final.start;
    extendEnd = termWeeks;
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
  }

  const careWeeks = [];
  for (const row of nextPlanRows) {
    if (isCareRow(row)) {
      const span = weekSpanFrom(row[planWeek.name]);
      if (span) careWeeks.push(span.end);
    }
  }
  const constraints = { termWeeks, careWeeks: [...new Set(careWeeks)].sort((a, b) => a - b) };
  if (alignment && (constraints.careWeeks.length !== 2 ||
    constraints.careWeeks[0] !== alignment.targets[0] || constraints.careWeeks[1] !== termWeeks)) {
    throw scheduleError(`CARE alignment did not produce Weeks ${alignment.targets[0]} and ${termWeeks}.`);
  }
  const planFields = editableFields(plan).map(field => field.name);
  const outlineFields = outline ? editableFields(outline).map(field => field.name) : null;
  const scheduleBundle = [
    { sectionKey: plan.name, baselineValueHash: hashSectionContent(planRows), approvedValueHash: hashSectionContent(nextPlanRows) },
  ];
  if (outline) {
    scheduleBundle.push({ sectionKey: outline.name, baselineValueHash: hashSectionContent(outlineRows), approvedValueHash: hashSectionContent(nextOutlineRows) });
  }
  const scheduleFit = { termWeeks, careWeeks: constraints.careWeeks, movedWeek, extendedTo: extendEnd };
  if (alignment) {
    scheduleFit.careAligned = true;
    scheduleFit.careTargets = alignment.targets;
    scheduleFit.careRelayout = {
      midtermFrom: alignment.midtermFrom,
      midtermTo: alignment.targets[0],
      shrunkRow: alignment.shrunkRow,
    };
  }
  const metadata = {
    scheduleBundle,
    plannerVersion: 1,
    contextReadKeys: outline ? [plan.name, outline.name] : [plan.name],
    scheduleFit,
  };
  const authorizationSummary = alignment
    ? `Adjust the schedule to cover Weeks 1–${termWeeks} with CARE at Weeks ${alignment.targets[0]} and ${termWeeks}; existing content is preserved.`
    : `Adjust the schedule to cover Weeks 1–${termWeeks}; existing content is preserved.`;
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
  rewriteWeekCell,
  weekFieldOf,
  parseRows,
  isCareRow,
  careTargetsFor,
};
