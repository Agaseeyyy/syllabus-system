"use strict";

// Post-selection outcome accounting for instructor-chosen books.
//
// This is pure diagnostic enrichment of the server-owned citation contract.
// It never decides support, never mints a coverage claim, and never rewrites a
// mapping. It reads the FINAL validated `referenceMapping` (weekly citation
// bindings), grounded reference-list evidence, and suitable-reading records,
// then attaches a bounded `uses` list to each book in the optional proposal
// `selectionSummary`. Assessment decisions are recorded earlier by the planner;
// a decision that says "supported" is not the same as a book that was actually
// installed as a citation, so the two are kept separate here.

const MAX_USES_PER_BOOK = 12;
const MAX_TOPIC_CHARS = 120;

function boundedText(value) {
  return String(value ?? "").slice(0, MAX_TOPIC_CHARS);
}

/**
 * Collect the final, validated uses of catalog books from proposal groups.
 *
 * @param {object[]} groups - proposal groups whose metadata may carry a v5
 *   `referenceMapping`, `referenceEvidence`, or `selectionSummary`.
 * @param {object} [options]
 * @param {object} [options.referenceEvidenceByKey] - grounded reference-list
 *   records keyed by section; each record may carry bookId/renderedCitation.
 * @returns {Map<string, object[]>} bookId -> bounded use records.
 */
function collectBookUses(groups, { referenceEvidenceByKey = {} } = {}) {
  const usesByBook = new Map();
  const add = (bookId, use) => {
    if (!bookId || typeof bookId !== "string") return;
    const list = usesByBook.get(bookId) ?? [];
    if (list.length >= MAX_USES_PER_BOOK) return;
    // Avoid duplicate identical uses (e.g. the same row seen through two arrays).
    if (list.some(existing => existing.kind === use.kind && existing.rowIndex === use.rowIndex &&
      existing.role === use.role && existing.topic === use.topic)) return;
    list.push(use);
    usesByBook.set(bookId, list);
  };

  for (const group of groups ?? []) {
    const metadata = group?.metadata ?? {};
    // Authorized operations ground a reference list directly into group
    // metadata.referenceEvidence (bookId/renderedCitation), not into a separate
    // by-key map. Treat those installed records as reference-list appearances.
    const operationEvidence = Array.isArray(metadata.referenceEvidence) ? metadata.referenceEvidence : [];
    for (const record of operationEvidence) {
      if (!record || record.kind === "web" || !record.bookId) continue;
      add(record.bookId, {
        kind: "reference_list", rowIndex: null, topic: "", role: "listed",
        inBibliography: true, section: group.targetSection, renderedCitation: boundedText(record.renderedCitation),
      });
    }
    const mappings = Array.isArray(metadata.referenceMapping) ? metadata.referenceMapping : [];
    for (const mapping of mappings) {
      const rowIndex = Number.isInteger(mapping.rowIndex) ? mapping.rowIndex : null;
      const topic = boundedText(mapping.topicText);
      const rendered = Array.isArray(mapping.renderedCitations) ? mapping.renderedCitations : [];
      const sources = Array.isArray(mapping.sources) ? mapping.sources : [];
      sources.forEach((source, index) => {
        if (!source || source.kind === "web") return;
        const bookId = source.bookId;
        add(bookId, {
          kind: "weekly",
          rowIndex,
          topic,
          role: source.role ?? "credited",
          inBibliography: Boolean(source.inBibliography),
          renderedCitation: boundedText(rendered[index]),
        });
      });
      // Reviewed-but-refused sources that became recommended readings are a real
      // outcome for the instructor, but are never a credited weekly citation.
      // The planner's suitability records key the book as sourceId; accept the
      // bookId spelling too so alternate producers still resolve.
      for (const reading of mapping.suitableReadings ?? []) {
        const readingBookId = reading?.sourceId ?? reading?.bookId;
        if (readingBookId) add(readingBookId, {
          kind: "suitable_reading", rowIndex, topic: boundedText(reading.phrase ?? topic),
          role: "general_reading", inBibliography: false, renderedCitation: "",
        });
      }
    }
  }

  // Reference-list (e.g. Section VI) grounding is separate from weekly use. A
  // book can appear in the bibliography without being a weekly credited source.
  for (const [key, records] of Object.entries(referenceEvidenceByKey ?? {})) {
    if (!Array.isArray(records)) continue;
    for (const record of records) {
      if (!record || record.kind === "web" || !record.bookId) continue;
      add(record.bookId, {
        kind: "reference_list", rowIndex: null, topic: "", role: "listed",
        inBibliography: true, section: key, renderedCitation: boundedText(record.renderedCitation),
      });
    }
  }
  return usesByBook;
}

