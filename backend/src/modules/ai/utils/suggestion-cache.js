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
    settings: {
      academicYear: settings?.academicYear ?? null,
      semester: settings?.semester ?? null,
      termWeeks: settings?.termWeeks ?? null,
    },
  };
  return JSON.stringify(subset);
}

function getCachedFinalSuggestion(key) {
  const entry = finalSuggestionCache.get(key);
  if (!entry) return undefined;
  if (Date.now() - entry.ts > FINAL_SUGGESTION_TTL_MS) {
    finalSuggestionCache.delete(key);
    return undefined;
  }
  return entry.result;
}

function setCachedFinalSuggestion(key, result) {
  if (finalSuggestionCache.size >= FINAL_SUGGESTION_MAX_ENTRIES) {
    const oldestKey = finalSuggestionCache.keys().next().value;
    if (oldestKey !== undefined) finalSuggestionCache.delete(oldestKey);
  }
  finalSuggestionCache.set(key, { result, ts: Date.now() });
}

module.exports = {
  finalSuggestionKey,
  getCachedFinalSuggestion,
  setCachedFinalSuggestion,
};
