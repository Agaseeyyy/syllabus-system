"use strict";

// Reference post-processing for the section/segment path: the same grounding
// guarantees as the chunked references pass (QA invariant #28). Extracted
// verbatim from runSyllabusSuggestion — coverage verify with retry feedback,
// deterministic repair, categorized-group rebuild, humanization, and the
// outage honesty backstop.

const aiQueue = require("../queue");
const { generateOnce } = require("../llm/llm-call");
const { withRetry } = require("../llm/retry");
const {
  parseCatalogEntries,
  verifyReferencesCoverage,
  repairReferencesFromCatalog,
  isReferenceLikeEntry,
} = require("../references");
const {
  repairNormalizingReferences,
  rebuildCategorizedReferenceGroups,
  humanizeReferenceKeys,
  clearUnverifiableReferencesOnOutage,
  countReferenceEntries,
  trimReferenceEntries,
  quoteRefusalLine,
  formatPermittedTitles,
  selectedTitleFor,
} = require("./reference-postprocess");
const { stripAllEmptyRows } = require("./output-quality");
const { referenceYearWindow } = require("./request-interpretation");
const { referenceCountPolicy } = require("../references/reference-count");
const { AppError } = require("../../../shared/utils/AppError");

/**
 * Verify grounded references, retry once with gap feedback, then repair
 * deterministically from the catalog when gaps remain. Mutates result.
 */
async function verifyAndRetryReferences(p, plan) {
  const { result, toolTexts, llmCallArgs, onEvent, instruction, citationLedger } = p;
  const { referenceKeys, verifyChunk, outlineTopics, repairSubject, entryByName } = plan;
  // A window the instructor named literally ("the last five years") is a hard
  // floor for citations, not just the standing recency quota.
  const yearFloor = referenceYearWindow(instruction);

  const refFeedback = await verifyReferencesCoverage(verifyChunk, result, {
    seedTopics: null, // The component finalizer owns topic authorization.
    toolTexts,
    yearFloor,
    ledger: citationLedger,
  });
  if (!refFeedback) return;

  console.warn(`[ai.service] references grounding gaps (section path): ${refFeedback.slice(0, 240)}`);
  try {
    const retried = await aiQueue.enqueue({
      fn: () =>
        withRetry(() =>
          generateOnce({
            ...llmCallArgs,
            syllabusPrompt: llmCallArgs.syllabusPrompt + `\n\n${refFeedback}`,
            toolCollector: toolTexts,
          }),
        ),
    });
    for (const key of referenceKeys) {
      if (retried[key] !== undefined) result[key] = retried[key];
    }
  } catch (retryErr) {
    console.warn("[ai.service] references retry failed; keeping initial output:", retryErr?.message);
  }

  let uncoveredTopics = [];
  const postCheck = await verifyReferencesCoverage(verifyChunk, result, {
    seedTopics: null,
    toolTexts,
    final: true,
    yearFloor,
    ledger: citationLedger,
    onUncoveredTopics: (topics) => { uncoveredTopics = topics; },
  });
  if (!postCheck) return;

  console.warn(`[ai.service] references grounding gaps remain (section path): ${postCheck.slice(0, 240)}`);
  const repaired = await repairReferencesFromCatalog(
    verifyChunk,
    result,
    toolTexts,
    uncoveredTopics,
    outlineTopics,
    repairSubject,
    entryByName,
    { limit: plan.limit, citationPolicy: p.citationRequest, referenceEvidenceByKey: p.referenceEvidenceByKey, deferDiscovery: p.deferCitationDiscovery },
  );
  if (!repaired) return;
  if (repaired.cleared) {
    for (const key of referenceKeys) {
      if (typeof result[key] === "string") result[key] = "";
    }
    result.__referencesClearedByOutage = true;
    try { onEvent?.("grounding_gap", "No matching library books were available for course topics. The reference list was left empty."); } catch (_) {}
  } else {
    console.warn(`[ai.service] references repaired from catalog (section path): kept ${repaired.kept}, restored ${repaired.restored}`);
    try { onEvent?.("repaired", `Restored ${repaired.restored} verified library books to the reference list.`); } catch (_) {}
  }
}

