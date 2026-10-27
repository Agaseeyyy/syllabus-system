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
} = require("./reference-postprocess");
const { stripAllEmptyRows } = require("./output-quality");
const { referenceYearWindow } = require("./request-interpretation");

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
    seedTopics: outlineTopics,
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
    seedTopics: outlineTopics,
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
  const {
    result,
    structure,
    toolTexts,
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
  const entryByName = new Map(
    [...(structure.variables ?? []), ...(structure.loops ?? [])].map((entry) => [entry?.name, entry]),
  );
  if (referenceKeys.length > 0 && parseCatalogEntries(toolTexts).length > 0) {
    const outlineTopics = await collectAnchoredOutlineTopicTexts(currentContents ?? oldSyllabusContents ?? contextSections ?? null, course, effectiveCourseDescription);
    const repairSubject = { title: course?.title ?? null, code: course?.courseCode ?? null, description: effectiveCourseDescription ?? null };
    const verifyChunk = { keys: referenceKeys, name: "references" };
    const plan = { referenceKeys, verifyChunk, outlineTopics, repairSubject, entryByName };
    try {
      await verifyAndRetryReferences(p, plan);
      // Unconditional idempotent repair: a clean verification can still
      // carry duplicate lines or metadata drift. Repair normalizes each
      // grounded line to its catalog citation and keeps grounded, relevant,
      // unique lines.
      const repaired = await repairNormalizingReferences(verifyChunk, result, toolTexts, outlineTopics, repairSubject, entryByName);
      if (repaired && !repaired.cleared) {
        try { onEvent?.("repaired", "Normalized references to verified library records."); } catch (_) {}
      }
      await rebuildCategorizedReferenceGroups(referenceKeys, entryByName, result, toolTexts, outlineTopics, repairSubject);
    } catch (verifyErr) {
      if (["REFERENCE_RELEVANCE_UNAVAILABLE", "REFERENCE_MINIMUM_NOT_MET"].includes(verifyErr.reasonCode)) throw verifyErr;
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
}

module.exports = {
  postProcessSectionReferences,
};
