"use strict";

const { COURSE_INFO_BINDINGS } = require("../bindings");

/**
 * Normalizes field names into snake_case.
 */
function normalizeName(value) {
  return String(value ?? "")
    .trim()
    .replace(/[/(](s|es)[/)]?/gi, "$1")
    .replace(/[’\x27]s\b/gi, "")
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_{2,}/g, "_")
    .toLowerCase();
}

function cleanupLockedText(value) {
  return String(value ?? "")
    .replace(/\{[#/]?[\w]+\}/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Cap on example rows kept per loop. Rubric-style tables can run 60 rows;
// a dozen rows already carries the format, and prompt size stays bounded.
const EXAMPLE_ROWS_MAX = 12;

function normalizeAiConfig(aiConfig, locked, isLoop, binding) {
  if (aiConfig && typeof aiConfig.enabled === "boolean") {
    return {
      enabled: Boolean(aiConfig.enabled),
      promptHint: typeof aiConfig.promptHint === "string" ? aiConfig.promptHint : undefined,
      dependsOn: Array.isArray(aiConfig.dependsOn) ? aiConfig.dependsOn.map(String) : undefined,
    };
  }
  if (!isLoop && locked) return { enabled: false };
  // Course metadata is autofilled from course records; the model must not
  // author it. The binding is the classifier's role decision — the name-list
  // guess was deleted in Phase 5.
  if (!isLoop && binding && COURSE_INFO_BINDINGS.has(String(binding).toLowerCase())) {
    return { enabled: false };
  }
  return { enabled: true };
}

module.exports = {
  normalizeName,
  cleanupLockedText,
  normalizeAiConfig,
  EXAMPLE_ROWS_MAX,
};