/**
 * Apply the full reference grounding sequence to a single-call result.
 * @param {object} p
 * @param {object} p.result generation result (mutated in place)
 * @param {object} p.structure template structure
 * @param {Array} p.toolTexts lookupBook tool output texts
 * @param {object} p.llmCallArgs { llmModel, systemPrompt, syllabusPrompt, zodSchema, structure, schemaOptions, tools }
 * @param {Function} p.collectAnchoredOutlineTopicTexts anchored topic loader
 * @param {object} p.course
 * @param {string} p.effectiveCourseDescription
 * @param {object|null} p.currentContents
 * @param {object|null} p.oldSyllabusContents
 * @param {object|null} p.contextSections
 * @param {Array} p.loops active loops (for empty-row strip)
 * @param {Function|null} p.onEvent
 */
async function postProcessSectionReferences(p) {
  const { formatCatalogBooks } = require("../references/catalog-format");
  const { bookMeetsCitationPolicy } = require("../references/citation-policy");
  const selectedBooks = (p.selectedBooks ?? []).filter(book => book?.id && bookMeetsCitationPolicy(book, p.citationRequest));
  // Selected records are server-resolved catalog evidence, not lookup events.
  // Keep the actual tool collector untouched while adapting the records to the
  // existing verification and identity-preserving repair contract.
  const selectedCatalogText = formatCatalogBooks(selectedBooks);
  p = { ...p, deferCitationDiscovery: p.exclusiveBooks || p.deferCitationDiscovery,
    toolTexts: [...(p.exclusiveBooks ? [] : p.toolTexts ?? []), ...(selectedCatalogText ? [selectedCatalogText] : [])] };
  const {
    result,
    structure,
    toolTexts,
    instruction,
    referenceActions = [],
    collectAnchoredOutlineTopicTexts,
    course,
    effectiveCourseDescription,
    currentContents,
    oldSyllabusContents,
    contextSections,
    loops,
    onEvent,
  } = p;

  const referenceKeys = [...(structure.variables ?? []), ...(structure.loops ?? [])]
    .filter((entry) => isReferenceLikeEntry(entry) && result[entry?.name] !== undefined)
    .map((entry) => entry.name);
  // Resolve a refused line through the canonical registry so the refusal can
  // name the record it belongs to. Best effort: an outage leaves it unresolved.
  const resolvedLine = async line => {
    try {
      const { resolveCitationRegistry } = require("../references/citation-registry");
      const registry = await resolveCitationRegistry(String(line), [], undefined, []);
      return registry.byLine.get(line) ?? null;
    } catch (_) {
      return null;
    }
  };
  const assertExclusiveReferences = async () => {
    if (!p.exclusiveBooks) return;
    const { citationLinesFromReferenceText, isBibliographicLine, matchesFormattedCitation } = require("../references/citation-matching");
    const selectedEntries = parseCatalogEntries(selectedCatalogText ? [selectedCatalogText] : []);
    // A selection bullet is not content yet: the repair pass below replaces
    // [RefId:…] with the catalog citation it names, or drops an id the catalog
    // does not know. Judging the token here refuses a picked book as
    // "unresolved" and an invented id before repair can drop it. The gate that
    // runs after the repair judges what is actually written.
    const isSelectionBullet = line => /^\s*\[RefId:[^\]]+\][\s.,;]*$/iu.test(String(line));
    for (const key of referenceKeys) {
      const previous = new Set(citationLinesFromReferenceText(currentContents?.[key]));
      const additions = citationLinesFromReferenceText(result[key])
        .filter(line => !previous.has(line) && isBibliographicLine(line) && !isSelectionBullet(line));
      if (additions.some(line => !selectedEntries.some(entry => matchesFormattedCitation(line, entry)))) {
        // Name the refused line and, when the server can resolve it, the catalog
        // record it belongs to; the permitted set is the selected records that
        // passed the citation policy.
        const refusedLine = additions.find(line => !selectedEntries.some(entry => matchesFormattedCitation(line, entry)));
        const resolved = await resolvedLine(refusedLine);
        const reason = resolved
          ? `it resolves to ${selectedTitleFor(resolved)}, which is not in the instructor-selected books`
          : "its identity could not be resolved to an instructor-selected catalog record";
        const permittedTitles = formatPermittedTitles(selectedBooks.map(book => book.title));
        const permittedText = permittedTitles
          ? `The instructor-selected books are ${permittedTitles}. `
          : "No instructor-selected books are eligible for the requested source types. ";
        throw new AppError(`The new reference ${quoteRefusalLine(refusedLine)} in "${key}" was refused because ${reason}. ` +
          `${permittedText}No content was changed.`, 422);
      }
    }
  };
  await assertExclusiveReferences();
  const entryByName = new Map(
    [...(structure.variables ?? []), ...(structure.loops ?? [])].map((entry) => [entry?.name, entry]),
  );
  const countPolicy = referenceCountPolicy({ instruction, referenceActions });
  const referenceLimit = countPolicy?.action && referenceKeys.length === 1
    ? countPolicy.action === "replace"
      ? countPolicy.count
      : countReferenceEntries(currentContents?.[referenceKeys[0]]) + countPolicy.count
    : null;
  if (referenceKeys.length > 0 && parseCatalogEntries(toolTexts).length > 0) {
    const outlineTopics = await collectAnchoredOutlineTopicTexts(currentContents ?? oldSyllabusContents ?? contextSections ?? null, course, effectiveCourseDescription);
    const repairSubject = { title: course?.title ?? null, code: course?.courseCode ?? null, description: effectiveCourseDescription ?? null };
    const verifyChunk = { keys: referenceKeys, name: "references" };
    const plan = { referenceKeys, verifyChunk, outlineTopics, repairSubject, entryByName, limit: referenceLimit };
    try {
      await verifyAndRetryReferences(p, plan);
      // Unconditional idempotent repair: a clean verification can still
      // carry duplicate lines or metadata drift. Repair normalizes each
      // grounded line to its catalog citation and keeps grounded, relevant,
      // unique lines.
      const repaired = await repairNormalizingReferences(verifyChunk, result, toolTexts, outlineTopics, repairSubject, entryByName, { limit: referenceLimit, citationPolicy: p.citationRequest, referenceEvidenceByKey: p.referenceEvidenceByKey, deferDiscovery: p.deferCitationDiscovery });
      if (repaired && !repaired.cleared) {
        try { onEvent?.("repaired", "Normalized references to verified library records."); } catch (_) {}
      }
      await rebuildCategorizedReferenceGroups(referenceKeys, entryByName, result, toolTexts, outlineTopics, repairSubject, { limit: referenceLimit, citationPolicy: p.citationRequest, referenceEvidenceByKey: p.referenceEvidenceByKey, deferDiscovery: p.deferCitationDiscovery });
    } catch (verifyErr) {
      if (["REFERENCE_RELEVANCE_UNAVAILABLE", "REFERENCE_MINIMUM_NOT_MET", "CITATION_IDENTITY_AMBIGUOUS"].includes(verifyErr.reasonCode)) throw verifyErr;
      console.warn("[ai.service] references verification failed (non-blocking):", verifyErr?.message);
    }
    // Humanize author spans for parity with the chunked path. Runs outside
    // the verify try so an outage never ships raw MARC author soup. Only
    // author spans change; titles, years, URLs stay as verified.
    humanizeReferenceKeys(referenceKeys, result);
  }
  // Catalog honesty backstop: zero parseable catalog entries across every
  // lookupBook result (absent tool, outage, empty results) means reference
  // entries are unverifiable memory output. Fail closed to an honest empty
  // section. Template-example variables are exempt: their entries are
  // institutional content copied verbatim, not catalog citations.
  const referenceEntries = [...(structure.variables ?? []), ...(structure.loops ?? [])].map((entry) => ({
    name: entry?.name,
    isReferenceLike: isReferenceLikeEntry(entry),
    exampleContent: entry?.exampleContent,
    resourceContent: entry?.resourceContent,
  }));
  clearUnverifiableReferencesOnOutage(referenceEntries, result, { toolTexts, logLabel: "ai.service" });
  stripAllEmptyRows(result, loops);
  await assertExclusiveReferences();
  // A requested count is honored or refused, and the refusal cannot depend on
  // the catalog having answered. An outage empties the section above, which is
  // honest for an unqualified rewrite but not for "replace with N references":
  // shipping the blank list would silently delete the instructor's sources.
  if (referenceLimit && referenceKeys.length === 1) {
    const key = referenceKeys[0];
    result[key] = trimReferenceEntries(result[key], referenceLimit);
    const actual = countReferenceEntries(result[key]);
    if (actual < referenceLimit) {
      throw new AppError(
        `Only ${actual} verifiable references were available; the request asked for ${referenceLimit}. Nothing was changed. Expand the relevant catalog holdings or retry reference generation.`,
        422,
      );
    }
  }
}

module.exports = {
  postProcessSectionReferences,
};
