"use strict";

// §115 — TEMPORARY, env-gated "assume context" term-claim path.
//
// The evidence floor stays exactly where §112 put it. This module is only
// reachable when CITATION_ASSUME_CONTEXT=true and only AFTER every normal
// evidence round has had its say. It accepts a book for a still-empty week on
// the narrow claim that a DISTINCTIVE tech term from that week's own topic text
// literally appears in the book's title, description or a retained record chunk.
// No judge criterion, gate string, prompt, retrieval score or cap is edited.
// Every acceptance is marked and emitted as an events-panel transparency event.

const { fingerprint } = require("./topic-citation-bindings");

const ASSUMED_REASON = "context_assume_term_match";
const MAX_DISTINCTIVE_TERMS = 24;
const MAX_ASSUMED_PER_WEEK = 3; // mirrors MAX_SOURCES_PER_WEEK; planner re-checks its own cap

// Generic scaffolding from the design plus the ordinary lesson/assessment
// vocabulary. These tokens must NEVER be enough to qualify a record: "pages",
// "views", "design", "basics" and friends describe the shape of a lesson, not
// its instructional technology.
const STOPWORDS = new Set([
  "views", "view", "pages", "page", "forms", "form", "design", "basics", "basic", "overview", "creating", "create",
  "using", "used", "first", "fundamentals", "introduction", "intro", "concepts", "concept", "handling", "data",
  "application", "applications", "project", "projects", "structure", "testing", "deployment",
  // lesson/bookkeeping scaffolding
  "week", "weeks", "topic", "topics", "unit", "units", "module", "modules", "chapter", "chapters", "lesson",
  "lessons", "lecture", "lectures", "lab", "labs", "activity", "activities", "assignment", "assignments",
  "exercise", "exercises", "course", "outcome", "outcomes", "objective", "objectives", "learning", "instruction",
  "instructional", "assessment", "review", "exam", "exams", "quiz", "quizzes", "orientation", "examples",
  "example", "development", "developing", "building", "build", "making", "make", "start", "starting",
  "understanding", "working", "through", "part", "parts", "section", "sections", "summary", "session",
  "sessions", "term", "terms", "research", "study", "studies", "material", "materials", "guide", "guides",
  // generic web/programming scaffolding that would otherwise match almost any IT book
  "web", "website", "websites", "webpage", "internet", "server", "servers", "request", "requests",
  "response", "responses", "event", "events", "loop", "loops", "coding", "program", "programs",
  "software", "system", "systems", "technology", "technologies", "computer", "computers", "general",
  "advanced", "level", "levels", "skills", "practice", "practices", "principles", "methods", "method",
  // question/filler words taught by authored lesson prose ("What is EJS?")
  "what", "why", "how", "when", "where", "which", "who", "whom", "whose", "whether",
  "that", "this", "these", "those", "them", "they", "their", "there", "here", "such",
  "with", "without", "within", "from", "into", "onto", "about", "than", "then", "also",
  "only", "just", "very", "more", "most", "less", "least", "other", "another", "same",
  "both", "each", "every", "either", "neither", "many", "much", "several", "some", "any", "all",
  "installing", "install", "passing", "creating", "defining", "listing", "named", "names",
  // generic code/lesson vocabulary that is not a technology claim on its own
  "syntax", "syntaxes", "layout", "layouts", "partial", "partials", "render", "rendering",
  "loops", "iteration", "variable", "variables", "conditional", "conditionals", "statement",
  "statements", "parameter", "parameters", "query", "queries", "string", "strings", "folder",
  "folders", "file", "files", "image", "images", "schema", "feature", "features", "planning",
]);

// Short tokens that are genuinely technical (the ≥4-char rule alone would drop
// them). Acronyms such as EJS/MVC/SQL are admitted by the all-caps rule below.
// Deliberately excludes "js"/"ui"/"ux"/"db": dotted names (Node.js, Express.js)
// and the full words (JavaScript) already cover those without the noise.
const SHORT_TECH = new Set(["npm", "ejs", "mvc", "sql", "api", "css", "html", "xml", "json", "oop", "crud"]);

function collapseSpaces(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Distinctive term list for one week scope. Dotted technology names (Node.js,
 * Express.js, ASP.NET) are kept whole before the plain token split; ordinary
 * words survive only when they are ≥4 chars, contain a digit, are camelCase or
 * an acronym, or are in SHORT_TECH. STOPWORDS wins over every other rule.
 * @param {string} text - the week's component/topic text
 * @returns {string[]} lower-cased, deduped, bounded
 */
function distinctiveTerms(text) {
  const raw = String(text ?? "").replace(/<[^>]*>/g, " ");
  const terms = [];
  const seen = new Set();
  const add = value => {
    const term = String(value ?? "").toLowerCase();
    if (!term || STOPWORDS.has(term) || seen.has(term)) return;
    seen.add(term);
    terms.push(term);
  };
  // Dotted tech names first so "Node.js" is not reduced to "node" + "js".
  for (const match of raw.matchAll(/\b[A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z][A-Za-z0-9]*)+\b/g)) add(match[0]);
  for (const word of raw.split(/[^\p{L}\p{N}]+/u)) {
    if (!word) continue;
    const lower = word.toLowerCase();
    if (STOPWORDS.has(lower) || seen.has(lower)) continue;
    const hasDigit = /\d/.test(word);
    const camelCase = /[a-z][A-Z]/.test(word) || /[A-Z]{2}[a-z]/.test(word);
    const acronym = word.length >= 2 && word === word.toUpperCase() && /[A-Z]/.test(word);
    if (lower.length >= 4 || hasDigit || camelCase || acronym || SHORT_TECH.has(lower)) add(word);
  }
  return terms.slice(0, MAX_DISTINCTIVE_TERMS);
}

