"use strict";

// Selection applicability for instructor-chosen books. This is the guard that
// decides whether a request's selection may be injected into the engines at
// all: an inert selection (formatting-only or a non-citation authorized scope)
// must not widen the edit beyond its authorization. Assessment decisions that
// drive support verdicts are recorded separately by the planner; the derived,
// display-only selection summary was removed because it had no functional
// consumer and bloated every proposal payload.

/**
 * Whether an instructor's book selection applies to THIS authorized request.
 * Selection is inert on non-citation and formatting-only edits: injecting
 * selected records into a restyle or an outline-only request would widen the
 * edit beyond its authorization. Applicability comes from the actual authorized
 * section/operation roles, never the template-wide "has a references section"
 * flag.
 *
 * @param {object} args
 * @param {object} args.structure - analyzed template structure.
 * @param {string[]|null} args.requestedScope - explicitly authorized section
 *   keys (normalized), or null for a whole-draft generation.
 * @param {string} [args.referenceAction] - request strategy's reference action.
 * @param {boolean} args.includesReferences - template-wide reference presence.
 * @returns {{applies: boolean, reason: string}}
 */
function selectionScopeApplicable({ structure, requestedScope = null, referenceAction = "none", includesReferences = false } = {}) {
  // A restyle/reformat may relabel or reorder existing citations but must not
  // introduce new books, so selection stays inert regardless of scope.
  if (referenceAction === "reformat") return { applies: false, reason: "formatting_only" };
  const entries = [...(structure?.variables ?? []), ...(structure?.loops ?? [])];
  const canCite = entry => {
    if (!entry) return false;
    const role = entry.semantic?.confirmed ? entry.semantic.role : null;
    if (role === "references" || entry.resourceContent === "references" || entry.resourceContent === "mixed") return true;
    // A learning plan with a reference column can install weekly citations.
    if (role === "learning_plan") {
      const fields = entry.fields ?? [];
      return fields.some(field => (field.semantic?.confirmed && field.semantic.role === "references") ||
        ["references", "mixed"].includes(field.resourceContent));
    }
    return false;
  };
  if (Array.isArray(requestedScope) && requestedScope.length) {
    const applicable = requestedScope.some(key => canCite(entries.find(entry => entry.name === key)));
    return applicable
      ? { applies: true, reason: "authorized_citation_scope" }
      : { applies: false, reason: "no_citation_section_in_scope" };
  }
  // Whole-draft generation: the template decides whether books can be cited.
  return includesReferences
    ? { applies: true, reason: "whole_generation" }
    : { applies: false, reason: "no_reference_sections" };
}

module.exports = { selectionScopeApplicable };
