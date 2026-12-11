"use strict";

// Deterministic GAD/AI anchor hints for the learning plan. Per CHED policy
// (user decision, 2026-12-11) GAD and responsible AI use are required in
// every course's orientation, so the anchor suggestion is restricted to the
// first eligible (orientation) row only — later weeks are never steered by
// a hint. CARE/exam/empty rows are excluded. Anchors steer only: nothing
// counts, trims, inserts, or rewrites generated text, and no outcome is
// enforced. A fresh draft's single all-blank shell row is never eligible, so
// the caller falls back to describeTermWeeks(19) style term-week rows when
// no plan row is eligible. No keyword-evidence gating exists by design:
// detection proved unreliable in both directions (false positives on
// ordinary words/names, false negatives on real carrying text).

const { learningPlanColumnRoles } = require("../../templates");
const { rowDeclaresCare, weekSpanFrom, termWeekFormulas } = require("./delta-validator");

const DIMENSION_KEYS = ["gad", "ai"];

const stripText = (value) => String(value ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();

function outcomeFieldOf(loop) {
  const fields = loop?.fields ?? [];
  return fields.find(f => f?.semantic?.confirmed && f.semantic.role === "learning_outcome")?.name
    ?? fields.find(f => f?.semantic?.role === "learning_outcome")?.name
    ?? fields.find(f => f?.binding === "learning_outcome")?.name
    ?? null;
}

// Institutional week structure, from the shared delta-validator formulas the
// syllabus prompt also uses. CARE weeks are the mid-term CARE week (one week
// after the midterm exam) and the final term week.
function termMilestoneInfo(termWeeks) {
  const weeks = Number(termWeeks);
  if (!Number.isInteger(weeks) || weeks < 4) return { examWeeks: [], careWeeks: [] };
  const { midtermWeek, midtermExamWeek, finalExamWeek } = termWeekFormulas(weeks);
  return { examWeeks: [midtermExamWeek, finalExamWeek], careWeeks: [midtermWeek, weeks] };
}

function describePlanRows({ contents = {}, loops = [], milestones = [] } = {}) {
  const milestoneSet = new Set((milestones ?? []).map(Number).filter(Number.isInteger));
  const described = [];
  for (const loop of loops) {
    if (loop?.semantic?.role !== "learning_plan") continue;
    const { weekField, topicField } = learningPlanColumnRoles(loop);
    const outcomeField = outcomeFieldOf(loop);
    if (!weekField || !topicField || !outcomeField) continue;
    const rows = Array.isArray(contents?.[loop.name]) ? contents[loop.name] : [];
    rows.forEach((row, rowIndex) => {
      const span = weekSpanFrom(row?.[weekField]);
      const care = rowDeclaresCare(row);
      const milestone = span ? [...milestoneSet].some(w => w >= span.start && w <= span.end) : false;
      const topic = String(row?.[topicField] ?? "");
      const outcome = String(row?.[outcomeField] ?? "");
      const empty = !stripText(row?.[weekField]) && !stripText(topic) && !stripText(outcome);
      described.push({
        planKey: loop.name, rowIndex, week: String(row?.[weekField] ?? ""),
        care, milestone,
        eligible: !care && !milestone && !empty,
      });
    });
  }
  return described;
}

// One described row per term week, for anchoring before any rows exist.
function describeTermWeeks(termWeeks) {
  const { examWeeks, careWeeks } = termMilestoneInfo(termWeeks);
  const weeks = Number(termWeeks);
  if (!Number.isInteger(weeks) || weeks < 4) return [];
  return Array.from({ length: weeks }, (_, i) => {
    const week = i + 1;
    const care = careWeeks.includes(week);
    const milestone = examWeeks.includes(week);
    return {
      planKey: null, rowIndex: i, week: `Week ${week}`,
      care, milestone, eligible: !care && !milestone,
    };
  });
}

// Orientation-only anchors: the first eligible row (the opening row) is the
// single suggested row for both dimensions. Later weeks receive dimension
// prose only when their own topic supports it — the model's judgment, never
// a hint. CARE/exam/empty rows are already excluded via eligibility.
function computeAnchors(describedRows = []) {
  const first = (describedRows ?? []).find(row => row?.eligible);
  if (!first) return { gad: [], ai: [] };
  return { gad: [first.rowIndex], ai: [first.rowIndex] };
}

function buildAnchorHint(describedRows = [], anchors = { gad: [], ai: [] }) {
  const byIndex = new Map(describedRows.map(row => [row.rowIndex, row]));
  const lines = [];
  for (const key of DIMENSION_KEYS) {
    for (const rowIndex of anchors[key] ?? []) {
      const row = byIndex.get(rowIndex);
      const label = stripText(row?.week) || `row ${rowIndex + 1}`;
      lines.push(`- ${label}: this row is a good place for a${key === "gad" ? " gender-responsive" : "n AI-assisted"} DLO only if its topic supports it.`);
    }
  }
  if (!lines.length) return "";
  return `\nDIMENSION ANCHOR ROWS (suggested before generation — a row should mention a dimension only when its topic supports it; never add a dimension to a topic to justify an outcome; other rows may also mention a dimension when the lesson genuinely supports it):\n${lines.join("\n")}\n`;
}

module.exports = {
  termMilestoneInfo, describePlanRows, describeTermWeeks,
  computeAnchors, buildAnchorHint,
};
