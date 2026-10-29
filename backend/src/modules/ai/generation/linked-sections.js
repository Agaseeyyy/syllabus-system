"use strict";

const { SDG_FOCUS_ATTRIBUTE, isAiEditableTemplateField, removeTopicSdgAnnotation } = require("@syllabus-system/shared");
const { findStructureEntry, roleOfEntry, sectionsWithRole } = require("./intent-resolver");
const { parse, textOf } = require("./operation-document");
const { rowDeclaresCare, weekSpanFrom } = require("./delta-validator");

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "upon", "using", "used", "are",
  "will", "shall", "their", "them", "each", "other", "about", "basic", "intro", "introduction",
  "week", "weeks", "student", "students", "activity", "activities", "learning", "content",
]);

// Relations are named by the sections' confirmed roles, never by a template's
// labels or storage keys. A template may declare its own lists in
// `structure.projections` / `structure.compositions` to add or replace these.
const DEFAULT_PROJECTIONS = [
  { from: "course_outline", to: "learning_plan" },
];
const DEFAULT_COMPOSITIONS = [
  { entities: "course_requirements", target: "grading_system", entityField: "requirement_tasks", mentionField: "grading_criteria" },
];

function declaredOf(structure, key, fallback) {
  const declared = Array.isArray(structure?.[key]) && structure[key].length > 0 ? structure[key] : fallback;
  return declared.filter(relation => relation && typeof relation === "object");
}

