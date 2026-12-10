"use strict";

// Deterministic GAD/AI anchor hints for the learning plan. About five
// staggered rows per dimension are picked from the plan's own rows (or the
// term weeks before any rows exist), excluding CARE/exam/empty rows, and the
// hint goes into the generation prompt so the model can carry the concept in
// both the topic and the DLO. Anchors steer only: nothing counts, trims,
// inserts, or rewrites generated text, and no outcome is enforced.

const { learningPlanColumnRoles } = require("../../templates");
const { rowDeclaresCare, weekSpanFrom } = require("./delta-validator");

const DIMENSION_KEYS = ["gad", "ai"];
const DIMENSION_TOPIC_PHRASE = {
  gad: "the gender-responsive practice (e.g. gender-responsive and inclusive practice in this field)",
  ai: "the AI practice (e.g. AI-assisted research tools)",
};

const stripText = (value) => String(value ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();

function outcomeFieldOf(loop) {
  const fields = loop?.fields ?? [];
  return fields.find(f => f?.semantic?.confirmed && f.semantic.role === "learning_outcome")?.name
    ?? fields.find(f => f?.semantic?.role === "learning_outcome")?.name
    ?? fields.find(f => f?.binding === "learning_outcome")?.name
    ?? null;
}

// Exam (milestone) weeks for a term length: midterm exam one week before the
// mid-term CARE week, final exam in the last teaching week. Same formulas the
// syllabus prompt inlines for the model.
function planMilestoneWeeks(termWeeks) {
  const weeks = Number(termWeeks);
  if (!Number.isInteger(weeks) || weeks < 4) return [];
  const midtermWeek = Math.max(2, Math.floor((weeks - 2) / 2) + 1) + 1;
  const midtermExamWeek = Math.max(1, midtermWeek - 1);
  const finalExamWeek = Math.max(midtermExamWeek + 1, weeks - 1);
  return [midtermExamWeek, finalExamWeek];
}

// Institutional week structure. CARE weeks are the mid-term CARE week (one
// week after the midterm exam) and the final term week.
function termMilestoneInfo(termWeeks) {
  const weeks = Number(termWeeks);
  const examWeeks = planMilestoneWeeks(termWeeks);
  if (!Number.isInteger(weeks) || weeks < 4 || !examWeeks.length) return { examWeeks: [], careWeeks: [] };
  return { examWeeks, careWeeks: [examWeeks[0] + 1, weeks] };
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
        topic, outcome,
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
      care, milestone, eligible: !care && !milestone, topic: "", outcome: "",
    };
  });
}

// ~5 evenly spread eligible rows per dimension, staggered by fraction so the
// two lists do not all collide (a shared row is fine, mirroring the reference).
function computeAnchors(describedRows = []) {
  const eligible = describedRows.filter(row => row?.eligible);
  const pick = (fractions) => [...new Set(fractions.map(f => eligible[Math.round(f * (eligible.length - 1))]?.rowIndex).filter(v => v !== undefined))];
  if (!eligible.length) return { gad: [], ai: [] };
  return {
    gad: pick([0, 0.25, 0.5, 0.75, 1]),
    ai: pick([0.15, 0.35, 0.55, 0.75, 0.92]),
  };
}

function buildAnchorHint(describedRows = [], anchors = { gad: [], ai: [] }) {
  const byIndex = new Map(describedRows.map(row => [row.rowIndex, row]));
  const lines = [];
  for (const key of DIMENSION_KEYS) {
    for (const rowIndex of anchors[key] ?? []) {
      const row = byIndex.get(rowIndex);
      const label = stripText(row?.week) || `row ${rowIndex + 1}`;
      lines.push(`- ${label}: this row should carry a${key === "gad" ? " gender-responsive" : "n AI-assisted"} DLO; its Content Area topic should mention ${DIMENSION_TOPIC_PHRASE[key]} so the DLO follows from the topic.`);
    }
  }
  if (!lines.length) return "";
  return `\nDIMENSION ANCHOR ROWS (fixed before generation — carry each dimension only on its listed rows, in both the topic and the DLO):\n${lines.join("\n")}\nOn every other row, do not mention gender-responsive/GAD or AI-assisted/artificial intelligence in the topic or the desired learning outcome.\n`;
}

module.exports = {
  DIMENSION_KEYS, outcomeFieldOf, planMilestoneWeeks, termMilestoneInfo, describePlanRows, describeTermWeeks,
  computeAnchors, buildAnchorHint,
};