function assumedReason(term) {
  return `assumed_context: matched "${term}" in record; not evidence-verified`;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Whole-token (case-insensitive) literal match: "js" must not match inside
// "json", and "express" must not match inside "expression".
function termPattern(term) {
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(term)}(?=$|[^\\p{L}\\p{N}])`, "iu");
}

/**
 * Verify a term against one record field and return the exact matched span.
 */
function matchTermInText(term, text) {
  const normalized = collapseSpaces(text);
  if (!normalized) return null;
  const match = termPattern(term).exec(normalized);
  if (!match) return null;
  const start = match.index + match[1].length;
  const quote = normalized.slice(start, start + term.length);
  return quote && normalized.includes(quote) ? { quote, text: normalized } : null;
}

function recordFields(book, chunks = []) {
  const fields = [];
  const title = collapseSpaces([book?.title, book?.subtitle].filter(Boolean).join(" "));
  if (title) fields.push({ field: "title", text: title, basis: "catalog_title", locator: "title" });
  const description = collapseSpaces(book?.description);
  if (description) fields.push({ field: "description", text: description, basis: "catalog_description", locator: "description" });
  for (const chunk of chunks ?? []) {
    const content = collapseSpaces(chunk?.content);
    if (!content) continue;
    fields.push({ field: "chunk", text: content, basis: "catalog_contents", locator: `chunk:${chunk.id ?? "unknown"}` });
  }
  return fields;
}

/**
 * Build an audit-marked support entry for one qualifying candidate. The
 * evidence anchor is the literal matched span itself — no quote is invented,
 * and the row mapping stays schema-valid (shared/ is untouched).
 */
function assumedSupport(book, term, field, quote, index) {
  const evidenceRecord = {
    evidenceId: `a_${book.id}_${index}`,
    sourceId: book.id,
    basis: field.basis,
    contentHash: fingerprint(["assume_context", book.id, term, field.locator, quote]),
    text: field.text,
    locator: field.locator,
  };
  const decision = {
    verdict: "supported",
    method: "direct_phrase",
    quote,
    assumed: true,
    assumedReason: ASSUMED_REASON,
    reason: assumedReason(term),
  };
  return {
    book,
    evidenceRecord,
    decision,
    assumed: true,
    assumedReason: ASSUMED_REASON,
    reason: assumedReason(term),
    matchedTerm: term,
    matchedField: field.field,
  };
}

/**
 * Term-claim candidates for one still-uncovered week.
 *
 * A candidate qualifies when ANY distinctive week term literally appears in its
 * title, description or retained chunk text. Qualifiers are ranked by the
 * existing vector similarity (the discovery snapshot's `similarity`) and
 * truncated at the caller's remaining per-week cap. Weeks with no distinctive
 * terms, and records that only contain generic scaffolding, stay empty.
 *
 * @param {{weekText: string, pool: object[], chunksByBookId?: Map, cap?: number}} args
 * @returns {object[]} audit-marked support entries, ready for item.supported
 */
function qualifyAssumeCandidates({ weekText = "", pool = [], chunksByBookId = new Map(), cap = MAX_ASSUMED_PER_WEEK } = {}) {
  const limit = Math.max(0, Math.min(MAX_ASSUMED_PER_WEEK, Number(cap) || 0));
  if (!limit) return [];
  const terms = distinctiveTerms(weekText);
  if (!terms.length) return [];
  const seenBooks = new Set();
  const qualified = [];
  for (const candidate of pool ?? []) {
    if (!candidate?.id || seenBooks.has(candidate.id)) continue;
    seenBooks.add(candidate.id);
    const fields = recordFields(candidate, chunksByBookId.get(candidate.id) ?? []);
    let match = null;
    for (const term of terms) {
      for (const field of fields) {
        const hit = matchTermInText(term, field.text);
        if (hit) { match = { term, field, quote: hit.quote }; break; }
      }
      if (match) break;
    }
    if (!match) continue;
    qualified.push({ candidate, match,
      similarity: Number.isFinite(Number(candidate.similarity)) ? Number(candidate.similarity) : 0 });
  }
  qualified.sort((left, right) => right.similarity - left.similarity ||
    String(left.candidate.id).localeCompare(String(right.candidate.id)));
  return qualified.slice(0, limit).map((entry, index) =>
    assumedSupport(entry.candidate, entry.match.term, entry.match.field, entry.match.quote, index));
}

module.exports = {
  ASSUMED_REASON,
  MAX_ASSUMED_PER_WEEK,
  STOPWORDS,
  distinctiveTerms,
  assumedReason,
  matchTermInText,
  qualifyAssumeCandidates,
};