function cellText(value) {
  if (typeof value !== "string") return "";
  // Block boundaries are spaces: the plan writes one bullet per paragraph, and
  // joining them without one turns "Research Ethics" into "ComputingResearch".
  const spaced = value.replace(/<br\s*\/?>/gi, " ").replace(/<\/(?:p|div|li|ul|ol|h[1-6]|tr|td|th)>/gi, " ");
  // The SDG focus line belongs to the row, so it must not dominate a
  // comparison of what the row is actually about.
  const stripped = removeTopicSdgAnnotation(spaced)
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

function columnByRole(loop, role) {
  return editableFields(loop).find(field => field.semantic?.confirmed === true && field.semantic?.role === role) ?? null;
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
    .map(field => ({ field, values: sample.map(row => terms(cellText(row[field.name]))) }))
    // A column of one-word cells mirrors nothing.
    .filter(entry => entry.values.some(value => value.size >= 3));
}

function matchedPairs(summaryRows, detailRows, summaryWeek, detailWeek) {
  const pairs = [];
  for (const summary of summaryRows) {
    const span = weekSpanFrom(summary[summaryWeek.name]);
    if (!span) continue;
    const matches = detailRows.filter(detail => {
      const detailSpan = weekSpanFrom(detail[detailWeek.name]);
      return detailSpan && detailSpan.start === span.start && detailSpan.end === span.end;
    });
    // Two divisions of the same week mean no provable correspondence.
    if (matches.length === 1) pairs.push({ summary, detail: matches[0], start: span.start, end: span.end });
  }
  return pairs;
}

// How much of the summary's topic the detail actually covers. The two sides
// never match by size: the outline says "Review of related literature" and the
// plan says a paragraph about it.
function coverage(summaryTerms, detailTerms) {
  if (summaryTerms.size === 0) return 0;
  let shared = 0;
  for (const term of summaryTerms) if (detailTerms.has(term)) shared += 1;
  return shared / summaryTerms.size;
}

/**
 * Which column of the detail mirrors which column of the summary, decided by
 * the rows that already agree rather than by any name. The winning pair has to
 * be both strong and clearly ahead of the runner-up.
 */
function resolveMirroredColumns(pairs, summaryColumns, detailColumns) {
  let best = null;
  const scores = [];
  for (const summaryColumn of summaryColumns) {
    for (const detailColumn of detailColumns) {
      const scoresByPair = pairs.map(pair =>
        overlap(terms(cellText(pair.summary[summaryColumn.field.name])), terms(cellText(pair.detail[detailColumn.field.name]))));
      const mean = scoresByPair.reduce((total, score) => total + score, 0) / scoresByPair.length;
      scores.push(mean);
      if (!best || mean > best.mean) best = { summary: summaryColumn.field, detail: detailColumn.field, mean, scoresByPair };
    }
  }
  if (!best || pairs.length === 0 || !(best.mean >= 0.3)) return null;
  const runnerUp = [...scores].sort((a, b) => b - a)[1] ?? 0;
  if (runnerUp > best.mean - 0.08) return null;
  return { ...best, runnerUp };
}

function rowsOf(contents, key) {
  return (Array.isArray(contents?.[key]) ? contents[key] : [])
    .filter(row => row && typeof row === "object" && !rowDeclaresCare(row));
}

/**
 * Related rows that no longer describe the same thing. Read-only: nothing here
 * authorizes a write, and a template whose columns cannot be told apart yields
 * nothing at all. The changed side decides the direction: a summary edit leaves
 * the detail behind, and a detail edit leaves the summary behind.
 */
function detectProjectionDrift({ contents, structure, changedSections = null }) {
  const findings = [];
  for (const relation of declaredOf(structure, "projections", DEFAULT_PROJECTIONS)) {
    const summaryKeys = sectionsWithRole(structure, relation.from);
    const detailKeys = sectionsWithRole(structure, relation.to);
    if (summaryKeys.length !== 1 || detailKeys.length !== 1) continue;
    const [summaryKey] = summaryKeys;
    const [detailKey] = detailKeys;
    if (changedSections && !changedSections.includes(summaryKey) && !changedSections.includes(detailKey)) continue;
    const summaryEntry = findStructureEntry(structure, summaryKey);
    const detailEntry = findStructureEntry(structure, detailKey);
    if (roleOfEntry(summaryEntry) !== relation.from || roleOfEntry(detailEntry) !== relation.to) continue;

    const summaryRows = rowsOf(contents, summaryKey);
    const detailRows = rowsOf(contents, detailKey);
    if (summaryRows.length < 2 || detailRows.length < 2) continue;

    const summaryWeek = weekColumnOf(summaryEntry, summaryRows);
    const detailWeek = weekColumnOf(detailEntry, detailRows);
    if (!summaryWeek || !detailWeek) continue;
    const pairs = matchedPairs(summaryRows, detailRows, summaryWeek, detailWeek);
    if (pairs.length < 2) continue;
    const mirrored = resolveMirroredColumns(pairs, proseColumns(summaryEntry, summaryRows, summaryWeek), proseColumns(detailEntry, detailRows, detailWeek));
    if (!mirrored) continue;

    // A summary edit offers a detail rewrite; a detail edit offers a retitle.
    // With no change list this is verification, not inference, so both
    // directions are offered and the caller states which one it wants.
    const detailChanged = changedSections
      ? changedSections.includes(detailKey) && !changedSections.includes(summaryKey)
      : null;
    const offers = [];
    for (const pair of pairs) {
      const summaryText = cellText(pair.summary[mirrored.summary.name]);
      const detailText = cellText(pair.detail[mirrored.detail.name]);
      const summaryTerms = terms(summaryText);
      if (summaryTerms.size < 3) continue;
      if (coverage(summaryTerms, terms(detailText)) >= 0.2) continue;
      offers.push({
        label: pair.start === pair.end ? `Week ${pair.start}` : `Weeks ${pair.start}-${pair.end}`,
        summaryText: summaryText.slice(0, 180),
        detailText: detailText.slice(0, 180),
      });
    }
    if (offers.length === 0) continue;

    for (const action of detailChanged === null ? ["update_detail", "update_summary"] : [detailChanged ? "update_summary" : "update_detail"]) {
      const toSummary = action === "update_summary";
      findings.push({
        action,
        sourceSection: toSummary ? detailKey : summaryKey,
        sourceLabel: ((toSummary ? detailEntry : summaryEntry).label) ?? (toSummary ? detailKey : summaryKey),
        targetSection: toSummary ? summaryKey : detailKey,
        targetLabel: ((toSummary ? summaryEntry : detailEntry).label) ?? (toSummary ? summaryKey : detailKey),
        rows: offers.slice(0, 12).map(offer => ({ label: offer.label, topic: toSummary ? offer.detailText : offer.summaryText })),
      });
    }
  }
  return findings;
}

// A rubric heading and its requirement name differ only by the artifact word
// and punctuation, so the comparison strips both.
function canonicalEntity(text) {
  return String(text).toLowerCase().replace(/\brubric\b/g, " ").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

function requirementNames(rows, field) {
  return rows
    .map(row => cellText(row[field.name]).split(":")[0].trim())
    .filter(name => name.length >= 3 && name.split(/\s+/).length <= 8);
}

// Mentions live in the parenthetical list a criterion uses to name what it
// grades: "Project (Midterm Project Rubric, Final Project Rubric)".
function criterionMentions(text) {
  const mentions = [];
  for (const match of String(text).matchAll(/\(([^)]+)\)/g)) {
    for (const part of match[1].split(/[,;]|\band\b/i)) {
      const mention = part.trim();
      if (mention.length >= 3) mentions.push(mention);
    }
  }
  return mentions;
}

/**
 * A renamed requirement leaves its old name inside a grading criterion. A
 * mention is only stale when it names no current requirement and still closely
 * resembles one; exam rubrics sit at roughly half the words of a project
 * requirement and stay untouched, and a wholly different artifact is never
 * guessed at.
 */
function detectMentionDrift({ contents, structure, changedSections = null }) {
  const findings = [];
  for (const relation of declaredOf(structure, "compositions", DEFAULT_COMPOSITIONS)) {
    // A role can name both a loop and a variable (grades are a table and a
    // formula sentence), so only the row-based section can carry mentions.
    const entityKeys = sectionsWithRole(structure, relation.entities).filter(key => Array.isArray(contents?.[key]));
    const targetKeys = sectionsWithRole(structure, relation.target).filter(key => Array.isArray(contents?.[key]));
    if (entityKeys.length !== 1 || targetKeys.length !== 1) continue;
    const [entityKey] = entityKeys;
    const [targetKey] = targetKeys;
    if (changedSections && !changedSections.includes(entityKey)) continue;
    const entityEntry = findStructureEntry(structure, entityKey);
    const targetEntry = findStructureEntry(structure, targetKey);
    if (roleOfEntry(entityEntry) !== relation.entities || roleOfEntry(targetEntry) !== relation.target) continue;
    const entityField = columnByRole(entityEntry, relation.entityField);
    const mentionField = columnByRole(targetEntry, relation.mentionField);
    if (!entityField || !mentionField) continue;

    const names = requirementNames(rowsOf(contents, entityKey), entityField);
    if (names.length === 0) continue;
    const canonicalNames = names.map(name => ({ name, canonical: canonicalEntity(name) }));
    const stale = [];
    for (const row of rowsOf(contents, targetKey)) {
      for (const mention of criterionMentions(cellText(row[mentionField.name]))) {
        const mentionTerms = terms(canonicalEntity(mention));
        if (canonicalNames.some(candidate => candidate.canonical === canonicalEntity(mention))) continue;
        const scored = canonicalNames
          .map(candidate => ({ ...candidate, score: overlap(mentionTerms, terms(candidate.name)) }))
          .sort((a, b) => b.score - a.score)[0];
        if (!scored || scored.score < 0.6) continue;
        stale.push({ label: mention, topic: /\brubric\b/i.test(mention) ? `${scored.name} Rubric` : scored.name });
      }
    }
    if (stale.length === 0) continue;
    findings.push({
      action: "rename_mention",
      sourceSection: entityKey,
      sourceLabel: entityEntry.label ?? entityKey,
      targetSection: targetKey,
      targetLabel: targetEntry.label ?? targetKey,
      rows: stale.slice(0, 12),
    });
  }
  return findings;
}

/** Everything the offer surface can detect. Order is precedence, not severity. */
function detectLinkedDrift({ contents, structure, changedSections = null }) {
  return [
    ...detectProjectionDrift({ contents, structure, changedSections }),
    ...detectMentionDrift({ contents, structure, changedSections }),
  ];
}

/**
 * The instruction a confirmed linked update runs. Built from the rows detection
 * already read, so the bounded engine receives the same content-preserving
 * scope an instructor would type, and only the named rows are reachable.
 */
function buildLinkedUpdateInstruction({ finding }) {
  const lines = finding.rows.map(row => `- ${row.label}: "${row.topic}"`);
  if (lines.length === 0) return null;
  if (finding.action === "rename_mention") {
    return `In the ${finding.targetLabel}, replace only these mentions so each one uses the current ${finding.sourceLabel} name:\n${finding.rows.map(row => `- "${row.label}" becomes "${row.topic}"`).join("\n")}\nKeep every other word, criterion, percentage and row unchanged.`;
  }
  if (finding.action === "update_summary") {
    return `Retitle the ${finding.targetLabel} topic of only these rows so each one reflects what the matching ${finding.sourceLabel} row now covers:\n${lines.join("\n")}\nKeep every other row unchanged. Change only that topic cell: keep the week range, contact hours and any annotation such as SDG focus exactly as written, and write a short topic label rather than a paragraph.`;
  }
  return `Revise the ${finding.targetLabel} content of only these rows so each one describes the same topic as the matching ${finding.sourceLabel} row:\n${lines.join("\n")}\nKeep every other row unchanged. Within each edited row change only its content: preserve the week range, SDG focus line, learning activities, resources, outcomes, assessment and contact hours exactly as written.`;
}

module.exports = { detectLinkedDrift, buildLinkedUpdateInstruction };
