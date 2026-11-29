"use strict";

// Explicitly requested cross-cutting themes ("requested concepts").
//
// WHY: generation prompts used to command the model to DROP anything the course
// description did not name, and the instruction scrubber then deleted any line
// that survived. That is correct for genuinely off-subject topics, but wrong
// for a pedagogical/professional theme the instructor explicitly asked to
// integrate (equity, gender-responsive practice, responsible technology use,
// sustainability, ...). This module extracts those *instructor-named* phrases
// once, from the instruction alone, so every downstream consumer can honor the
// same authoritative signal.
//
// Pure and role-driven: it uses structural phrase shapes (acronym + expansion,
// "responsible X", "X ethics", "X perspectives/lens", hyphenated adjectives,
// quoted phrases), NEVER a hardcoded theme lexicon. A brand-new theme named by
// an instructor is extracted the same way as a familiar one.

const MAX_CONCEPTS = 8;

// Generic acronyms that describe document structure, not an authored theme.
const GENERIC_ACRONYMS = new Set([
  "AI", "IT", "CO", "PO", "PI", "TLA", "DLO", "SLO", "CLO", "GPA", "URL", "HTML", "PDF", "DOCX", "LMS", "OS", "OSI", "TCP", "IP", "SQL", "API", "CPU", "GPU", "RAM", "ROM",
]);

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "without", "about", "existing", "topics", "topic", "course", "syllabus", "learning", "plan", "week", "weeks", "changing", "change", "include", "integrate", "add", "make", "using", "only", "content", "areas", "subject", "generated", "complete", "please", "should", "would", "could", "course", "current", "new", "also", "practices", "perspective", "perspectives",
]);

// An acronym naming the ISSUER of guidelines/memoranda/orders is provenance,
// not an authored theme. "CHED latest guidelines and memorandum" asks for the
// CHED documents, not for a "CHED" topic. A theme acronym such as GAD followed
// by "policy" stays a concept: it names no issuing document type and is not
// introduced by a provenance preposition.
const DOCUMENT_NOUN = "(?:guidelines?|memoranda|memorandum|memo|orders?|resolutions?|commission|agency|policies|policy)";
function issuerAcronyms(text) {
  const issuers = new Set();
  const pattern = new RegExp(`\\b([A-Z]{2,8})\\b(?:\\s+(latest|new|recent|updated))?\\s+(${DOCUMENT_NOUN})\\b`, "gi");
  for (const match of text.matchAll(pattern)) {
    const acronym = match[1];
    if (acronym !== acronym.toUpperCase()) continue; // /i also matches ordinary words
    const before = text.slice(Math.max(0, match.index - 40), match.index).toLowerCase();
    // Stop at the next preposition so "GAD policy based on CHED ..." cannot
    // borrow CHED's second document for GAD.
    const tail = text.slice(match.index + match[0].length)
      .split(/\b(?:based\s+on|from|per|under|for|in|on|to|with|about|of|issued\s+by)\b|,|;|\./i)[0];
    const secondDocument = new RegExp(`\\s+(?:and|or)\\s+(?:(?:latest|new|recent|updated)\\s+)?${DOCUMENT_NOUN}\\b`, "i").test(tail);
    const issuingPreposition = /\b(?:based\s+on|from|per|under|issued\s+by|through)\s*$/i.test(before);
    const isPolicy = /^polic(?:y|ies)$/i.test(match[3]);
    if (issuingPreposition || Boolean(match[2]) || secondDocument || !isPolicy) issuers.add(acronym);
  }
  return issuers;
}

