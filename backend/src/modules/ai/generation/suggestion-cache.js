"use strict";

// Final-suggestion cache: identical generation inputs skip the LLM call.
// TTL + LRU cap prevents unbounded growth. Academic settings are part of
// the key — they shape the generated output (semester header, week ranges),
// so changing them must never serve a stale suggestion.

const FINAL_SUGGESTION_TTL_MS = Number(process.env.AI_SUGGESTION_CACHE_TTL_MS) || 6 * 60 * 60 * 1000;
const FINAL_SUGGESTION_MAX_ENTRIES = Number(process.env.AI_SUGGESTION_CACHE_MAX_ENTRIES) || 200;
const FINAL_SUGGESTION_PROMPT_VERSION = "rich-tables-topic-citations-v4-verified-web-evidence-11-scheduled-rendering-6-additional-view-1-record-identity-1-assessment-budget-1-topic-row-uuid-1-coordinated-routing-2-assessment-isolation-1-priority-waves-1";

const finalSuggestionCache = new Map();

/**
 * Build the cache key from all generation inputs.
 * @param {object} inputs - generateSyllabusSuggestion params plus resolved settings
 * @returns {string}
 */
function finalSuggestionKey({
  syllabusId,
  mode = "full",
  targetSection,
  includeKeys,
  currentContents,
  instruction,
  courseId,
  courseDescription,
  yearLevel,
  selectedPO,
  contextSections,
  settings,
  courseTitle,
  isRevision = false,
  revisionSourceId,
  oldSyllabusContents,
  withBookLookup = false,
  selectedBookIds = [],
  exclusiveBooks = false,
  templateId,
  curriculumId,
  standardsRevision,
}) {
  const normalizedPO = Array.isArray(selectedPO)
    ? selectedPO.map((po) => String(po).trim()).sort()
    : selectedPO ?? null;

  const subset = {
    syllabusId: syllabusId ?? null,
    standardsRevision: standardsRevision ?? null,
    promptVersion: FINAL_SUGGESTION_PROMPT_VERSION,
    courseId: courseId ?? null,
    // Include courseTitle in the key because generated output names the course.
    // A renamed course with the same ID and description must not serve
    // a cached suggestion created under the old name (QA finding).
    courseTitle: courseTitle ?? null,
    courseDescription: (courseDescription || "").trim(),
    mode,
    targetSection: mode === "section" ? (targetSection || "").trim() : null,
    includeKeys: (includeKeys ?? []).slice().sort(),
    currentContents: currentContents ?? null,
    instruction: (instruction || "").trim(),
    yearLevel: yearLevel ?? null,
    selectedPO: normalizedPO,
    contextSections: contextSections ?? null,
    // Tool availability changes grounding behavior.
    // QA finding: changing withBookLookup from false to true previously served the toolless result.
    withBookLookup: Boolean(withBookLookup),
    // Instructor-selected catalog books change which sources a run may cite,
    // so two runs with different targets are different requests.
    selectedBookIds: Array.isArray(selectedBookIds)
      ? [...new Set(selectedBookIds.map((id) => String(id).trim()).filter(Boolean))].sort()
      : [],
    // Exclusive mode restricts the candidate pool, so a run with the same
    // targets but a different flag must not serve the other's output.
    exclusiveBooks: Boolean(exclusiveBooks),
    // Template and curriculum identity.
    // A revised template or different curriculum changes structure and content.
    // Outputs created for one must not serve another (QA finding).
    templateId: templateId ?? null,
    curriculumId: curriculumId ?? null,
    // Revision state determines request identity.
    // A revision and a fresh generation are distinct requests.
    // They must not serve each other's cached output.
    // QA finding: a fresh generation after a revision received the revision result.
    // oldSyllabusContents is reduced to a short summary to limit key size.
    isRevision: Boolean(isRevision),
    revisionSourceId: revisionSourceId ?? null,
    oldSyllabusContentsSummary: oldSyllabusContents
      ? summarizeContentsForCacheKey(oldSyllabusContents)
      : null,
    settings: {
      academicYear: settings?.academicYear ?? null,
      semester: settings?.semester ?? null,
      termWeeks: settings?.termWeeks ?? null,
    },
  };
  return JSON.stringify(subset);
}

// Create a concise content summary for cache identity.
// Row and text lengths distinguish different revision bases
// without hashing full payloads into the key.
// Current contents are already in the key to provide distinguishing content.
function summarizeContentsForCacheKey(contents) {
  try {
    const summary = {};
    for (const [key, value] of Object.entries(contents ?? {})) {
      if (typeof value === "string") summary[key] = `s:${value.length}`;
      else if (Array.isArray(value)) summary[key] = `a:${value.length}`;
      else if (value && typeof value === "object") summary[key] = "o";
      else summary[key] = String(value ?? "");
    }
    return summary;
  } catch (_) {
    return "unserializable";
  }
}

function getCachedFinalSuggestion(key) {
  const entry = finalSuggestionCache.get(key);
  if (!entry) return undefined;
  const ttl = entry.ttlMs ?? FINAL_SUGGESTION_TTL_MS;
  if (Date.now() - entry.ts > ttl) {
    finalSuggestionCache.delete(key);
    return undefined;
  }
  return entry.result;
}

/**
 * Store a suggestion in the cache.
 * The ttlMs parameter overrides standard TTL for results degraded by outages.
 * A short TTL prevents serving empty references after the catalog recovers.
 */
function setCachedFinalSuggestion(key, result, ttlMs = undefined) {
  if (finalSuggestionCache.size >= FINAL_SUGGESTION_MAX_ENTRIES) {
    const oldestKey = finalSuggestionCache.keys().next().value;
    if (oldestKey !== undefined) finalSuggestionCache.delete(oldestKey);
  }
  finalSuggestionCache.set(key, {
    result,
    ts: Date.now(),
    ...(Number.isFinite(ttlMs) && ttlMs > 0 ? { ttlMs } : {}),
  });
}

module.exports = {
  finalSuggestionKey,
  getCachedFinalSuggestion,
  setCachedFinalSuggestion,
};