/**
 * Attach final validated uses and a derived status to each book in a selection
 * summary. Returns a new summary; the input is not mutated. Books with no
 * selection summary produce null. Uses are bounded and contain no raw model
 * output or evidence quotes.
 *
 * @param {object|null} summary - the requested-selection snapshot.
 * @param {object[]} groups - finalized proposal groups.
 * @param {object} [options]
 * @returns {object|null}
 */
function enrichSelectionSummary(summary, groups, options = {}) {
  if (!summary || !Array.isArray(summary.books)) return null;
  const usesByBook = collectBookUses(groups, options);
  const books = summary.books.map(book => {
    const uses = usesByBook.get(book.id) ?? [];
    const decisions = Array.isArray(book.decisions) ? book.decisions : [];
    const supported = decisions.some(decision => decision.verdict === "supported");
    const refused = decisions.some(decision => decision.verdict === "unsupported");
    const citedWeekly = uses.some(use => use.kind === "weekly" && use.role === "credited");
    const listed = uses.some(use => use.kind === "reference_list" || use.inBibliography);
    let finalStatus;
    // Older/recovered summaries may omit eligibility; a resolved record is the
    // safe default so the derived status is always a concrete string.
    const eligibility = book.eligibility ?? "resolved";
    if (eligibility !== "resolved") finalStatus = eligibility;
    else if (citedWeekly) finalStatus = "cited_weekly";
    else if (listed) finalStatus = "in_reference_list";
    else if (supported) finalStatus = "supported_not_installed";
    else if (uses.some(use => use.kind === "suitable_reading")) finalStatus = "suitable_reading";
    else if (refused) finalStatus = "refused";
    else finalStatus = "no_weekly_assessment";
    return { ...book, uses, finalStatus };
  });
  return { ...summary, books };
}

/**
 * Build the requested-selection snapshot shared by every citation-producing
 * route. `requestedIds` is the bounded, deduped list the server will actually
 * consider; `normalizedIds` may be longer (over-limit IDs retained) so they can
 * be reported rather than silently dropped. `policy` is optional: when an
 * authorized operation has not resolved a citation policy yet, eligibility
 * stays resolved/not_found/limit_exceeded rather than guessing an exclusion.
 *
 * @param {object} args
 * @returns {object|null} null when no selection was made.
 */
function buildSelectionSnapshot({ normalizedIds = [], requestedIds = [], records = [], exclusiveBooks = false, policy = null, assessmentRun = null, bookMeetsCitationPolicy = null, applies = true, scopeReason = null }) {
  if (!normalizedIds.length) return null;
  const decisions = assessmentRun?.selectionDecisions ?? [];
  const books = normalizedIds.map(id => {
    const book = records.find(record => record.id === id);
    let eligibility = "resolved";
    if (!applies) eligibility = "out_of_scope";
    else if (!requestedIds.includes(id)) eligibility = "limit_exceeded";
    else if (!book) eligibility = "not_found";
    else if (policy && bookMeetsCitationPolicy && !bookMeetsCitationPolicy(book, policy)) eligibility = "policy_excluded";
    return { id, title: book?.title ?? null, eligibility,
      decisions: decisions.filter(decision => decision.bookId === id) };
  });
  return { exclusive: Boolean(exclusiveBooks), applies, ...(scopeReason ? { scopeReason } : {}), books };
}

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

module.exports = { collectBookUses, enrichSelectionSummary, buildSelectionSnapshot, selectionScopeApplicable, MAX_USES_PER_BOOK };
