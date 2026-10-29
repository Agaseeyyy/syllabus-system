"use strict";

const { SDG_FOCUS_ATTRIBUTE, TOPIC_ROW_ID, isAiEditableTemplateField, removeTopicSdgAnnotation } = require("@syllabus-system/shared");
const { findStructureEntry, roleOfEntry, sectionsWithRole } = require("./intent-resolver");
const { parse, textOf } = require("./operation-document");
const { rowDeclaresCare, weekSpanFrom } = require("./delta-validator");

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "upon", "using", "used", "are",
  "will", "shall", "their", "them", "each", "other", "about", "basic", "intro", "introduction",
  "week", "weeks", "student", "students", "activity", "activities", "learning", "content",
]);

// A relation is named by the sections' confirmed roles, never by a template's
// labels or storage keys. A template may declare its own list in
// `structure.projections` to add or replace these.
const DEFAULT_PROJECTIONS = [
  { from: "course_outline", to: "learning_plan" },
];

function projectionsOf(structure) {
  const declared = Array.isArray(structure?.projections) && structure.projections.length > 0
    ? structure.projections
    : DEFAULT_PROJECTIONS;
  return declared.filter(relation => relation?.from && relation?.to);
}

function cellText(value) {
  if (typeof value !== "string") return "";
  // The SDG focus line belongs to the row, so it must not dominate a
  // comparison of what the row is actually about.
  const stripped = removeTopicSdgAnnotation(value)
    .replace(new RegExp(`<p[^>]*${SDG_FOCUS_ATTRIBUTE}="true"[^>]*>[\\s\\S]*?</p>`, "gi"), " ");
  return textOf(parse(stripped)).replace(/\s+/g, " ").trim();
}

function terms(text) {
  return new Set(text.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(" ").filter(word => word.length > 3 && !STOPWORDS.has(word)));
}

function overlap(a, b) {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const term of a) if (b.has(term)) shared += 1;
  return shared / Math.max(a.size, b.size);
}

function editableFields(loop) {
  return (loop?.fields ?? []).filter(field => isAiEditableTemplateField(field, loop) && field.binding !== "care_week_flag");
}

function spanRatio(rows, field) {
  return rows.length > 1 ? rows.filter(row => weekSpanFrom(row[field.name])).length / rows.length : 0;
}

/**
 * The week column. The template's own metadata designates it (role, binding or
 * storage key), and the designation is kept only if the cells really parse; a
 * section with no designation qualifies by reading as "Weeks 2 - 3". Contact
 * hours and outcome codes parse as bare numbers, so they cannot qualify without
 * one of those markers, and two surviving candidates means no projection.
 */
function weekColumnOf(loop, sample) {
  const fields = editableFields(loop);
  const designated = fields.filter(field =>
    field.semantic?.role === "week_range" || field.binding === "week_range" || field.name === "week_range");
  const candidates = designated.filter(field => spanRatio(sample, field) >= 0.6);
  if (candidates.length > 0) return candidates.length === 1 ? candidates[0] : null;
  const labelled = fields.filter(field => spanRatio(sample, field) >= 0.6 && sample.some(row =>
    /\bweeks?\s*\d/i.test(String(row[field.name] ?? "").replace(/<[^>]*>/g, " "))));
  return labelled.length === 1 ? labelled[0] : null;
}

function proseColumns(loop, sample, weekField) {
  return editableFields(loop)
    .filter(field => field !== weekField)
    .map(field => ({
      field,
      values: sample.map(row => terms(cellText(row[field.name]))),
    }))
    // A column of one-word cells mirrors nothing.
    .filter(entry => entry.values.some(value => value.size >= 3));
}

function matchedPairs(sourceRows, targetRows, sourceWeek, targetWeek) {
  const pairs = [];
  for (const source of sourceRows) {
    const span = weekSpanFrom(source[sourceWeek.name]);
    if (!span) continue;
    const matches = targetRows.filter(target => {
      const targetSpan = weekSpanFrom(target[targetWeek.name]);
      return targetSpan && targetSpan.start === span.start && targetSpan.end === span.end;
    });
    // Two divisions of the same week mean no provable correspondence, and a
    // target row the proposal cannot address by ID is not offerable.
    if (matches.length === 1 && matches[0][TOPIC_ROW_ID]) {
      pairs.push({ source, target: matches[0], start: span.start, end: span.end });
    }
  }
  return pairs;
}

/**
 * Which column of the target mirrors which column of the source, decided by the
 * rows that already agree rather than by any name. The winning pair has to be
 * both strong and clearly ahead of the runner-up.
 */