function normalizePhrase(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

const EDGE_WORDS = new Set(["and", "or", "the", "of", "to", "with", "for", "in", "on", "from", "by", "as", "into", "that", "this", "a", "an", "is", "are", "be", "topic", "topics", "theme", "themes"]);

function addConcept(out, seen, phrase) {
  const words = String(phrase ?? "").trim().split(/\s+/).filter(Boolean);
  while (words.length && EDGE_WORDS.has(words[0].toLowerCase())) words.shift();
  while (words.length && EDGE_WORDS.has(words.at(-1).toLowerCase())) words.pop();
  const cleaned = words.join(" ");
  if (!cleaned) return;
  const key = normalizePhrase(cleaned);
  if (!key || key.length < 3 || STOP_WORDS.has(key) || seen.has(key)) return;
  seen.add(key);
  out.push(cleaned);
}

/**
 * Extract explicitly instructor-named cross-cutting concepts from an instruction.
 * Deduped, capped, and kept in the instructor's own wording (provenance).
 * @param {string} instruction
 * @returns {string[]}
 */
function extractRequestedConcepts(instruction) {
  const text = String(instruction ?? "");
  if (!text.trim()) return [];
  const out = [];
  const seen = new Set();
  const issuers = issuerAcronyms(text);

  // 1. Acronym, optionally introduced with its expansion: "GAD (Gender and Development)".
  for (const match of text.matchAll(/\b([A-Z]{2,8})(?:\s*\(\s*([^)]{3,80}?)\s*\))?/g)) {
    const acronym = match[1];
    if (!GENERIC_ACRONYMS.has(acronym) && !issuers.has(acronym)) addConcept(out, seen, acronym);
    if (issuers.has(acronym)) continue;
    if (match[2]) addConcept(out, seen, match[2]);
  }

  // 2. Quoted phrases (the instructor's exact words are authoritative).
  for (const match of text.matchAll(/["“]([^"”]{3,80})["”]/g)) addConcept(out, seen, match[1]);

  // 3. "responsible (use of) X" / "X ethics" / "X perspectives|lens|integration|mainstreaming".
  const ROLE_RE = new RegExp(
    [
      "\\b(responsible\\s+(?:use\\s+of\\s+)?[A-Za-z][\\w-]*(?:\\s+[A-Za-z][\\w-]*){0,2})",
      "\\b([A-Za-z][\\w-]*(?:\\s+[A-Za-z][\\w-]*){0,2}\\s+ethics)",
      "\\b([A-Za-z][\\w-]*(?:\\s+[A-Za-z][\\w-]*){0,3}\\s+(?:perspectives?|lens|integration|mainstreaming))",
    ].join("|"),
    "gi",
  );
  for (const match of text.matchAll(ROLE_RE)) {
    const phrase = match[1] || match[2] || match[3];
    addConcept(out, seen, phrase);
  }

  // 4. Hyphenated adjectives used on their own: "gender-responsive", "cross-cutting".
  for (const match of text.matchAll(/\b([A-Za-z]+(?:-[A-Za-z]+){1,3})\b/g)) addConcept(out, seen, match[1]);

  // An SDG-metadata request is not a prose theme request: keep only genuinely
  // non-SDG concepts so the SDG-only contract still applies unchanged.
  const concepts = isExplicitSdgRequest(text)
    ? out.filter(concept => !/\bsdgs?\b/i.test(concept))
    : out;
  return concepts.slice(0, MAX_CONCEPTS);
}

/**
 * True only for an explicit request to change SDG *metadata* (topic SDGs,
 * sdgIds, tag/set/clear SDGs, SDG focus) — not for prose that merely mentions
 * sustainability or an SDG-related theme.
 * @param {string} text
 */
function isExplicitSdgRequest(text) {
  const value = String(text ?? "");
  return /\b(?:topic\s+sdgs?|sdg\s*ids?|sdgids|sdg\s+(?:focus|metadata|payload|tags?|assignment|ids?)|(?:add|set|change|clear|tag|assign|update|remove|edit|only|keep)\b[^.]{0,70}\bsdgs?\b)/i.test(value);
}

/**
 * True when a line carries an authorized concept phrase. Used by the instruction
 * scrubber so a theme the instructor explicitly requested survives even though
 * its individual tokens are absent from the course description.
 */
function containsAuthorizedConcept(text, concepts = []) {
  if (!Array.isArray(concepts) || concepts.length === 0) return false;
  const normalizedText = normalizePhrase(text);
  if (!normalizedText) return false;
  return concepts.some(concept => {
    const normalized = normalizePhrase(concept);
    return normalized.length >= 3 && normalizedText.includes(normalized);
  });
}

/**
 * Which authorized concepts are absent from a section's topic/outcome cells.
 * Deterministic, read-only coverage check for observability.
 */
function missingAuthorizedConcepts({ contents = {}, structure = null, targetKeys = [], concepts = [] }) {
  if (!Array.isArray(concepts) || concepts.length === 0) return [];
  const keys = new Set(targetKeys.filter(Boolean));
  const sections = [...(structure?.loops ?? []), ...(structure?.variables ?? [])]
    .filter(entry => !keys.size || keys.has(entry.name));
  const haystack = sections
    .flatMap(entry => Array.isArray(contents?.[entry.name])
      ? contents[entry.name].flatMap(row => Object.values(row ?? {}))
      : [contents?.[entry.name]])
    .filter(value => typeof value === "string")
    .map(normalizePhrase)
    .join(" \n ");
  return concepts.filter(concept => !haystack.includes(normalizePhrase(concept)));
}

// An acronym and its parenthetical expansion ("GAD" / "Gender and Development")
// name ONE instructor concept. Week planning and web-source counts must not
// treat them as two independent subjects. The same test merges a phrase with a
// longer phrase that contains it.
function acronymOf(value) {
  const words = String(value ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 4) return null;
  return words.every(word => /^[A-Z]{1,8}$/.test(word)) ? words.join("").toLowerCase() : null;
}
function initialsOf(value) {
  return normalizePhrase(value).split(" ").filter(Boolean).map(word => word[0]).join("");
}
function aliases(a, b) {
  const aAcronym = acronymOf(a);
  const bAcronym = acronymOf(b);
  if (aAcronym && initialsOf(b) === aAcronym) return true;
  if (bAcronym && initialsOf(a) === bAcronym) return true;
  const left = normalizePhrase(a);
  const right = normalizePhrase(b);
  return Boolean(left) && Boolean(right) && (left.includes(right) || right.includes(left));
}
function distinctConcepts(concepts = []) {
  const out = [];
  for (const concept of Array.isArray(concepts) ? concepts : []) {
    if (!out.some(kept => aliases(kept, concept))) out.push(concept);
  }
  return out;
}

// True when the instructor named a source quantity ("two sources", "3
// references"). A multi-concept request with no such number may be satisfied
// by fewer sources when only some concepts can be verified.
const SOURCE_COUNT_WORDS = "(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten)";
const SOURCE_NOUN = "(?:sources?|references?|citations?|papers?|articles?)";
function hasExplicitSourceCount(text) {
  const value = String(text ?? "");
  return new RegExp(`\\b${SOURCE_COUNT_WORDS}\\b[^.]{0,40}\\b${SOURCE_NOUN}\\b`, "i").test(value)
    || new RegExp(`\\b${SOURCE_NOUN}\\b[^.]{0,24}\\b${SOURCE_COUNT_WORDS}\\b`, "i").test(value);
}

module.exports = {
  extractRequestedConcepts,
  isExplicitSdgRequest,
  containsAuthorizedConcept,
  missingAuthorizedConcepts,
  distinctConcepts,
  hasExplicitSourceCount,
  MAX_CONCEPTS,
};
