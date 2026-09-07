"use strict";

// Final-suggestion cache: identical generation inputs skip the LLM call.
// TTL + LRU cap prevents unbounded growth. Academic settings are part of
// the key — they shape the generated output (semester header, week ranges),
// so changing them must never serve a stale suggestion.

const FINAL_SUGGESTION_TTL_MS = Number(process.env.AI_SUGGESTION_CACHE_TTL_MS) || 6 * 60 * 60 * 1000;
const FINAL_SUGGESTION_MAX_ENTRIES = Number(process.env.AI_SUGGESTION_CACHE_MAX_ENTRIES) || 200;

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
  templateId,
  curriculumId,
}) {
  const normalizedPO = Array.isArray(selectedPO)
    ? selectedPO.map((po) => String(po).trim()).sort()
    : selectedPO ?? null;

  const subset = {
    syllabusId: syllabusId ?? null,
    courseId: courseId ?? null,
    // courseTitle is in the key because generation output names the course:
    // a renamed course with the same id and description must never serve a
    // cached suggestion built under the old name (QA finding: title was
    // omitted, so a rename returned stale output).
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
    // Tool availability changes the output's grounding behavior entirely
    // (QA finding: withBookLookup false->true served the toolless result).
    withBookLookup: Boolean(withBookLookup),
    // Template/curriculum identity: a revised template or a different
    // curriculum changes structure and content shape, not just wording —
    // outputs built under one must never serve the other (QA finding).
    templateId: templateId ?? null,
    curriculumId: curriculumId ?? null,
    // Revision state is identity, not detail: a revision and a fresh
    // generation of the same course/settings/instruction are different
    // requests and must never serve each other's cached output (QA finding:
    // a fresh generation after a revision received the revision's result —
    // oldSyllabusContents is normalized to a coarse summary because the full
    // object is large and its SHA-level identity adds nothing the presence
    // flag and revisionSourceId don't already carry).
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

// Coarse content summary for cache identity: row/text lengths are enough to
// distinguish distinct revision bases without hashing full payloads into the
// key. Two different bases with identical section shapes AND identical
// currentContents would collide — acceptable: currentContents itself is
// already in the key and carries the distinguishing content.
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
 * Store a suggestion. ttlMs overrides the standard TTL for results degraded
 * by external outages (cleared references): a short TTL keeps a post-recovery
 * re-request from serving the degraded state for hours.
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
