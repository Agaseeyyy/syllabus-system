"use strict";

// Deterministic facts about an instructor request, extracted ONCE and consumed
// by the strategy / fill / scope rules. The classifier owns meaning, but a fact
// is what the instructor literally said (a named section, a named week) or what
// the payload literally carried (selected book ids). Rules must check these
// facts rather than re-match the prose, so a model interpretation can never
// widen scope past a section or a week the instructor actually named.
//
// Pure: no server imports, no model calls. The week-span parser is the same one
// buildScheduledBlocks / plan rows use, so a named week resolves to real rows.

const { weekSpanFrom } = require("./delta-validator");
const { interpretRequestSemantics, extractWeekReferences, referenceYearWindow } = require("./request-interpretation");
const { parseRequestedReferenceCount } = require("../references/reference-count");

// Section identities named in prose, independent of the classifier. These are
// the two roles whose wording the feature's own prompts use. A request that
// names neither, names no target, and carries no explicit selection is the ONLY
// one allowed to widen to the dedicated bibliography collection.
const SAR_PATTERN = /\b(?:suggested\s+(?:additional\s+)?references?|additional\s+references?|bibliography|references?\s+section|reference\s+list)\b/i;
const LEARNING_PLAN_PATTERN = /\b(?:learning\s+plan|weekly\s+(?:plan|matrix|schedule)|teaching[-\s]learning\s+matrix|\bTLM\b)\b/i;

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

// A named week resolves to rows through the template's MAPPED week column.
// Only rows whose week span intersects a named range may be written.
function resolveWeekRowIndices({ weekRefs, rows, weekField }) {
  if (!weekField || !Array.isArray(rows) || weekRefs.length === 0) return [];
  const indices = [];
  rows.forEach((row, index) => {
    const span = weekSpanFrom(row?.[weekField]);
    if (!span) return;
    if (weekRefs.some(ref => span.start <= ref.end && ref.start <= span.end)) indices.push(index);
  });
  return indices;
}

function mappedWeekField(entry) {
  return (entry?.fields ?? []).find(field =>
    (field.semantic?.confirmed && field.semantic.role === "week_range") || field.binding === "week_range")?.name ?? null;
}

/**
 * Extract the deterministic facts of one request. `resolveInterpretation` has
 * already applied verbNegated / the selected-book add anchor, so the action
 * facts are READ from it, never re-derived from prose.
 *
 * @param {object} p
 * @param {string} p.instruction
 * @param {object} p.interpretation resolved resolveInterpretation() result
 * @param {object} p.structure template structure
 * @param {object} p.currentContents saved draft rows
 * @param {string[]|null} p.selectedBookIds payload ids
 * @param {Array} p.sections resolved section catalogue
 * @param {string[]} p.targetKeys normalized classifier targets
 * @param {string[]} p.explicitSections the payload's explicitly selected keys
 * @param {boolean} p.exclusiveBooks payload exclusivity flag
 */
function extractRequestFacts({ instruction, interpretation, structure, currentContents, selectedBookIds = null, sections = [], targetKeys = [], explicitSections = [], exclusiveBooks = false }) {
  const text = String(instruction ?? "");
  const semantics = interpretRequestSemantics(text);

  const byRole = role => sections.find(section =>
    section.semanticRole === role || (role === "references" && section.resourceContent === "references"))?.key ?? null;
  const proseSections = unique([
    ...(LEARNING_PLAN_PATTERN.test(text) ? [byRole("learning_plan")] : []),
    ...(SAR_PATTERN.test(text) ? [byRole("references")] : []),
  ]);

  // Facts win over the classifier: everything below is a named section — the
  // classifier's own targets, the payload's explicit selection, and a section
  // the prose literally names. Any one of them blocks the bibliography widen.
  const targetSections = unique([...targetKeys, ...explicitSections, ...proseSections]);

  const targetWeeks = [];
  const weekRefs = extractWeekReferences(text);
  if (weekRefs.length) {
    for (const entry of [...(structure?.loops ?? []), ...(structure?.variables ?? [])]) {
      const weekField = mappedWeekField(entry);
      if (!weekField) continue;
      const rows = Array.isArray(currentContents?.[entry.name]) ? currentContents[entry.name] : [];
      const rowIndices = resolveWeekRowIndices({ weekRefs, rows, weekField });
      if (rowIndices.length) targetWeeks.push({ key: entry.name, weekField, rowIndices, weekRefs, rowCount: rows.length });
    }
  }

  return {
    action: {
      referenceAction: interpretation.referenceAction,
      referenceActions: interpretation.referenceActions,
      // The shipped selected-book anchor's affirmative-verb evidence. Rules
      // read this instead of re-matching "add"/"remove"/negation words.
      addAffirmative: semantics.addVerbAffirmative,
    },
    targetSections,
    targetWeeks,
    selectedBooks: Array.isArray(selectedBookIds)
      ? [...new Set(selectedBookIds.filter(id => typeof id === "string" && id.trim()).map(id => id.trim()))]
      : [],
    counts: parseRequestedReferenceCount(text),
    yearWindow: referenceYearWindow(text),
    exclusivity: Boolean(exclusiveBooks),
  };
}

module.exports = { extractRequestFacts, resolveWeekRowIndices };
