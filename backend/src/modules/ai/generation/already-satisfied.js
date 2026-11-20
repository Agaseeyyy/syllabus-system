"use strict";

// §63 — "Already satisfied" terminal outcome.
//
// An instructor-selected-book add whose books are ALL already cited in the
// target field is a no-op by definition. Reporting it as a generic failure
// ("Nothing was saved") reads as a defect. Identity is NOT re-implemented here:
// the citation registry resolves each requested book against the target cell,
// and citationLinesFromReferenceText (inside the registry) gives both the
// canonical HTML-list and legacy plain-line shapes the same treatment.

const { resolveCitationRegistry } = require("../references/citation-registry");
const { AppError } = require("../../../shared/utils/AppError");

const REASON_CODE = "ALREADY_SATISFIED";

function alreadySatisfiedMessage({ count, section }) {
  return `Already satisfied: ${count} requested book${count === 1 ? "" : "s"} are already cited in ${section}. No changes were needed.`;
}

function alreadySatisfiedError(outcome) {
  const error = new AppError(alreadySatisfiedMessage(outcome), 422);
  error.reasonCode = REASON_CODE;
  return error;
}

/**
 * @param {object} params
 * @param {string[]} params.selectedBookIds requested (resolved) book ids
 * @param {string[]} params.targetSections target field keys
 * @param {object} params.currentContents saved draft contents
 * @param {Array} [params.books] pre-resolved book records for the registry
 * @param {object} [params.client] prisma-compatible client (tests inject one)
 * @returns {Promise<{count:number,section:string}|null>} non-null only when EVERY
 *   requested book already resolves to a citation in EVERY target section.
 *   Partial / not-cited / unresolvable cases return null so the existing
 *   propose-the-remainder and refusal paths stay byte-identical.
 */
async function detectAlreadySatisfied({ selectedBookIds = [], targetSections = [], currentContents = {}, books, client } = {}) {
  const ids = [...new Set((selectedBookIds ?? []).filter(Boolean))];
  const sections = (targetSections ?? []).filter(Boolean);
  if (!ids.length || !sections.length) return null;

  try {
    for (const section of sections) {
      const text = typeof currentContents?.[section] === "string" ? currentContents[section] : "";
      const registry = await resolveCitationRegistry(text, books ?? [], client);
      const citedIds = new Set(registry.books.map(book => book.id));
      if (!ids.every(id => citedIds.has(id))) return null;
    }
    return { count: ids.length, section: sections.join(", ") };
  } catch {
    // Best-effort only. A resolution failure must never become a new failure
    // mode: the legacy no-op/refusal path still decides when this check cannot.
    return null;
  }
}

module.exports = { REASON_CODE, alreadySatisfiedMessage, alreadySatisfiedError, detectAlreadySatisfied };
