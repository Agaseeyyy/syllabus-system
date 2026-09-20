"use strict";

const { COURSE_INFO_BINDINGS, logBindingFallback } = require("../bindings");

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

const TITLE_CASE_CONNECTORS = new Set([
  "a", "an", "and", "as", "at", "but", "by", "for", "in", "nor", "of",
  "on", "or", "so", "the", "to", "up", "yet",
]);

const TITLE_CASE_ACRONYMS = new Set(["sdg", "tla", "po", "co", "pi", "ci", "it", "cs", "ai"]);
const ROMAN_TOKEN = /^(M{0,4}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3}))$/i;

/**
 * Deterministic Title Case for field labels.
 */
function toTitleCaseLabel(value) {
  if (value == null) return value;
  const s = String(value).trim();
  if (!s) return s;
  const labelIsAllCaps = s === s.toUpperCase();
  const withoutPossessive = s.replace(/([A-Za-z]+)(['’])/g, (m, w, ap) => `${w.toLowerCase()}${ap}`);
  return withoutPossessive
    .replace(/[A-Za-z]+/g, (word, offset, whole) => {
      const lower = word.toLowerCase();
      const prev = whole[offset - 1] || "";
      const next = whole[offset + word.length] || "";
      const isLastWord = /^\s*$/.test(whole.slice(offset + word.length));
      const isPossessiveS = prev === "'" || prev === "’";
      const isPluralMarker = prev === "(" || prev === "/";
      if (isPossessiveS && lower === "s") return "s";
      if (isPluralMarker && lower === "s") return "s";
      if (ROMAN_TOKEN.test(word)) return word.toUpperCase();
      if (isLastWord && TITLE_CASE_CONNECTORS.has(lower)) return word.charAt(0).toUpperCase() + lower.slice(1);
      if (!labelIsAllCaps && /^[A-Z]{2,}$/.test(word)) return word;
      const standalone = !/[A-Za-z-]/.test(prev) && !/[A-Za-z-]/.test(next);
      if (standalone && TITLE_CASE_ACRONYMS.has(lower)) return lower.toUpperCase();
      if (TITLE_CASE_CONNECTORS.has(lower)) return lower;
      return word.charAt(0).toUpperCase() + lower.slice(1);
    })
    .trim();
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

function normalizedAiKey(name) {
  return String(name ?? "").toLowerCase().replace(/[\s_-]/g, "");
}

function isCourseInfoVariableName(name) {
  const key = normalizedAiKey(name);
  const fixedExact = new Set([
    "coursetitle", "title", "coursecode", "code", "units", "semester",
    "semesteray", "semesteracademicyear", "semesterandacademicyear",
    "semestersy", "academicyear", "yearlevel", "programname",
    "curriculumname", "instructorname", "institutionname", "departmentname",
    "laboratorysupervisor",
  ]);
  if (fixedExact.has(key)) return true;
  if (key.includes("course") && key.includes("code")) return true;
  if (key.includes("course") && key.includes("title")) return true;
  return false;
}

function normalizeAiConfig(aiConfig, locked, name, isLoop, binding) {
  if (aiConfig && typeof aiConfig.enabled === "boolean") {
    return {
      enabled: Boolean(aiConfig.enabled),
      promptHint: typeof aiConfig.promptHint === "string" ? aiConfig.promptHint : undefined,
      dependsOn: Array.isArray(aiConfig.dependsOn) ? aiConfig.dependsOn.map(String) : undefined,
    };
  }
  if (!isLoop && locked) return { enabled: false };
  // Course metadata is autofilled from course records; the model must not
  // author it. The binding is the classifier's decision; the name list is a
  // logged fallback for unbound classifications only.
  if (!isLoop && binding && COURSE_INFO_BINDINGS.has(String(binding).toLowerCase())) {
    return { enabled: false };
  }
  if (!isLoop && !binding && isCourseInfoVariableName(name)) {
    logBindingFallback({ slot: name, fallbackUsed: "course_info_variable_name" });
    return { enabled: false };
  }
  return { enabled: true };
}

module.exports = {
  normalizeName,
  toTitleCaseLabel,
  cleanupLockedText,
  normalizeAiConfig,
  EXAMPLE_ROWS_MAX,
};
