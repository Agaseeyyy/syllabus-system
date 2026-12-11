"use strict";

// Deterministic GAD/AI anchor hints for the learning plan. About five
// staggered rows per dimension are suggested from the plan's own rows,
// excluding CARE/exam/empty rows, and the hint goes into the generation
// prompt so the model can carry the concept in a desired learning outcome.
// Anchors steer only: nothing counts, trims, inserts, or rewrites generated
// text, and no outcome is enforced. A fresh draft's single all-blank shell
// row is never eligible, so the caller falls back to describeTermWeeks(19)
// style term-week rows when no plan row is eligible. AI anchors are emitted
// only when the course description or generated course outcomes mention AI.

const { learningPlanColumnRoles } = require("../../templates");
const { rowDeclaresCare, weekSpanFrom, termWeekFormulas } = require("./delta-validator");

const DIMENSION_KEYS = ["gad", "ai"];

// AI evidence gate: anchors suggest AI only where the course itself speaks
// of AI (description or generated course outcomes). No evidence, no AI list.
// Known limitation (D5): keyword evidence can false-positive on incidental
// AI mentions; accepted — the gate only ever suppresses anchors.
const AI_EVIDENCE_PATTERN = /\bAI-assisted\b|\bartificial intelligence\b|\bgenerative AI\b|\bAI\b/i;

function hasAiEvidence(text) {
  return AI_EVIDENCE_PATTERN.test(String(text ?? ""));
}

// Evidence for the AI gate: the course description plus every confirmed
// course-outcomes entry's text (resolved by semantic role, never by literal
// section name — the same resolution document-context.js uses). Values may
// be generated rows (tierContext) or saved rows (currentContents).
function resolveAiGrounded({ description = "", entries = [], tierContext = {}, currentContents = {} } = {}) {
  const flattenText = (v) => Array.isArray(v) ? v.map(flattenText).join(" ")
    : (v && typeof v === "object" ? Object.values(v).map(flattenText).join(" ") : String(v ?? ""));
  const texts = [String(description ?? "")];
  for (const entry of entries ?? []) {
    if (entry?.semantic?.confirmed && entry.semantic.role === "course_outcomes") {
      texts.push(flattenText(tierContext?.[entry.name]), flattenText(currentContents?.[entry.name]));
    }
  }
  return hasAiEvidence(texts.join(" "));
}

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

// ~5 evenly spread eligible rows per dimension, staggered by fraction so the
// two lists do not all collide (a shared row is fine, mirroring the reference).
function computeAnchors(describedRows = [], { aiGrounded = false } = {}) {
  const eligible = describedRows.filter(row => row?.eligible);
  const pick = (fractions) => [...new Set(fractions.map(f => eligible[Math.round(f * (eligible.length - 1))]?.rowIndex).filter(v => v !== undefined))];
  if (!eligible.length) return { gad: [], ai: [] };
  return {
    gad: pick([0, 0.25, 0.5, 0.75, 1]),
    ai: aiGrounded ? pick([0.15, 0.35, 0.55, 0.75, 0.92]) : [],
  };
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
  computeAnchors, buildAnchorHint, hasAiEvidence, resolveAiGrounded,
};
