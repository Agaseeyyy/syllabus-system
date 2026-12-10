"use strict";

const { SDG_FOCUS_ATTRIBUTE, isAiEditableTemplateField, removeMarkedSdgAnnotation } = require("@syllabus-system/shared");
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
  const stripped = removeMarkedSdgAnnotation(spaced)
    .replace(new RegExp(`<p[^>]*${SDG_FOCUS_ATTRIBUTE}="true"[^>]*>[\\s\\S]*?</p>`, "gi"), " ");
  return textOf(parse(stripped)).replace(/\s+/g, " ").trim();
}

// Server-owned row metadata (_rowId, _sdgIds, _sdgMapping, ...) can change on
// byte-identical teaching content. It must never make two rows look divergent
// nor make a section look edited for linked-update purposes.
function teachingValue(value) {
  if (Array.isArray(value)) return value.map(item => teachingValue(item));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value)
      .filter(([key]) => !key.startsWith("_"))
      .map(([key, child]) => [key, teachingValue(child)]));
  }
  return value;
}
function teachingSerialize(value) {
  return JSON.stringify(teachingValue(value));
}
function hasTeachingChange(before, after) {
  return teachingSerialize(before) !== teachingSerialize(after);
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
    // A week label with an agreeing pair is NOT drift, even when another pair
    // parsed into the same label. Keep those labels out entirely instead of
    // letting a spurious zero-coverage match win the de-dup.
    const agreeingLabels = new Set();
    for (const pair of pairs) {
      const summaryText = cellText(pair.summary[mirrored.summary.name]);
      const detailText = cellText(pair.detail[mirrored.detail.name]);
      const summaryTerms = terms(summaryText);
      if (summaryTerms.size < 3) continue;
      const label = pair.start === pair.end ? `Week ${pair.start}` : `Weeks ${pair.start}-${pair.end}`;
      if (coverage(summaryTerms, terms(detailText)) >= 0.2) {
        agreeingLabels.add(label);
        continue;
      }
      offers.push({ label, summaryText: summaryText.slice(0, 180), detailText: detailText.slice(0, 180) });
    }
    if (offers.length === 0) continue;
    // Two rows that share a week label cannot be told apart by the follow-up,
    // so repeated labels are dropped; an agreeing pair for the same label
    // suppresses the label altogether (no substantive source/target divergence).
    const seenLabels = new Set();
    const uniqueOffers = offers.filter(offer => {
      if (agreeingLabels.has(offer.label) || seenLabels.has(offer.label)) return false;
      seenLabels.add(offer.label);
      return true;
    });
    if (uniqueOffers.length === 0) continue;

    for (const action of detailChanged === null ? ["update_detail", "update_summary"] : [detailChanged ? "update_summary" : "update_detail"]) {
      const toSummary = action === "update_summary";
      findings.push({
        action,
        sourceSection: toSummary ? detailKey : summaryKey,
        sourceLabel: ((toSummary ? detailEntry : summaryEntry).label) ?? (toSummary ? detailKey : summaryKey),
        targetSection: toSummary ? summaryKey : detailKey,
        targetLabel: ((toSummary ? summaryEntry : detailEntry).label) ?? (toSummary ? summaryKey : detailKey),
        rows: uniqueOffers.slice(0, 12).map(offer => ({ label: offer.label, topic: toSummary ? offer.detailText : offer.summaryText })),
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
  if (finding.splitRows?.length) {
    return `Split the ${finding.targetLabel} row for ${finding.rows[0].label} into ${finding.splitRows.length} rows, one per week, each with a short topic that reflects the matching ${finding.sourceLabel} row:\n${finding.splitRows.map(row => `- ${row.label}: "${row.topic}"`).join("\n")}\nReplace only that row and keep every other row unchanged. Write short topic labels, not paragraphs.`;
  }
  if (finding.action === "rename_mention") {
    return `In the ${finding.targetLabel}, replace only these mentions so each one uses the current ${finding.sourceLabel} name:\n${finding.rows.map(row => `- "${row.label}" becomes "${row.topic}"`).join("\n")}\nKeep every other word, criterion, percentage and row unchanged.`;
  }
  if (finding.action === "update_summary") {
    return `Retitle the ${finding.targetLabel} topic of only these rows so each one reflects what the matching ${finding.sourceLabel} row now covers:\n${lines.join("\n")}\nKeep every other row unchanged. Change only that topic cell: keep the week range, contact hours and any annotation such as SDG focus exactly as written, and write a short topic label rather than a paragraph.`;
  }
  return `Revise the ${finding.targetLabel} content of only these rows so each one describes the same topic as the matching ${finding.sourceLabel} row:\n${lines.join("\n")}\nKeep every other row unchanged. Within each edited row change only its content: preserve the week range, SDG focus line, learning activities, resources, outcomes, assessment and contact hours exactly as written.`;
}

/**
 * Correspondence proposed by the operations call, checked here. A pair is only
 * usable when both sides name real rows and cover exactly the same weeks; the
 * model may split or merge rows, the code decides whether the arithmetic holds.
 */
// The row's own topic: the longest editable cell that is not a bibliographic
// list, so an offer never quotes references as if they were the topic.
function rowText(row, loop) {
  const cells = (loop?.fields ?? [])
    .filter(field => isAiEditableTemplateField(field, loop))
    .map(field => cellText(row[field.name]))
    .filter(Boolean);
  const isCitation = text => /biblionumber=|doi\.org|\b(?:19|20)\d{2}\b/.test(text);
  return cells.filter(text => !isCitation(text)).sort((a, b) => b.length - a.length)[0]
    ?? cells.sort((a, b) => b.length - a.length)[0] ?? "";
}

/**
 * Closed candidate set for adjudication: the counterpart rows whose weeks
 * overlap the rows this edit changed. Arithmetic only; whether they still
 * match is not decided here.
 */
function counterpartCandidates({ before, after, structure, changedSections }) {
  const sources = (Array.isArray(changedSections) ? changedSections : [changedSections]).filter(Boolean);
  const loops = (structure?.loops ?? []).filter(loop => ["learning_plan", "course_outline"].includes(roleOfEntry(loop)));
  const out = [];
  const changed = [];
  for (const sourceKey of sources) {
    const sourceEntry = findStructureEntry(structure, sourceKey);
    const afterRows = rowsOf(after, sourceKey);
    const beforeRows = rowsOf(before, sourceKey);
    const week = weekColumnOf(sourceEntry, afterRows);
    if (!week) continue;
    const changedRows = afterRows.filter((row, index) => {
      const serialized = teachingSerialize(row);
      // An identical row is untouched wherever it moved to; id first, then
      // teaching content (private metadata ignored), then position, so an
      // insertion or an SDG-only write never marks its neighbours as edited.
      const original = (row._rowId && beforeRows.find(old => old._rowId === row._rowId))
        || beforeRows.find(old => teachingSerialize(old) === serialized)
        || beforeRows[index];
      return !original || teachingSerialize(original) !== serialized;
    });
    const weeks = new Set();
    for (const row of changedRows) {
      const span = weekSpanFrom(row[week.name]);
      if (span) for (let weekNumber = span.start; weekNumber <= span.end; weekNumber += 1) weeks.add(weekNumber);
    }
    if (weeks.size === 0) continue;
    for (const row of changedRows) {
      const span = weekSpanFrom(row[week.name]);
      if (span) changed.push({ section: sourceKey, label: span.start === span.end ? `Week ${span.start}` : `Weeks ${span.start}-${span.end}`, text: rowText(row, sourceEntry).slice(0, 240) });
    }
    for (const target of loops) {
      if (target.name === sourceKey) continue;
      const targetRows = rowsOf(after, target.name);
      const targetWeek = weekColumnOf(target, targetRows);
      if (!targetWeek) continue;
      const overlapping = targetRows.map(row => ({ row, span: weekSpanFrom(row[targetWeek.name]) }))
        .filter(entry => entry.span && Array.from({ length: entry.span.end - entry.span.start + 1 }, (_, i) => entry.span.start + i).some(value => weeks.has(value)));
      if (overlapping.length === 0) continue;
      out.push({
        sourceSection: sourceKey, targetSection: target.name, targetLabel: target.label ?? target.name,
        rows: overlapping.map(({ row, span }) => ({ label: span.start === span.end ? `Week ${span.start}` : `Weeks ${span.start}-${span.end}`, text: rowText(row, target).slice(0, 240) })),
      });
    }
  }
  return { candidates: out, changed };
}

function validateRelatedPairs({ pairs, contents, structure, changedSections }) {
  const sources = Array.isArray(changedSections) ? changedSections : [changedSections].filter(Boolean);
  const findings = [];
  for (const pair of Array.isArray(pairs) ? pairs : []) {
    const changedSection = sources.find(key => findStructureEntry(structure, key)?.name !== findStructureEntry(structure, pair?.targetSection)?.name && Array.isArray(contents?.[key]));
    if (!changedSection) continue;
    const targetEntry = findStructureEntry(structure, pair?.targetSection);
    const targetRole = roleOfEntry(targetEntry);
    if (!targetEntry || !["learning_plan", "course_outline"].includes(targetRole)) continue;
    if (targetEntry.name === changedSection) continue;
    const targetRows = rowsOf(contents, targetEntry.name);
    const sourceRows = rowsOf(contents, changedSection);
    if (targetRows.length === 0 || sourceRows.length === 0) continue;
    const targetWeek = weekColumnOf(targetEntry, targetRows);
    const sourceEntry = findStructureEntry(structure, changedSection);
    const sourceWeek = weekColumnOf(sourceEntry, sourceRows);
    if (!targetWeek || !sourceWeek) continue;

    const weeksOfLabels = labels => {
      const weeks = new Set();
      for (const label of Array.isArray(labels) ? labels : []) {
        const span = weekSpanFrom(label);
        if (!span) return null;
        for (let week = span.start; week <= span.end; week += 1) weeks.add(week);
      }
      return weeks.size > 0 ? weeks : null;
    };
    const sourceWeeks = weeksOfLabels(pair.sourceWeeks);
    const targetWeeks = weeksOfLabels(pair.targetWeeks);
    if (!sourceWeeks || !targetWeeks) continue;
    if (sourceWeeks.size !== targetWeeks.size || [...sourceWeeks].some(week => !targetWeeks.has(week))) continue;

    const rowsFor = (rows, weekField, weeks) => rows.filter(row => {
      const span = weekSpanFrom(row[weekField.name]);
      if (!span) return false;
      for (let week = span.start; week <= span.end; week += 1) if (!weeks.has(week)) return false;
      return true;
    });
    const matchedSource = rowsFor(sourceRows, sourceWeek, sourceWeeks);
    const matchedTarget = rowsFor(targetRows, targetWeek, targetWeeks);
    if (matchedSource.length === 0 || matchedTarget.length === 0) continue;
    // The summary can grow to one row per detailed week; the reverse would ask
    // the detail to invent weekly text the summary never carried.
    const split = matchedTarget.length !== matchedSource.length;
    if (split && (targetRole !== "course_outline" || matchedTarget.length !== 1)) continue;


    const sourceText = matchedSource.map(row => rowText(row, sourceEntry)).join(" ").trim();
    const targetText = matchedTarget.map(row => rowText(row, targetEntry)).join(" ").trim();
    const sourceTerms = terms(sourceText);
    if (sourceTerms.size < 3) continue;
    if (coverage(sourceTerms, terms(targetText)) >= 0.2) continue;

    const labels = [...targetWeeks].sort((a, b) => a - b);
    const labelText = labels.length === 1 ? `Week ${labels[0]}` : `Weeks ${labels[0]}-${labels[labels.length - 1]}`;
    if (findings.some(finding => finding.rows.some(row => row.label === labelText))) continue;
    findings.push({
      action: targetRole === "learning_plan" ? "update_detail" : "update_summary",
      sourceSection: changedSection,
      targetSection: targetEntry.name,
      sourceLabel: sourceEntry?.label ?? changedSection,
      targetLabel: targetEntry.label ?? targetEntry.name,
      rows: [{ label: labelText, topic: sourceText.slice(0, 180) }],
      sourceWeeks: matchedSource.map(row => {
        const span = weekSpanFrom(row[sourceWeek.name]);
        return span.start === span.end ? `Week ${span.start}` : `Weeks ${span.start}-${span.end}`;
      }),
      ...(split ? { splitRows: matchedSource.map(row => {
        const span = weekSpanFrom(row[sourceWeek.name]);
        return { label: span.start === span.end ? `Week ${span.start}` : `Weeks ${span.start}-${span.end}`, topic: rowText(row, sourceEntry).slice(0, 180) };
      }) } : {}),
    });
  }
  return findings;
}


const ACTIVITY_ROLES = ["assessment", "learning_activity"];

function activityTextOf(row, loop) {
  return (loop?.fields ?? [])
    .filter(field => field.semantic?.confirmed === true && ACTIVITY_ROLES.includes(field.semantic.role))
    .map(field => cellText(row[field.name]))
    .filter(Boolean)
    .join(" ");
}

/**
 * Closed candidate set for wording relations: the criteria rows that share a
 * word with the activities an edit changed. Whether the criterion still names
 * a real activity is decided by the model and checked below.
 */
const MENTION_SOURCE_ROLES = ["learning_plan", "course_requirements"];
const MENTION_TARGET_FIELD = { grading_system: "grading_criteria", alignment: "assessment" };

function sourceEntityText(row, loop) {
  if (roleOfEntry(loop) === "course_requirements") {
    const field = columnByRole(loop, "requirement_tasks");
    return field ? cellText(row[field.name]) : "";
  }
  return activityTextOf(row, loop);
}

function targetMentionText(row, loop) {
  const field = columnByRole(loop, MENTION_TARGET_FIELD[roleOfEntry(loop)]);
  return field ? cellText(row[field.name]) : "";
}

function changedRowsOf(before, after, key) {
  const afterRows = rowsOf(after, key);
  const beforeRows = rowsOf(before, key);
  const pairs = [];
  afterRows.forEach((row, index) => {
    const serialized = teachingSerialize(row);
    const original = (row._rowId && beforeRows.find(old => old._rowId === row._rowId))
      || beforeRows.find(old => teachingSerialize(old) === serialized)
      || beforeRows[index];
    if (!original || teachingSerialize(original) !== serialized) pairs.push({ row, original });
  });
  return pairs;
}

/**
 * Closed candidate set for wording relations: target rows (grading criteria or
 * alignment tasks) that share a word with what the edit changed in a plan's
 * activities or a requirement's tasks. Whether the wording is stale is decided
 * by the model and checked below.
 */
function mentionCandidates({ before, after, structure, changedSections }) {
  const sources = (Array.isArray(changedSections) ? changedSections : [changedSections]).filter(Boolean);
  const sourceEntries = sources
    .map(key => findStructureEntry(structure, key))
    .filter(entry => entry && MENTION_SOURCE_ROLES.includes(roleOfEntry(entry)) && Array.isArray(after?.[entry.name]));
  const changed = [];
  for (const entry of sourceEntries) {
    for (const { row, original } of changedRowsOf(before, after, entry.name)) {
      const text = sourceEntityText(row, entry).slice(0, 240);
      if (!text) continue;
      // The old wording matters as much as the new: a target may still name it.
      const oldText = original ? sourceEntityText(original, entry).slice(0, 240) : "";
      changed.push({ section: entry.name, label: "", text, oldText });
    }
  }
  if (changed.length === 0) return { candidates: [], changed: [] };
  const changedTerms = terms(changed.map(entry => `${entry.text} ${entry.oldText}`).join(" "));
  const candidates = [];
  const targets = (structure?.loops ?? []).filter(loop => MENTION_TARGET_FIELD[roleOfEntry(loop)] && Array.isArray(after?.[loop.name]));
  for (const target of targets) {
    const rows = rowsOf(after, target.name)
      .map(row => ({ label: targetMentionText(row, target).slice(0, 80), text: targetMentionText(row, target) }))
      .filter(row => row.text && [...terms(row.text)].some(term => changedTerms.has(term)));
    if (rows.length === 0) continue;
    candidates.push({ targetSection: target.name, targetLabel: target.label ?? target.name, rows });
  }
  return { candidates, changed };
}

/**
 * A wording pair the model proposed: the target must name the old wording
 * verbatim, that wording must be gone from the source, and the new wording must
 * be present there. Weights, other mentions and every other row stay outside
 * this claim.
 */
function validateMentionPairs({ pairs, contents, structure, sourceSection }) {
  const sourceEntry = findStructureEntry(structure, sourceSection);
  if (!MENTION_SOURCE_ROLES.includes(roleOfEntry(sourceEntry))) return [];
  const sourceText = rowsOf(contents, sourceEntry.name)
    .map(row => sourceEntityText(row, sourceEntry))
    .join(" ").replace(/\s+/g, " ").toLowerCase();
  const phraseInSource = phrase => sourceText.includes(String(phrase).replace(/\s+/g, " ").trim().toLowerCase());
  const findings = [];
  for (const pair of Array.isArray(pairs) ? pairs : []) {
    const targetEntry = findStructureEntry(structure, pair?.targetSection);
    if (!MENTION_TARGET_FIELD[roleOfEntry(targetEntry)]) continue;
    const from = String(pair.from ?? "").trim();
    const to = String(pair.to ?? "").trim();
    if (!from || !to || from.toLowerCase() === to.toLowerCase()) continue;
    // A target may append its own artifact word ("… Rubric") that the source
    // never carries; every other word of the new wording must exist there.
    const TARGET_ONLY_WORDS = new Set(["rubric"]);
    const toTerms = [...terms(to)].filter(term => !TARGET_ONLY_WORDS.has(term));
    const sourceTerms = terms(sourceText);
    if (phraseInSource(from) || toTerms.length === 0 || toTerms.some(term => !sourceTerms.has(term))) continue;
    const row = rowsOf(contents, targetEntry.name)
      .find(candidate => targetMentionText(candidate, targetEntry).toLowerCase().includes(from.toLowerCase()));
    if (!row) continue;
    findings.push({
      action: "rename_mention",
      sourceSection: sourceEntry.name,
      sourceLabel: sourceEntry.label ?? sourceEntry.name,
      targetSection: targetEntry.name,
      targetLabel: targetEntry.label ?? targetEntry.name,
      rows: [{ label: from, topic: to }],
    });
  }
  return findings;
}

module.exports = {
  detectLinkedDrift, buildLinkedUpdateInstruction, validateRelatedPairs, counterpartCandidates,
  mentionCandidates, validateMentionPairs, teachingValue, teachingSerialize, hasTeachingChange,
};