function resolveMirroredColumns(pairs, sourceColumns, targetColumns) {
  let best = null;
  const scores = [];
  for (const source of sourceColumns) {
    for (const target of targetColumns) {
      const scoresByPair = pairs.map(pair =>
        overlap(terms(cellText(pair.source[source.field.name])), terms(cellText(pair.target[target.field.name]))));
      const mean = scoresByPair.reduce((total, score) => total + score, 0) / scoresByPair.length;
      scores.push(mean);
      if (!best || mean > best.mean) best = { source: source.field, target: target.field, mean, scoresByPair };
    }
  }
  if (!best || pairs.length === 0 || !(best.mean >= 0.3)) return null;
  const runnerUp = [...scores].sort((a, b) => b - a)[1] ?? 0;
  if (runnerUp > best.mean - 0.08) return null;
  return { ...best, runnerUp };
}

/**
 * Related rows that no longer describe the same thing. Read-only: nothing here
 * authorizes a write, and a template whose columns cannot be told apart yields
 * nothing at all.
 */
function detectProjectionDrift({ contents, structure, changedSections = null }) {
  const findings = [];
  for (const relation of projectionsOf(structure)) {
    const sourceKeys = sectionsWithRole(structure, relation.from);
    const targetKeys = sectionsWithRole(structure, relation.to);
    if (sourceKeys.length !== 1 || targetKeys.length !== 1) continue;
    const [sourceKey] = sourceKeys;
    const [targetKey] = targetKeys;
    if (changedSections && !changedSections.includes(sourceKey)) continue;
    const sourceEntry = findStructureEntry(structure, sourceKey);
    const targetEntry = findStructureEntry(structure, targetKey);
    if (roleOfEntry(sourceEntry) !== relation.from || roleOfEntry(targetEntry) !== relation.to) continue;

    const sourceRows = (Array.isArray(contents?.[sourceKey]) ? contents[sourceKey] : [])
      .filter(row => row && typeof row === "object" && !rowDeclaresCare(row));
    const targetRows = (Array.isArray(contents?.[targetKey]) ? contents[targetKey] : [])
      .filter(row => row && typeof row === "object" && !rowDeclaresCare(row));
    if (sourceRows.length < 2 || targetRows.length < 2) continue;

    const sourceWeek = weekColumnOf(sourceEntry, sourceRows);
    const targetWeek = weekColumnOf(targetEntry, targetRows);
    if (!sourceWeek || !targetWeek) continue;
    const pairs = matchedPairs(sourceRows, targetRows, sourceWeek, targetWeek);
    if (pairs.length < 2) continue;
    const mirrored = resolveMirroredColumns(pairs, proseColumns(sourceEntry, sourceRows, sourceWeek), proseColumns(targetEntry, targetRows, targetWeek));
    if (!mirrored) continue;

    const stale = [];
    mirrored.scoresByPair.forEach((score, index) => {
      if (score >= 0.2) return;
      const pair = pairs[index];
      stale.push({
        rowId: pair.target[TOPIC_ROW_ID],
        weeks: pair.start === pair.end ? `Week ${pair.start}` : `Weeks ${pair.start}-${pair.end}`,
        topic: cellText(pair.source[mirrored.source.name]).slice(0, 180),
      });
    });
    if (stale.length > 0) {
      findings.push({
        sourceSection: sourceKey,
        targetSection: targetKey,
        targetLabel: targetEntry.label ?? targetEntry.description ?? targetKey,
        sourceLabel: sourceEntry.label ?? sourceEntry.description ?? sourceKey,
        rows: stale.slice(0, 12),
      });
    }
  }
  return findings;
}

/**
 * The instruction a confirmed linked update runs. Built from the rows detection
 * already read, so the bounded engine receives the same content-preserving
 * scope an instructor would type, and only the named weeks are reachable.
 */
function buildLinkedUpdateInstruction({ finding }) {
  const lines = finding.rows.map(row => `- ${row.weeks}: "${row.topic}"`);
  if (lines.length === 0) return null;
  return `Revise the ${finding.targetLabel} content of only these rows so each one describes the same topic as the matching ${finding.sourceLabel} row:\n${lines.join("\n")}\nKeep every other row unchanged. Within each edited row change only its content: preserve the week range, SDG focus line, learning activities, resources, outcomes, assessment and contact hours exactly as written.`;
}

module.exports = {
  detectProjectionDrift, buildLinkedUpdateInstruction, cellText, weekColumnOf,
  proseColumns, resolveMirroredColumns, matchedPairs,
};
