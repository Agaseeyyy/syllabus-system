"use strict";

/**
 * Deterministic instruction interpretation for the AI request pipeline.
 *
 * Two kinds of pattern live here and they are deliberately NOT equals:
 *
 *  - SYNTAX, first-class: term-week extraction and the explicit no-online
 *    restriction. Both read what the instructor literally said; neither guesses
 *    an action, and the no-online rule only ever *narrows* what may happen.
 *  - SEMANTICS, subordinate: whole-document scope, reference refresh, fill,
 *    preservation, rewrite. These are intent guesses, so `resolveInterpretation`
 *    makes them a fallback and a low-confidence supplement only. A confident
 *    LLM classification is never overridden by a regex.
 */

// Same band the scope verifier uses: below it the classification is treated as
// a hint that the regexes may still complete.
const CONFIDENT_MODEL_THRESHOLD = 0.75;

const WHOLE_DOCUMENT_PATTERN = /\b(?:the\s+)?(?:complete|entire|whole|all)\s+(?:the\s+)?(?:course\s+)?(?:syllabus|sections?|document|draft)\b|\bacross\s+(?:the\s+)?(?:complete\s+)?syllabus\b|\bthroughout\s+(?:the\s+)?(?:course|syllabus|program)\b/i;
const NEGATED_WHOLE_PATTERN = /\b(?:not|don't|do not|never|without|except|excluding|exclude)\b[^.]{0,60}\b(?:complete|entire|whole|all)\b[^.]{0,30}\b(?:syllabus|sections?|document|course|program)\b/i;
const EXPLICIT_EXCLUSION_PATTERN = /\b(?:except|excluding|exclude)\b/i;
const NO_ONLINE_PATTERN = /\b(?:no|not|don't|do not|without|avoid|exclude|excluding|disable)\b[^.]{0,50}\b(?:online|web|internet|urls?|websites?|external sources?)\b/i;
// "Add the selected book to Weeks 2-3" never says the word "reference" — the
// selection payload is what makes it a reference request, so the feature's own
// phrasing counts as a mention and an add (live P4r classified it as none).
const SELECTED_SOURCE_PATTERN = /\bselected\s+(?:books?|sources?|references?)\b/i;
const REFERENCE_MENTION_PATTERN = /\b(?:references?|bibliography|citations?)\b|\bselected\s+(?:books?|sources?|references?)\b/i;
const REFERENCE_REFRESH_PATTERN = /\b(?:references?|bibliography|citations?)\b[^.]{0,60}\b(?:up[- ]to[- ]date|latest|current|recent|refresh|updated?)\b|\b(?:update|refresh|modernize|replace)\b[^.]{0,40}\b(?:references?|bibliography|citations?)\b/i;
const REFERENCE_ADD_PATTERN = /\b(?:add|insert|append|include|suggest)\b[^.]{0,40}\b(?:references?|bibliography|citations?|sources?)\b|\b(?:add|insert|append|include|suggest|place|cite|put)\b[^.]{0,60}\bselected\s+(?:books?|sources?|references?)\b/i;
const FILL_MISSING_PATTERN = /\b(?:fill|complete|generate)\b[^.]{0,40}\b(?:empty|missing|blank|unfilled)\b|\b(?:empty|missing|blank)\b[^.]{0,20}\b(?:fields?|cells?|content)\b/i;
const FILL_ALL_PATTERN = /\b(?:other|remaining|rest|elsewhere|all|across|throughout)\b[^.]{0,30}\b(?:empty|missing|blank|fields?|sections?)\b|\b(?:empty|missing|blank)\b[^.]{0,30}\b(?:other|remaining|rest|elsewhere)\b/i;
// Which verb decides the engine when a request carries several: a rewrite of the
// whole collection (style or currency) outranks an append into it.
const REFERENCE_ACTION_PRIORITY = ["reformat", "refresh", "replace", "add"];

// "fill only <these>" is not a preservation phrase: narrowing comes from the
// classifier's typed scope and column facets, and a fill request without a
// rewrite already leaves existing content alone.
const PRESERVE_PATTERN = /\b(?:preserve|retain|do not (?:change|modify|rewrite))\b/i;
const REWRITE_PATTERN = /\b(?:rewrite|regenerate|rebuild|replace|redo)\b/i;
// A term length is named by the term itself. A number attached to a content
// unit ("a 3-week module", "the last 6 weeks") is not a term change, and these
// rules are only the fallback when no confident classification exists.
const TERM_WEEK_PATTERNS = [
  /\b(?:term|semester)(?:\s+length)?\b[^.;]{0,20}?\b(\d{1,2})\b/i,
  /\b(\d{1,2})[- ]\s*(?:week|weeks)\s+(?:term|semester)\b/i,
  /\b(?:number of weeks|weeks per term)\b\s*(?:to|of|at|is|=|:)?\s*(\d{1,2})\b/i,
];

function extractRequestedTermWeeks(instruction) {
  if (!instruction) return null;
  for (const pattern of TERM_WEEK_PATTERNS) {
    const match = String(instruction).match(pattern);
    if (!match) continue;
    const value = Number(match[1]);
    if (Number.isInteger(value) && value >= 1 && value <= 60) return value;
  }
  return null;
}

// Literal week citations in the request ("week 8", "weeks 2-3"), separate from
// a term-length change. A request may cite several weeks; every one is read.
function extractWeekReferences(instruction) {
  const references = [];
  for (const match of String(instruction ?? "").matchAll(/\bweeks?\s*(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?/gi)) {
    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : start;
    if (Number.isInteger(start) && Number.isInteger(end)) references.push({ start, end });
  }
  return references;
}

// A week the instructor named is as bounded by the term as a generated one.
// Asking to change the term length is the only way to reach a later week, so
// that request exempts itself from this check.
function outOfTermWeekReference(instruction, termWeeks, requestedTermWeeks = null) {
  if (!Number.isInteger(termWeeks) || termWeeks < 1 || Number.isInteger(requestedTermWeeks)) return null;
  return extractWeekReferences(instruction).find(reference => Math.max(reference.start, reference.end) > termWeeks) ?? null;
}

// Syntax-level recency request: the instructor literally named a window ("the
// last five years", "since 2021"). Read literally like the term-week rule, and
// only ever narrows what may be cited — "recent" alone never arms it, because
// that word is already the standing quota.
const WINDOW_NUMBER_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, twentyfive: 25, thirty: 30,
};

function referenceYearWindow(instruction, currentYear = new Date().getFullYear()) {
  if (!instruction) return null;
  const relative = /\b(?:within\s+the\s+|last|past|previous)\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|twentyfive|thirty)\s+years?\b/i
    .exec(String(instruction));
  if (relative) {
    const value = Number(relative[1]) || WINDOW_NUMBER_WORDS[relative[1].toLowerCase()];
    // A zero or negative window would put the floor at or beyond the current
    // year; the later range check rejects it, so "last 0 years" keeps no floor.
    if (Number.isInteger(value) && value >= 1 && value <= 60) return currentYear - value;
  }
  // Anchored to a plausible publication year. A wider \d{4} match once let
  // "from 3000" through, producing a floor in the future that propagated into
  // count/limit arithmetic and crashed generation downstream. A year that
  // cannot be a publication year is not a constraint: it is ignored, exactly
  // like a request that names no year at all.
  const since = /\b(?:since|from)\s+(\d{4})\b/i.exec(String(instruction));
  if (!since) return null;
  const year = Number(since[1]);
  if (!Number.isInteger(year) || year < 1900 || year > currentYear + 1) return null;
  return year;
}

function interpretRequestSemantics(instruction) {
  const text = String(instruction ?? "");
  const wholeDocument = WHOLE_DOCUMENT_PATTERN.test(text) && !NEGATED_WHOLE_PATTERN.test(text);
  // A negated verb must not be read as the action: "add no references" and
  // "do not add any references" are prohibitions, not appends. The window stops
  // at a sentence boundary so a negation about another clause cannot leak.
  const verbNegated = verbs =>
    new RegExp(`\\b(?:${verbs})\\s+(?:no|not|any)\\b|\\b(?:no|not|never|don't|dont)\\b[^.;]{0,20}\\b(?:${verbs})\\b`, "i").test(text);
  // A sentence that both modernizes the list and asks for new sources means both.
  // Suppressing the refresh read whenever "add" appeared was how a compound
  // reference request lost one of its verbs; the facet is a set now, so the two
  // readings coexist.
  const refreshesReferences = REFERENCE_REFRESH_PATTERN.test(text) && !verbNegated("update|refresh|modernize|replace");
  const addsReferences = REFERENCE_ADD_PATTERN.test(text) && !verbNegated("add|insert|append|include|suggest");
  return {
    wholeDocument,
    wholeDocumentEvidence: wholeDocument ? text.match(WHOLE_DOCUMENT_PATTERN)[0] : null,
    excludesSections: EXPLICIT_EXCLUSION_PATTERN.test(text),
    noOnline: NO_ONLINE_PATTERN.test(text),
    // A rule table can see both verbs in one sentence, so it emits the set rather
    // than choosing a winner. A style change is not derivable from wording alone
    // ("update the references" reads the same as "refresh"), so it stays with the
    // classifier.
    referenceActions: !REFERENCE_MENTION_PATTERN.test(text)
      ? []
      : [...new Set([
        ...(refreshesReferences ? ["refresh"] : []),
        ...(addsReferences ? ["add"] : []),
      ])],
    // Read by resolveInterpretation's selected-book anchor: an affirmative
    // add-verb must stand next to the selection phrase, or the mention is not
    // an addition (removals, negations and questions carry the same nouns).
    addVerbAffirmative: REFERENCE_ADD_PATTERN.test(text) && !verbNegated("add|insert|append|include|suggest|place|cite|put"),
    fillMissing: FILL_MISSING_PATTERN.test(text),
    fillAll: FILL_ALL_PATTERN.test(text),
    preserveExplicit: PRESERVE_PATTERN.test(text),
    rewriteExplicit: REWRITE_PATTERN.test(text),
    requestedTermWeeks: extractRequestedTermWeeks(text),
  };
}

/**
 * Evidence integrity check, first-class in either direction: it can only
 * *narrow* a claimed whole-document scope back to the request's real targets,
 * so it stays active even when the model classification is trusted. Integrity
 * only: the quoted evidence must be a verbatim substring of the instruction,
 * so the model cannot invent a reason. Whether that wording amounts to a
 * whole-syllabus request is the classifier's judgement — the lexical pattern
 * no longer vetoes it (it remains only as the regex-fallback signal in
 * `interpretRequestSemantics`).
 */
function hasWholeDocumentEvidence(instruction, evidence) {
  const quote = String(evidence ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!quote) return false;
  const text = String(instruction ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  return text.includes(quote);
}

/**
 * Merge the model's typed facets with the regex interpretation.
 *
 * mode "model"     — confident classification: the model decides the semantics.
 * mode "supplement"— weak classification: the model keeps any facet it actually
 *                    reported; the regexes only fill the ones left at default.
 * mode "regex"     — no usable model output: the regexes interpret alone.
 */
function resolveInterpretation({ raw, instruction, interpretationMode }) {
  const semantics = interpretRequestSemantics(instruction);
  const confidence = raw?.confidence ?? 0.5;
  const mode = interpretationMode ?? (raw == null
    ? "regex"
    : confidence >= CONFIDENT_MODEL_THRESHOLD ? "model" : "supplement");

  const facet = (modelValue, regexValue, defaultValue) => {
    if (mode === "regex") return regexValue;
    if (mode === "model") return modelValue ?? defaultValue;
    return modelValue && modelValue !== defaultValue ? modelValue : regexValue;
  };

  // Reference work is a set: "restyle the list to IEEE and add two more sources"
  // asks for both, and picking one verb would silently drop the other. The single
  // action consumers keep using is the set's primary — the collection-level
  // rewrite wins over an append, because the rewrite is what decides the engine.
  const modelActions = Array.isArray(raw?.referenceActions) ? raw.referenceActions : [];
  // Scope can only narrow: with a model present (even an unsure one) the rules
  // never add a verb it did not return. They act alone only when there is no
  // classification at all. One exception, anchored in the payload rather than
  // prose: "add the selected book(s) …" is this feature's own phrasing, and
  // the live P4r run classified it as no reference action at all. When the
  // classifier returns no reference verb but names the selection, the add
  // intent is real; with nothing selected the run degrades to an ordinary
  // catalog add, reported honestly by the selection diagnostics.
  const referenceActions = mode === "regex"
    ? semantics.referenceActions
    : modelActions.length
      ? modelActions
      : SELECTED_SOURCE_PATTERN.test(instruction) && semantics.addVerbAffirmative ? ["add"] : [];
  const referenceAction = REFERENCE_ACTION_PRIORITY.find(action => referenceActions.includes(action)) ?? "none";
  const fillMissingRequested = facet(raw?.fillMissingRequested, semantics.fillMissing, false);
  const preserveExplicit = facet(raw?.preserveExplicit, semantics.preserveExplicit, false);
  // Widening the work is decided by the classifier's typed facet, never by the
  // rule tables reading a word like "other" and outvoting a `targets` answer —
  // that is how "fill only the assessment cells" ended up filling the document.
  // The tables keep their original role: the interpreter of last resort when no
  // usable model output exists, and a source of restrictions, which can only
  // shrink scope.
  const fillAll = mode === "regex"
    ? semantics.fillAll || raw?.fillMissingScope === "document"
    : raw?.fillMissingScope === "document";

  // An explicit "do not change" directive outranks the model's own content
  // policy: it is a restriction, so honoring it can never over-apply work.
  const modelPolicy = raw?.existingContentPolicy ?? "preserve_existing";
  const existingContentPolicy = preserveExplicit
    ? "preserve_existing"
    : mode !== "model" && (semantics.preserveExplicit || (fillMissingRequested && !semantics.rewriteExplicit))
      ? "preserve_existing"
      : modelPolicy;

  // The classifier owns meaning. When it is confident, its reading stands even
  // when that reading is "no term change" (null); the rules may only supply a
  // value the model did not answer, and never become authoritative on their own.
  const modelTermWeeks = Number.isInteger(raw?.requestedTermWeeks) ? raw.requestedTermWeeks : null;
  const requestedTermWeeks = mode === "model" ? modelTermWeeks : (modelTermWeeks ?? semantics.requestedTermWeeks);
  const requestedTermWeeksAuthoritative = mode === "model";

  return {
    mode,
    confidence,
    referenceAction,
    referenceActions,
    // An explicit ban on online sources is enforced regardless of the model.
    referenceSourcePolicy: semantics.noOnline
      ? "catalog_only"
      : raw?.referenceSourcePolicy ?? "catalog_verified",
    existingContentPolicy,
    fillMissingRequested,
    fillAll,
    preserveExplicit,
    forceWholeCoverage: mode !== "model" && semantics.wholeDocument,
    requestedTermWeeks,
    requestedTermWeeksAuthoritative,
    wholeDocumentEvidence: raw?.wholeDocumentEvidence ?? semantics.wholeDocumentEvidence,
  };
}

module.exports = {
  extractRequestedTermWeeks,
  extractWeekReferences,
  outOfTermWeekReference,
  referenceYearWindow,
  hasWholeDocumentEvidence,
  interpretRequestSemantics,
  resolveInterpretation,
};
