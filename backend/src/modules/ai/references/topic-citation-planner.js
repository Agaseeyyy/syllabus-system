"use strict";

// The one component-level citation planner (plan §E–F): structured topic
// requirements -> campus-first candidate discovery -> typed evidence ->
// per-component support decisions -> joint coverage -> constrained source
// selection -> weekly citation cells + bibliography membership, all recorded
// in one validated binding per row.
//
// Replaces the whole-topic yes/no authorization and the repair/rejudge/
// rollback cycle: bibliography membership and weekly citations derive from
// the same supported assignments, decisions are frozen per (component,
// evidence, policy) within the request, and every uncovered component is
// reported as an explicit gap instead of being hidden behind a row anchor.

const { TOPIC_SEARCH_CONCURRENCY, KOHA_TAG, CATALOG_SOURCE_TAGS, REFERENCE_TOTAL_ENTRIES, KOHA_MIN_CITES, REF_MIN_RECENT_ENTRIES, REF_RECENCY_WINDOW_YEARS, MAX_SOURCES_PER_WEEK, ORACLE_BASIS } = require("./constants");
const { discoverCandidates, classifyProvenance, findBooksByVectorSimilarity } = require("../../book-lookup");
const { buildTopicRequirements, assertTopicRequirementsCurrent, resolveAmbiguousTopics } = require("./plan-topics");
const { createCitationAssessmentRun, judgeConcurrency } = require("./citation-assessment-run");
const { rescuePolicy, createRescueBudget, relaxedAllowed, policyMode } = require("./rescue-policy");
const {
  CITATION_MAPPING_VERSION,
  CITATION_POLICY_VERSION,
  fingerprint,
  catalogSourceFingerprint,
  courseContextFingerprint,
  citationCellHash,
  validateRowMapping,
  rowStatusFromCoverage,
} = require("./topic-citation-bindings");
const { composeCatalogCitation } = require("./catalog-format");
const { humanizeReferenceEntries } = require("./reference-humanizer");
const { extractCatalogLinkId, citationLinesFromReferenceText, joinReferenceLines, updateBibliographyText, matchesFormattedCitation } = require("./citation-matching");
const { prisma } = require("../../../shared/lib/db");
const { AppError } = require("../../../shared/utils/AppError");
const { bookMeetsCitationPolicy } = require("./citation-policy");
const { selectCitationSources, effectiveCitationLimit } = require("./citation-selection");
const { catalogCitationId, catalogCitationIds } = require("./citation-registry");
const { assessGeneralReadings } = require("./general-reading-assessment");
const { TOPIC_EVIDENCE_BATCH_SIZE } = require("./evaluate-topic-evidence");
const { buildEvidenceAddendum } = require("./evidence-bundle");
const { isVerifiedWebRecord, webRecordFingerprint, matchesWebCitation } = require("./web-reference-tools");
const { ASSUMED_REASON, assumedReason, qualifyAssumeCandidates } = require("./assume-context-citation");
const { containsAuthorizedConcept } = require("../generation/requested-concepts");

const POLICY_VERSION = CITATION_POLICY_VERSION;
// v6 — a week may carry at most this many instructor-named required units.
// Bounded so per-unit coverage reuses the existing judge allowance rather than
// adding an unbounded second sweep.
const MAX_REQUIRED_UNITS = 8;

// Ordinary discovery assesses one strongest excerpt from at most three books
// per stage. Explicitly selected sources retain their corroboration contract.
// This display/shortlist constant deliberately stays at 3 (truncation flags,
// replacement selection, normal phase limits) — only the empty-week judge pool
// widens below.
const CANDIDATE_SHORTLIST_SIZE = 3;
// §102 (FIX 1) — the judge pool for an empty week widens from 3 to 5. All staged
// week-gap candidates reach the judge in ranked order through the existing
// batched judge path (bounded waves of multiple cases per call), so plausible
// matches ranked 4-5 are no longer never-judged. A single named constant keeps
// this easy to tune or revert; the existing 32-call / 4-minute allowance still
// caps total judge calls per run.
const CANDIDATE_JUDGE_POOL_SIZE = 5;
// §113 — ONE adaptive relaxed second pass for a week that still ends empty.
// Phase-1 probe (test-records/adaptiverank/probe-deep.json, four honest-empty
// weeks of prop_2f89727…) found the embedding floor is NOT the binding gate:
// 15 vector rows already clear 0.25 and saturate the 5-per-pool cap. Lowering
// the floor to 0.18/0.12/0.10 surfaces ZERO extra candidates. The binding gate
// is `limitPerPool: 5`, which hides 14–33 judgeable books per empty week. The
// relaxed pass therefore lowers the EFFECTIVE admission floor by deepening
// retrieval 5 -> 20 and lowering the vector minimum similarity 0.25 -> 0.18
// (a secondary guard for other topics). Both are retrieval-only: the judge,
// its §112 criteria, K=5, the evidence gate and every cap stay identical.
const RELAXED_SECOND_PASS_MIN_SIMILARITY = 0.18;
const RELAXED_SECOND_PASS_POOL_DEPTH = 20;
// §118 — a compound week phrase is ANDed by websearch_to_tsquery, so one
// 70-char index line can never match the whole phrase (contents path = 0 rows)
// and the vector pool can rank a specific book below depth 20. The relaxed
// pass therefore also discovers each authored constituent line, bounded to
// five. Retrieval-only: the judge, its §112 criteria, K, evidence gate and caps
// stay identical. Fan-out runs in parallel inside the SAME per-week timeout.
const RELAXED_COMPOUND_MAX_UNITS = 5;
// Bounded weeks per request (0 disables). One batched judge call per week keeps
// the worst case inside the shared 32-call / 4-minute allowance.
const RELAXED_SECOND_PASS_MAX_WEEKS = 8;
// §114 — unified rescue chain. A fill-missing run can scope every empty week of
// a multi-section request in one job; the §66 default covers only three. Scale
// the WEEK count (not the judge criteria, K or caps) to every in-scope week,
// bound it to a 19-week plan, and scale the discovery wall budget with it. The
// shared 32-call / 4-minute allowance stays the hard cap: the unified route
// batches a week's staged cases into ONE judge call (as §113 already does), so
// worst case is 19 (week-gap) + 8 (relaxed) = 27 <= 32. Kill switch:
// CITATION_UNIFIED_CHAIN=false restores the §66 defaults byte-for-byte.
const UNIFIED_RESCUE_MAX_WEEKS = 19;
const UNIFIED_RESCUE_DISCOVERY_BUDGET_MS = 60000;
// The per-week fan-out constant now lives in ./constants so the selector and
// this planner share one source of truth. Week scope keeps up to three verified
// sources per week; component scope stays one-per-component.
const SELECTED_BOOK_EXCERPT_LIMIT = 2;
// How many instructor-selected catalog books one request may pin as priority
// context. Bounded because every one of them joins the retained pool and the
// draft prompt; the panel's selection surface is what keeps it small.
const MAX_SELECTED_BOOKS = 20;
const DESCRIPTION_WINDOW = 1600;
const MAX_DESCRIPTION_WINDOWS = 2;
// §74 — bounded, deduped gate diagnostics for zero-match/group metadata. They
// describe deterministic refusals; they are never an evidence channel.
const MAX_GATE_DIAGNOSTICS = 24;

const FUNCTION_WORDS = new Set(["a", "an", "the", "and", "or", "of", "in", "on", "for", "to", "as", "at", "by", "with", "from", "into", "per", "via", "its", "their", "using", "use", "based"]);

// Page provenance is distinct from content type; identified pages still need
// a semantic assessment and are never advertised as verified book text.
const BASIS_RANK = { identified_page: 3, catalog_contents: 2, catalog_description: 2, catalog_title: 1 };

// §66 week-gap fallback controls. Read per call (not at module load) so an
// operator can flip the kill switch with an env change + server restart:
//   REFERENCE_WEEK_GAP_DISCOVERY=true (DEFAULT since §70) -> enable the bounded
//   top-K replay. The §70 clean A/B passed the time/cost gate with bounded
//   intra-week parallelism (12s week-gap phase vs 25.7s serial in §69).
//   REFERENCE_WEEK_GAP_DISCOVERY=false -> byte-identical legacy behavior.
//   WEEK_GAP_MAX_WEEKS / WEEK_GAP_TOP_K / WEEK_GAP_TIMEOUT_MS /
//   WEEK_GAP_TOTAL_BUDGET_MS -> hard bounds; 0 disables, like the flag.
function weekGapEnv(name, fallback, { integer = false } = {}) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  if (!integer) return raw;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback;
}

// §68 — instrumentation-only bounds for the per-week staged/judged detail.
// These bound METADATA SIZE only; they never change discovery, assessment, the
// ranking, the K cap, or any prompt. Entries beyond the cap are not staged or
// judged differently — they are simply not described in the diagnostics.
const WEEK_GAP_DIAG_MAX_WEEKS = 3;
const WEEK_GAP_DIAG_MAX_ENTRIES = 5;
// Discovery (not judging) runs at most this many weeks in flight. Judge waves
// keep their own existing AI_JUDGE_CONCURRENCY bound and are untouched.
const WEEK_GAP_DISCOVERY_CONCURRENCY = 4;
// §69 — a staged book is only "not judged" when the SHARED allowance/cap
// actually stopped the replay, never because of the old one-candidate rule.
const WEEK_GAP_NOT_JUDGED_REASON = "assessment_budget_exhausted";
const WEEK_GAP_SOURCE_CAP_REASON = "source_cap_reached";

// Week label and topic excerpt for a diagnostic entry. Both are bounded so a
// long heading or HTML payload cannot blow up proposal/job metadata.
function weekGapWeekRef(requirement) {
  const text = String(requirement?.weekText ?? requirement?.weekRef ?? requirement?.timeFrame ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return text.slice(0, 80) || `row_${Number(requirement?.rowIndex ?? -1) + 1}`;
}
function weekGapTopicSnippet(topic) {
  return String(topic?.text ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
}
// §118 — split a compound week phrase into its authored constituent lines.
// Non-compound weeks return null so their retrieval path stays byte-identical.
function compoundQueryUnits(phrase) {
  const units = String(phrase ?? "").split(";").map(unit => unit.trim())
    .filter(unit => unit.length >= 6 && contentTokens(unit).length >= 2);
  return units.length >= 2 ? units.slice(0, RELAXED_COMPOUND_MAX_UNITS) : null;
}
// §118 — merge the bounded parallel discovery results into one relaxed pool.
// Highest similarity wins for a duplicate id; chunk arrays and path statuses
// are unioned. No judge-visible field is synthesized.
function mergeRelaxedDiscoveries(results = []) {
  const byId = new Map();
  const chunksByBookId = new Map();
  const status = {};
  for (const result of results) {
    for (const candidate of result?.candidates ?? []) {
      if (!candidate?.id) continue;
      const previous = byId.get(candidate.id);
      if (!previous || Number(candidate.similarity) > Number(previous.similarity)) byId.set(candidate.id, candidate);
    }
    for (const [id, chunks] of result?.chunksByBookId ?? []) chunksByBookId.set(id, [...(chunksByBookId.get(id) ?? []), ...chunks]);
    for (const [key, value] of Object.entries(result?.status ?? {})) {
      if (value === "unavailable" || value === "truncated") status[key] = value;
      else status[key] ??= value;
    }
  }
  return { candidates: [...byId.values()], chunksByBookId, status };
}

function normalizeText(value) {
  return String(value ?? "").toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();
}

// Whitespace-only collapse for STORED evidence text: matching helpers still
// normalize case, but a length-preserving store keeps quote offsets 1:1
// between the match index and the recorded span.
function collapseSpaces(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function stem(word) {
  const base = String(word).replace(/'s$/, "");
  const pluralEs = base.match(/(?:s|x|z|ch|sh)es$/);
  const stripped = pluralEs ? base.slice(0, -2) : base.replace(/(?:ing|ed|s)$/, "");
  return stripped.length >= 4 ? stripped : base;
}

function contentTokens(phrase) {
  return [...new Set(normalizeText(phrase).split(/[^\p{L}\p{N}]+/u).filter(token => token.length >= 3 && !FUNCTION_WORDS.has(token)))];
}

function containsPhrase(haystack, phrase) {
  const text = ` ${normalizeText(haystack).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  return text.includes(` ${normalizeText(phrase).replace(/[^\p{L}\p{N}]+/gu, " ")} `);
}

// Deterministic term gate: evidence that misses every content token of the
// component cannot support it. Missing SUBSETS are not refused here — a
// nontrivial equivalence is the model's explicitly recorded judgment (plan
// §E), and the quote-containment check in evaluateTopicEvidence still anchors
// the acceptance.
function mentionsComponent(evidence, phrase) {
  const tokens = new Set(normalizeText(evidence).split(/[^\p{L}\p{N}]+/u).map(stem));
  const needed = contentTokens(phrase);
  return needed.length === 0 || needed.some(token => tokens.has(stem(token)));
}

function isCampusBook(book) {
  return Array.isArray(book?.sourceTags) && book.sourceTags.includes(KOHA_TAG);
}

// §79 — a model-attached citation is a PROPOSAL: it usually carries only an
// identity, a title and a rendered citation line. The judge needs the same
// evidence set as a discovered candidate (title + the best non-title record),
// so resolve the id to the VERIFIED catalog record and merge only fields that
// are actually stored there. Nothing is inferred or fabricated: an absent
// description stays absent, and a field already carried by the request's own
// evidence snapshot wins over the database copy.
function mergeVerifiedCatalogFields(candidate = {}, verified = null) {
  if (!verified) return candidate;
  const merged = { ...candidate };
  const present = value => {
    if (Array.isArray(value)) return value.length > 0;
    if (value && typeof value === "object") return Object.keys(value).length > 0;
    return value !== undefined && value !== null && value !== "";
  };
  for (const key of ["description", "subtitle", "rawData", "publishYear", "publisher", "isbn10", "isbn13", "sourceUrls", "sourceTags", "authors"]) {
    if (present(verified[key]) && !present(merged[key])) merged[key] = verified[key];
  }
  return merged;
}

async function loadCatalogRecordsById(books = [], client = prisma) {
  const ids = [...new Set((books ?? []).map(book => book?.id).filter(Boolean))];
  if (!ids.length) return new Map();
  try {
    const rows = await client.book.findMany({ where: { id: { in: ids } }, include: { authors: true } });
    return new Map(rows.map(row => [row.id, row]));
  } catch {
    // A failed enrichment never fails the surrounding run: the candidate keeps
    // whatever evidence this request already verified through its own paths.
    return new Map();
  }
}

async function loadAuthors(bookIds, client = prisma) {
  if (!bookIds.length) return new Map();
  try {
    const rows = await client.book.findMany({ where: { id: { in: bookIds } }, select: { id: true, authors: true } });
    return new Map(rows.map(row => [row.id, (row.authors ?? []).map(author => typeof author === "string" ? author : author?.name).filter(Boolean)]));
  } catch {
    return new Map();
  }
}

// Build typed evidence records for one candidate book against one component
// query: title, contents entries, description windows, and classified chunk
// passages. Unidentified chunk text is dropped from support (it stays a
// discovery candidate only) and reported through the chunk diagnostic.
function buildEvidenceForBook(book, chunks = [], phrase = "") {
  const sourceId = book.id;
  const evidence = [];
  const diagnostics = [];
  const title = collapseSpaces([book.title, book.subtitle].filter(Boolean).join(": "));
  if (title) {
    evidence.push({
      evidenceId: `t_${sourceId}`,
      sourceId,
      basis: "catalog_title",
      contentHash: fingerprint(["title", title]),
      text: title,
      locator: "title",
    });
  }
  const toc = book.rawData && typeof book.rawData === "object" && Array.isArray(book.rawData.tableOfContents)
    ? book.rawData.tableOfContents : [];
  const contents = toc.map((entry, index) => ({ entry, index })).sort((left, right) =>
    Number(containsPhrase(right.entry, phrase)) - Number(containsPhrase(left.entry, phrase)) ||
    Number(mentionsComponent(right.entry, phrase)) - Number(mentionsComponent(left.entry, phrase)));
  for (const { entry, index } of contents.slice(0, 12)) {
    const text = collapseSpaces(entry);
    if (text.length < 6) continue;
    evidence.push({
      evidenceId: `c_${sourceId}_${index}`,
      sourceId,
      basis: "catalog_contents",
      contentHash: fingerprint(["contents", text]),
      text,
      locator: `tableOfContents[${index}]`,
    });
  }
  const description = String(book.description ?? "").trim();
  if (description) {
    const starts = Array.from({ length: Math.ceil(description.length / DESCRIPTION_WINDOW) }, (_, index) => index * DESCRIPTION_WINDOW);
    starts.sort((left, right) => Number(mentionsComponent(description.slice(right, right + DESCRIPTION_WINDOW), phrase)) - Number(mentionsComponent(description.slice(left, left + DESCRIPTION_WINDOW), phrase)));
    for (const start of starts.slice(0, MAX_DESCRIPTION_WINDOWS)) {
      const text = collapseSpaces(description.slice(start, start + DESCRIPTION_WINDOW));
      evidence.push({
        evidenceId: `d_${sourceId}_${start}`,
        sourceId,
        basis: "catalog_description",
        contentHash: fingerprint(["description", text]),
        text,
        locator: `description:${start}`,
      });
    }
  }
  const bookForProvenance = {
    isbn10: book.isbn10 ?? null,
    isbn13: book.isbn13 ?? null,
    sourceUrls: Array.isArray(book.sourceUrls) ? book.sourceUrls : [],
    description,
  };
  for (const chunk of chunks) {
    const provenance = classifyProvenance(
      { content: chunk.content, sourceUrl: chunk.sourceUrl ?? null, pageIdentity: chunk.pageIdentity ?? null },
      bookForProvenance,
    );
    if (provenance.status === "unidentified" || provenance.status === "identified_page") {
      // ISBN/page provenance does not classify navigation, recommendations or
      // page prose as book content. Metadata remains usable independently.
      diagnostics.push({ chunkId: chunk.id, reason: provenance.status === "identified_page" ? "page_content_type_unverified" : provenance.reason ?? "unidentified_text" });
      continue;
    }
    // Evidence text is stored whitespace-normalized: deterministic quote
    // offsets (decide) and the binding invariant (quote contained in text)
    // both read this exact string.
    evidence.push({
      evidenceId: `p_${chunk.id}`,
      sourceId,
      basis: provenance.status,
      contentHash: provenance.fingerprint,
      text: collapseSpaces(String(chunk.content ?? "").slice(0, 1600)),
      locator: `chunk:${chunk.id}`,
    });
  }
  return { evidence, diagnostics };
}

// Week scope collapses a scheduled block into one assessed unit. The bullets
// still scope the search and the review, but they are not independently
// required citations; the block heading and its searchable lines become one
// required topic. Row identity, topic hash and annotation keys stay server-owned.
// Web-only theme matching. The plural relaxation stays INSIDE this helper —
// the book path never calls it, and the global evidence judge is untouched.
function webThemeInUnit(unit, theme) {
  const normalize = value => String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  const loose = value => value.split(" ").filter(Boolean).map(word =>
    word.endsWith("ies") ? `${word.slice(0, -3)}y` : word.endsWith("s") ? word.slice(0, -1) : word).join(" ");
  const haystack = normalize(unit);
  const needle = normalize(theme);
  return Boolean(needle) && Boolean(haystack) &&
    (haystack.includes(needle) || loose(haystack).includes(loose(needle)));
}

// A verified page can treat a two-word theme across a heading and a later
// paragraph ("Gender and Development" … "policies") while the component judge
// wants one contiguous supporting phrase. This web-only guard accepts a unit
// only when the verified page explicitly contains every significant term; it
// never substitutes a synonym and never runs for a catalog book.
const WEB_UNIT_STOPWORDS = new Set(["a", "an", "the", "and", "or", "of", "in", "on", "for", "to", "as", "at", "by", "is", "are", "be", "with", "from", "based", "latest", "new", "recent", "updated"]);
function webUnitStem(term) {
  if (term.length > 4 && term.endsWith("ies")) return `${term.slice(0, -3)}y`;
  if (term.length > 4 && term.endsWith("es")) return term.slice(0, -2);
  if (term.length > 3 && term.endsWith("s") && !term.endsWith("ss")) return term.slice(0, -1);
  return term;
}
// The mapping schema keeps the three historical method codes. Internal web
// decisions may carry a more specific method (web_theme_presence); persist it
// as the nearest allowed audit code without weakening the decision itself.
const ASSIGNMENT_METHODS = new Set(["direct_phrase", "synonym", "semantic_judgment"]);
function assignmentMethod(value) {
  return ASSIGNMENT_METHODS.has(value) ? value : "semantic_judgment";
}

function webUnitTermsPresent(unit, content) {
  const terms = [...new Set(String(unit ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/)
    .filter(term => term.length >= 2 && !WEB_UNIT_STOPWORDS.has(term)))];
  if (terms.length < 2) return false;
  const tokens = new Set(String(content ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean).map(webUnitStem));
  return terms.every(term => tokens.has(webUnitStem(term)));
}

function weekRequirement(requirement, { requestedConcepts = [], webThemes = [] } = {}) {
  if (!requirement.topics.length) return requirement;
  const lines = [...new Set(requirement.topics.map(topic => topic.text))];
  const authoredUnits = [requirement.headingContext, ...lines].filter(Boolean);
  const scope = authoredUnits.join("; ").trim();
  if (!scope) return requirement;
  // §74 — keep the SAME authored units the compound scope was joined from.
  // They are the week's substantive subtopics and are used ONLY to admit a
  // catalog_title to the judge. A single authored unit is the ordinary
  // one-component week and gets no subtopic admission; the assessed unit stays
  // the compound `scope` either way.
  const subtopicPhrases = authoredUnits.length > 1
    ? [...new Set(authoredUnits)].filter(unit => contentTokens(unit).length >= 2)
    : [];
  // v6 — only units that carry an instructor-named concept are independently
  // required. Exact `containsAuthorizedConcept` normalization (no token
  // overlap), deduped and bounded. With no requested concepts the topic shape
  // stays exactly as v5: no `requiredUnits` key and no extra judge calls.
  // Web-only: derive one unit per instructor-named theme phrase instead of a
  // single whole-line unit. Every other row keeps the exact old shape.
  const requiredUnits = webThemes.length
    ? [...new Set(webThemes)]
      .filter(theme => authoredUnits.some(unit => webThemeInUnit(unit, theme)))
      .slice(0, MAX_REQUIRED_UNITS)
      .map((text, index) => ({ id: `u${index + 1}`, text }))
    : requestedConcepts.length
      ? [...new Set(authoredUnits)]
        .filter(unit => containsAuthorizedConcept(unit, requestedConcepts))
        .slice(0, MAX_REQUIRED_UNITS)
        .map((text, index) => ({ id: `u${index + 1}`, text }))
      : [];
  return {
    ...requirement,
    topics: [{
      id: "t1",
      text: scope,
      hash: requirement.topicHash,
      annotationKey: requirement.topics[0].annotationKey,
      annotationKeys: [...new Set(requirement.topics.map(topic => topic.annotationKey).filter(Boolean))],
      subtopicPhrases,
      ...(requiredUnits.length ? { requiredUnits } : {}),
      components: [{ id: "t1:c1", phrase: scope, inherited: false }],
    }],
  };
}

// §74 — subtopic-aware title admission, week scope ONLY. The whole compound
// `phrase` is still the assessed unit. A title is admitted when it contains the
// full phrase (the old rule) or, for a compound week, explicitly names one
// substantive authored subtopic. Reuses the existing `contentTokens`/`stem`
// helpers; no new topic parser. A single generic token in a title cannot
// establish a multi-word subtopic, so an unrelated/generic title is still
// refused before the judge. `mentionsComponent` and quote anchoring are untouched.
function explicitlyNamesPhrase(record, phrase, subtopicPhrases = []) {
  if (containsPhrase(record.text, phrase)) return true;
  if (record.basis !== "catalog_title" || subtopicPhrases.length === 0) return false;
  // A single shared token is a generic scaffold match ("Introduction to
  // computing" against a week that mentions computing standards), not a title
  // naming a substantive subtopic. Require at least TWO distinct content terms
  // of the authored week scope to be explicitly present in the title. Uses
  // the existing token/stem helpers — no new topic parser.
  const titleTokens = new Set(contentTokens(record.text).map(stem));
  const matched = new Set();
  for (const unit of subtopicPhrases) {
    for (const token of contentTokens(unit)) if (titleTokens.has(stem(token))) matched.add(stem(token));
  }
  return matched.size >= 2;
}

// §74/§75/§76 — judge-basis selection for one selected bundle. Pure and exported
// so both caps can be pinned by unit tests (2 for selected books, 1 for discovery/
// default). `bundle.evidence` order and record identity are never mutated; the
// title's own-span gate lives in decide() and is unchanged.
//
// §76 — the second slot is chosen by a DETERMINISTIC subtopic match, never by
// the record's basis name. A non-title record qualifies when it names an
// authored subtopic: either verbatim (the full authored unit, tier 2) or as a
// verbatim content-token phrase inside narrative prose — a complete sentence,
// not a bare dash-separated table-of-contents listing (tier 1). Both tiers use
// only the existing normalizeText/contentTokens/containsPhrase vocabulary; no
// new topic parser and no model call. When both or neither record qualifies,
// the legacy catalog_contents -> catalog_description preference is preserved,
// with BASIS_RANK as the final deterministic tie-break.
function namesSubtopicTier(record, item) {
  const phrases = item?.topic?.subtopicPhrases ?? [];
  if (!phrases.length) return 0;
  if (phrases.some(phrase => containsPhrase(record.text, phrase))) return 2;
  // Narrative prose is the only place a short verbatim subtopic phrase carries
  // instructional meaning. A MARC 505 chapter list is a dash-separated series
  // of headings, so only the prose BEFORE the first chapter separator is
  // eligible (a catalog description may append its own ToC after the summary).
  const prose = record.text.split(" -- ")[0];
  if (!/[.!?](?:\s|$)/.test(prose)) return 0;
  const words = ` ${normalizeText(prose).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  for (const phrase of phrases) {
    const tokens = contentTokens(phrase);
    for (let index = 0; index + 1 < tokens.length; index++) {
      if (words.includes(` ${tokens[index]} ${tokens[index + 1]} `)) return 1;
    }
  }
  return 0;
}

// §117 — oracle lines are NEW evidence, never re-ranked legacy text. Giving the
// four oracle bases the top deterministic preference only affects records that
// did not exist before this change; catalog_contents/catalog_description keep
// their exact 0/1 ordering, the §76 tier test and the rank tie-break unchanged.
const EXCERPT_BASIS_PREFERENCE = {
  [ORACLE_BASIS.ZENODO_TOC]: -1, [ORACLE_BASIS.OL_SNIPPET]: -1,
  [ORACLE_BASIS.GOOGLE_SNIPPET]: -1, [ORACLE_BASIS.PUBLISHER_TOC]: -1,
  catalog_contents: 0, catalog_description: 1,
};
const basisRank = basis => (String(basis ?? "").startsWith("oracle_") ? 4 : (BASIS_RANK[basis] ?? 0));
// §117 — the persisted mapping contract (shared/zod, strict) enumerates only
// the legacy bases and has no provenance key. External ToC/index/OCR text is
// CONTENTS of the cited book, so it is persisted in that existing vocabulary,
// with its source URL/licence/date written into the evidence text itself.
// Nothing about the judge, the verdict classes or the quote anchor changes.
const persistedBasis = basis => (String(basis ?? "").startsWith("oracle_") ? "catalog_contents" : basis);
function persistedEvidenceRecord(record) {
  if (!record?.provenance) return record;
  const { provenance, ...rest } = record;
  return {
    ...rest,
    basis: persistedBasis(rest.basis),
    text: collapseSpaces(`${rest.text}\nExternal evidence: ${provenance.sourceUrl ?? "unknown"} (${provenance.method ?? "external"}, ${provenance.license ?? "license unknown"}, retrieved ${provenance.retrievedAt ?? "unknown"}, identity ${provenance.matchedIdentity?.via ?? "unknown"}=${provenance.matchedIdentity?.value ?? "unknown"}).`),
    locator: `${rest.locator ?? "external"} @ ${provenance.sourceUrl ?? "unknown"}`,
  };
}

function selectExcerptRecords(bundle, limit, item, weekScope) {
  const records = bundle.evidence.slice(0, limit);
  if (!weekScope || !item?.topic?.subtopicPhrases?.length) return records;
  const title = bundle.evidence.find(record => record.basis === "catalog_title" &&
    explicitlyNamesPhrase(record, item.component.phrase, item.topic.subtopicPhrases));
  if (!title || limit <= 1) return title ? [title] : records;
  const nonTitle = bundle.evidence.filter(record => record !== title);
  if (!nonTitle.length) return [title];
  const ranked = nonTitle.map((record, index) => ({ record, index,
    tier: namesSubtopicTier(record, item), preference: EXCERPT_BASIS_PREFERENCE[record.basis] ?? 2 }));
  const bestTier = Math.max(...ranked.map(entry => entry.tier));
  const finalists = ranked.filter(entry => entry.tier === bestTier);
  // bestTier 0 means neither record qualifies: the legacy basis preference
  // (then BASIS_RANK, then bundle order) decides exactly as before.
  finalists.sort((left, right) => (left.preference - right.preference) ||
    ((BASIS_RANK[right.record.basis] ?? 0) - (BASIS_RANK[left.record.basis] ?? 0)) ||
    (left.index - right.index));
  return [title, finalists[0].record].slice(0, limit);
}

function annotationTopicKeys(topic) {
  return topic?.annotationKeys?.length ? topic.annotationKeys : topic?.annotationKey ? [topic.annotationKey] : [];
}

/**
 * Plan weekly citations for learning-plan rows.
 *
 * @param {Array<object>} planRows - rows mutated in place: `_rowId` assigned,
 *   references cells rewritten to rendered citations (instructional rows only)
 * @param {{topicField: string, careWeekField?: string|null, referencesField: string}} columns
 * @param {object} options
 * @param {string|null} options.referenceText - the verified bibliography
 * @param {object|null} options.courseSubject - {title, code, description}
 * @param {Function|null} options.callModel - generateOnce-style model call
 * @param {string[]} [options.sourceTags] - pools to discover in, campus-first order
 * @param {Map} [options.decisionCache] - request-local frozen decisions
 * @param {Function} [options.onEvent] - (type, message) pipeline events
 * @returns {Promise<{mappings: object[], referenceText: string, summary: object}|null>}
 */
async function planWeeklyCitations(planRows, columns, options = {}) {
  const { topicField, referencesField } = columns ?? {};
  if (!topicField || !referencesField || !Array.isArray(planRows) || planRows.length === 0) return null;
  // Exclusive mode: the instructor asked SAM to cite only the books they
  // selected. Every candidate pool in every round is narrowed to those ids;
  // the strict assessor still decides which of them actually supports a week.
  const priorityBookIds = new Set(Array.isArray(options.priorityBookIds) ? options.priorityBookIds.filter(Boolean) : []);
  const exclusiveBooks = options.exclusiveBooks === true;
  // §150 — the instructor's selected catalog records are passed separately from
  // `options.selectedBooks` (which is the scoped week-add's MODEL proposal pool,
  // a different contract: overloading it would disable priority assessment and
  // catalog-assisted rounds). Both carry the same ids, so the predicate below
  // stays the single exclusivity rule for EVERY candidate pool, including the
  // week-gap and relaxed rescue pools.
  const exclusiveBookIds = new Set([
    ...priorityBookIds,
    ...(Array.isArray(options.exclusiveSelectedBooks) ? options.exclusiveSelectedBooks.map(book => book?.id).filter(Boolean) : []),
  ]);
  const bookAllowedBySelection = book => !exclusiveBooks || exclusiveBookIds.has(book?.id);
  const { unifiedRescue = false, referenceText = "", courseSubject = null, callModel = null, sourceTags = options.citationPolicy?.allowedSourceTags ?? CATALOG_SOURCE_TAGS, onEvent = null, allowBibliographyAdditions = true, yearFloor = options.citationPolicy?.yearFloor ?? null, referenceLimit = options.citationPolicy?.countMode === "replace" ? options.citationPolicy.requestedCount ?? REFERENCE_TOTAL_ENTRIES : REFERENCE_TOTAL_ENTRIES } = options;
  const { signal } = options;
  const weekScope = options.citationScope === "week";
  // v6 — instructor-named concepts are supplied by the caller (derived once
  // from the instruction). Empty/absent keeps the v5 planning shape exactly.
  const requestedConcepts = Array.isArray(options.requestedConcepts) ? options.requestedConcepts : [];
  // §115 — TEMPORARY kill-switch. Default "false" is byte-identical to §114:
  // the term-claim helper is never called, marked or emitted. "true" relaxes
  // ONLY the evidence floor for still-empty LP weeks, after every normal round.
  // Read with the same per-call weekGapEnv pattern; exclusive/selected-book
  // admission stays out of scope even when the flag is on.
  const assumeContextEnabled = weekScope && !exclusiveBooks && priorityBookIds.size === 0 &&
    String(weekGapEnv("CITATION_ASSUME_CONTEXT", "false")).toLowerCase() === "true";
  // Number of week-bearing rows in the TARGET section, not the template's
  // configured termWeeks. Every such row can hold up to MAX_SOURCES_PER_WEEK
  // citations, so the selector's total cap and the total_limit_exceeded guard
  // must scale from this count. Callers that plan a single trial row pass the
  // full section count explicitly; otherwise `planRows` is the whole section,
  // even when writableRowIndices narrows which rows this request may edit
  // (e.g. an add to just weeks 6-7 in a 13-week plan).
  const weekRowCount = options.weekRowCount ?? planRows.length;
  // A week fills when it holds the cap in week scope; every other scope fills
  // at the first verified source.
  const supportCapReached = item => weekScope
    ? item.supported.length >= MAX_SOURCES_PER_WEEK
    : item.supported.length > 0;

  signal?.throwIfAborted();
  const assessmentRun = options.assessmentRun ?? createCitationAssessmentRun({ signal });
  const selectedWebSources = options.selectedWebSources ?? [];
  // Web-only concept units: only when the caller supplied planner themes AND
  // this row actually carries verified web sources. Book-only rows keep the
  // untouched requestedConcepts weekRequirement contract.
  const webThemes = weekScope && options.webConceptUnits === true && selectedWebSources.length > 0 && Array.isArray(options.webThemes)
    ? options.webThemes.map(theme => typeof theme === "string" ? theme : theme?.text)
      .filter(text => typeof text === "string" && text.trim()).slice(0, MAX_REQUIRED_UNITS)
    : [];
  if (selectedWebSources.length && (!Array.isArray(options.selectedBooks) || selectedWebSources.some(source =>
    !isVerifiedWebRecord(source.record) || !matchesWebCitation(source.renderedCitation, source.record)))) {
    throw new AppError("Select verified, readable non-book sources through the authorized reference operation before assessing weekly support.", 422);
  }
  const decisionCache = options.decisionCache ?? assessmentRun.decisionCache;
  const requirements = options.requirements ?? buildTopicRequirements(planRows, columns, { itemClassifications: options.itemClassifications ?? null });
  assertTopicRequirementsCurrent(requirements, planRows, columns);
  const writableRequirements = options.writableRowIndices ? requirements.filter(item => options.writableRowIndices.has(item.rowIndex)) : requirements;
  // Decomposition is a component-scope concern. A week is assessed as written,
  // so the ambiguous-topic model call is skipped entirely.
  if (!weekScope) await resolveAmbiguousTopics(writableRequirements, callModel ? args => assessmentRun.runModel(callModel, args) : null, { signal });
  signal?.throwIfAborted();
  const active = (weekScope ? writableRequirements.map(item => webThemes.length
    ? weekRequirement(item, { webThemes }) : weekRequirement(item, { requestedConcepts })) : writableRequirements)
    .filter(item => ["instructional", "assessment"].includes(item.classification) && item.topics.length > 0);
  for (const requirement of requirements.filter(item => item.classification === "assessment" && !item.assessmentScope)) {
    try { onEvent?.("grounding_gap", `Row ${requirement.rowIndex + 1}: review scope is unknown. Specify earlier weeks before inheriting readings.`); } catch (_) {}
  }
  if (!active.length) return null;
  // Inspect the small saved/selected bibliography directly. A cited record
  // must not disappear merely because it misses a whole-catalog top-N.
  const bibliographyLines = citationLinesFromReferenceText(referenceText).filter(line =>
    !selectedWebSources.some(source => source.renderedCitation === line));
  const sourceMembership = options.sourceMembership ?? "bibliography";
  const independentWeeklySources = sourceMembership === "weekly";
  // The selected weekly registry may contain sources not rendered in an
  // explicitly additional-reference view. Selection still uses the same
  // identity, quota and assessed-edge rules; only the output destination differs.
  const renderedBibliographyLines = citationLinesFromReferenceText(options.renderedReferenceText ?? referenceText);
  const renderedBibliographyIds = new Set(renderedBibliographyLines.map(extractCatalogLinkId).filter(Boolean));
  const bibliographyIds = new Set(bibliographyLines.map(extractCatalogLinkId).filter(Boolean));
  const identities = [...bibliographyIds];
  let bibliographyBooks = [];
  if (Array.isArray(options.bibliographyBooks)) bibliographyBooks = options.bibliographyBooks;
  else if (identities.length) {
    bibliographyBooks = await prisma.book.findMany({ where: { OR: identities.map(id => id.startsWith("b:")
      ? { sourceUrls: { array_contains: [`https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=${id.slice(2)}`] } }
      : { OR: [{ rawData: { path: ["doi"], equals: id.slice(2) } }, { sourceUrls: { array_contains: [`https://doi.org/${id.slice(2)}`] } }] }) }, include: { authors: true } });
    bibliographyBooks = bibliographyBooks.filter(book => book.title && sourceTags.some(tag => book.sourceTags?.includes(tag)));
  }
  bibliographyBooks = bibliographyBooks.filter(book => bookMeetsCitationPolicy(book, options.citationPolicy) && bookAllowedBySelection(book));

  const componentResults = new Map(active.flatMap(requirement => requirement.topics.flatMap(topic => topic.components
    .filter(() => !topic.decompositionPending).map(component => [component, { component, topic, requirement,
      contextQuery: [...new Set([courseSubject?.title, requirement.headingContext, topic.text, component.phrase].filter(Boolean))].join(". "),
      supported: [], sawCandidate: false, sawUnavailable: false, sawInvalidDecision: false, budgetExhausted: false, budgetExhaustionReason: null, policyBlocked: false, shortlistTruncated: false,
      proposalStages: new Set(), proposedUnjudged: false,
      assessedEvidence: new Set(),
      assessedBooksByStage: new Map(),
      retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false } }]))));
  const generalTitles = new Set((options.citationPolicy?.generalReadingTitles ?? []).map(title => title.trim().toLowerCase()));
  const authorsById = await loadAuthors((options.selectedBooks ?? []).map(book => book.id), options.client);
  const generalBooks = (options.selectedBooks ?? []).filter(book => generalTitles.has(book.title.trim().toLowerCase()) && bookMeetsCitationPolicy(book, options.citationPolicy))
    .map(book => ({ ...book, authors: book.authors ?? authorsById.get(book.id) ?? [] }));
  const generalReadings = await assessGeneralReadings(generalBooks, { courseSubject,
    callModel: callModel ? args => assessmentRun.runModel(callModel, args) : null, decisionCache, signal });

  // §74 — deterministic gate reasons survive into zero-match/group metadata so
  // the next failure is auditable without a replay. Bounded and deduped; they
  // describe a refusal, never a new evidence channel.
  const gateDiagnostics = [];
  const recordGateDiagnostic = (book, evidenceRecord, reason) => {
    const bookId = book?.id ?? book?.refId;
    if (!bookId || !reason || gateDiagnostics.length >= MAX_GATE_DIAGNOSTICS) return;
    const entry = { bookId, basis: evidenceRecord?.basis ?? "catalog_title", reason };
    if (!gateDiagnostics.some(item => item.bookId === entry.bookId && item.basis === entry.basis && item.reason === entry.reason)) gateDiagnostics.push(entry);
  };
  // The single admission test shared by every evidence-removal point. Week
  // scope passes the compound phrase plus its authored subtopic units; every
  // other scope passes no units and keeps the verbatim exact-phrase rule.
  const admissibleEvidence = (book, record, item) => {
    if (record.basis === "catalog_title" && !explicitlyNamesPhrase(record, item.component.phrase, item.topic.subtopicPhrases ?? [])) {
      recordGateDiagnostic(book, record, "title_not_explicit");
      return false;
    }
    if (!mentionsComponent(record.text, item.component.phrase)) {
      recordGateDiagnostic(book, record, "topic_term_absent");
      return false;
    }
    return true;
  };
  // §74/§75 — an admitted week title is judged on its OWN verbatim span, but
  // never INSTEAD OF the normal evidence. The pure selector keeps the cap at
  // SELECTED_BOOK_EXCERPT_LIMIT = 2 (no extra model call): title first, then the
  // best admissible non-title record. `bundle.evidence` order and dedup
  // fingerprints are untouched and limit 1 stays title-only.
  const excerptRecords = (bundle, limit, item) => selectExcerptRecords(bundle, limit, item, weekScope);

  // §102 (FIX 2) — append the deterministic, bounded evidence addendum (best
  // topic ToC line + compact description window + citation line) to the record
  // the judge actually reads. Title-first §76 ordering, the record's basis, the
  // dedup fingerprints and the strict criteria are untouched: this is richer
  // evidence, not lower standards. Week scope only, so component-scope judging
  // (full_component contract) stays byte-identical.
  const enrichJudgeRecord = (record, book, item) => {
    if (!record || !weekScope) return record;
    const { lines } = buildEvidenceAddendum(book, item.component.phrase);
    const additions = lines;
    if (!additions.length) return record;
    return {
      ...record,
      contentHash: fingerprint(["enriched", record.contentHash, ...additions]),
      text: collapseSpaces(`${record.text}\n${additions.join("\n")}`),
    };
  };

  // One case shape shared by the week verdict and the v6 per-unit coverage
  // check. The judge criteria, scope option and quote guard stay untouched.
  const judgeCase = (phrase, evidenceRecord, book, requirement, topic) => {
    // §117 — data only: where retrieved text came from. This is appended to the
    // reviewer's bookContext, NEVER to the §112 criteria, the verdict schema,
    // the quote guard or the cap. Local chunks have no provenance field, so the
    // ordinary catalog path stays byte-identical.
    const oracleNote = book.kind === "web" || !evidenceRecord.provenance ? "" :
      `\nExternal evidence: ${evidenceRecord.provenance.sourceUrl ?? "unknown"} (${evidenceRecord.provenance.method ?? "external"}, ${evidenceRecord.provenance.license ?? "license unknown"}, retrieved ${evidenceRecord.provenance.retrievedAt ?? "unknown"}, identity ${evidenceRecord.provenance.matchedIdentity?.via ?? "unknown"}=${evidenceRecord.provenance.matchedIdentity?.value ?? "unknown"}).`;
    return {
      topic: phrase,
      parentTopic: topic.text,
      headingContext: requirement.headingContext,
      evidence: evidenceRecord.text,
      rowContext: [requirement.headingContext, requirement.topicText.replace(/<[^>]*>/g, " "), `Parent topic: ${topic.text}`,
        JSON.stringify(requirement.rowContext)].filter(Boolean).join("\n"),
      ...(courseSubject ? { courseContext: [courseSubject.title, courseSubject.code, courseSubject.description].filter(Boolean).join("\n") } : {}),
      bookContext: (book.kind === "web" ? `${book.title}\nVerified non-book page: ${book.url}. Page identity is not evidence of instructional treatment or institutional authority.` :
        [book.title, book.subtitle, book.description].filter(Boolean).join("\n").slice(0, 4000)) + oracleNote,
      evidenceBasis: evidenceRecord.basis,
    };
  };

  // Frozen decision reuse: identical (component, evidence) judged once per
  // request regardless of which row or topic asks (plan §E).
  const decide = async (phrase, evidenceRecord, book, requirement, topic) => {
    signal?.throwIfAborted();
    const key = fingerprint([POLICY_VERSION, courseSubject, requirement.rowContext, requirement.topicHash, requirement.headingContext, topic.text, phrase,
      book.kind === "web" ? webRecordFingerprint(book) : catalogSourceFingerprint(book), evidenceRecord]);
    if (decisionCache.has(key)) return decisionCache.get(key);
    // Evidence text is whitespace-collapsed at build time, so the normalized
    // form differs only by case/quote characters — character offsets in the
    // normalized string map 1:1 onto the stored text.
    const direct = containsPhrase(evidenceRecord.text, phrase);
    // A title can name a component or one substantive subtopic of a compound
    // week, never imply unmentioned chapters. The judge still assesses the
    // unchanged compound phrase and decides partial vs full coverage.
    if (evidenceRecord.basis === "catalog_title" && !direct &&
      !explicitlyNamesPhrase(evidenceRecord, phrase, topic.subtopicPhrases ?? [])) {
      recordGateDiagnostic(book, evidenceRecord, "title_not_explicit");
      return { verdict: "unsupported", reason: "title_not_explicit" };
    }
    // Without contextual ambiguity an exact title remains usable without a
    // model. All contextual matches, including direct words, need a scope
    // decision: "testing" in a diesel-engine title is not software testing.
    if (book.kind !== "web" && !callModel && !courseSubject && normalizeText(topic.text) === normalizeText(phrase) && normalizeText(evidenceRecord.text) === normalizeText(phrase)) {
      const decision = { verdict: "supported", quote: evidenceRecord.text, method: "direct_phrase" };
      decisionCache.set(key, decision);
      return decision;
    }
    // Evidence that names nothing from the component cannot be judged into
    // covering it.
    // Web-only deterministic theme support, one level earlier than the unit
    // fallback: a verified page naming every significant term of a planner
    // theme should not be lost to a component-scope judge refusal. Catalog
    // books keep the strict judge path; the global stem/quote rules are untouched.
    if (book.kind === "web" && Array.isArray(topic.requiredUnits) && topic.requiredUnits.length) {
      const unit = topic.requiredUnits.find(entry => entry?.text && webUnitTermsPresent(entry.text, book.content));
      const sourceText = String(evidenceRecord.text ?? "").trim();
      if (unit && sourceText) {
        const decision = { verdict: "supported", sameInstructionalMeaning: true, substantiveCoverage: true,
          coverageRelation: "partial_component", method: "web_theme_presence",
          reason: `Verified page names the requested theme "${unit.text}".`,
          quote: sourceText.slice(0, 200) };
        decisionCache.set(key, decision);
        return decision;
      }
    }
    if (!mentionsComponent(evidenceRecord.text, phrase)) {
      recordGateDiagnostic(book, evidenceRecord, "topic_term_absent");
      const decision = { verdict: "unsupported", reason: "topic_term_absent" };
      decisionCache.set(key, decision);
      return decision;
    }
    if (!callModel) return { verdict: "unavailable", reason: "model_unavailable" };
    // Cache the pending decision too: concurrent rows cannot rejudge it.
    const pending = assessmentRun.assess(judgeCase(phrase, evidenceRecord, book, requirement, topic),
      callModel, { scope: weekScope ? "week" : "component" })
      .then(result => ({ ...result, method: result.verdict === "supported" ? "semantic_judgment" : undefined }));
    decisionCache.set(key, pending);
    return pending;
  };

  // v6 — required-unit coverage. Each instructor-named authored unit is judged
  // independently against the SAME supported evidence pool, with the existing
  // component-scope judge (`termGate: false` is the assessment run's fixed
  // contract) and the same request-wide allowance/decision cache. No second
  // retrieval sweep, no word-overlap heuristic and no altered judge criteria.
  // Every required unit is re-judged, including a single-unit week whose text
  // equals the component phrase: the week verdict accepts a partial coverage
  // relation, which cannot establish the whole unit under component scope.
  const assessRequiredUnit = async (item, unit) => {
    if (!item.supported.length) return { status: "unsupported", evidenceId: null };
    if (!callModel) return { status: "unavailable", evidenceId: null };
    let sawUnsupported = false;
    let sawUnavailable = false;
    for (const support of item.supported) {
      const evidenceRecord = support.evidenceRecord;
      const book = support.book ?? support.webSource?.record;
      if (!book) { sawUnavailable = true; continue; }
      const key = fingerprint([POLICY_VERSION, courseSubject, item.requirement.rowContext, item.requirement.topicHash,
        item.requirement.headingContext, item.topic.text, unit.text, "required_unit", "component",
        book.kind === "web" ? webRecordFingerprint(book) : catalogSourceFingerprint(book), evidenceRecord]);
      let pending = decisionCache.get(key);
      if (!pending) {
        pending = assessmentRun.assess(judgeCase(unit.text, evidenceRecord, book, item.requirement, item.topic),
          callModel, { scope: "component" });
        decisionCache.set(key, pending);
      }
      const decision = await pending;
      signal?.throwIfAborted();
      if (decision?.verdict === "supported") return { status: "covered", evidenceId: evidenceRecord.evidenceId };
      if (decision?.verdict === "unavailable") sawUnavailable = true;
      else {
        sawUnsupported = true;
        // Web-only false-negative guard. The source is already supported for
        // the component; this only rescues a unit the judge refused despite
        // the verified page naming every significant term. Books never take it.
        if (support.webSource && webUnitTermsPresent(unit.text, support.webSource.record?.content)) {
          return { status: "covered", evidenceId: evidenceRecord.evidenceId };
        }
      }
    }
    return { status: sawUnsupported ? "unsupported" : sawUnavailable ? "unavailable" : "unsupported", evidenceId: null };
  };

  const searchStats = { campusQueries: 0, backupQueries: 0, evidencePairs: 0, retainedCandidates: 0, retainedComponents: 0, blockQueries: 0, sharedCandidates: 0, sharedComponents: 0,
    proposedCandidates: 0, proposedComponents: 0, proposedItems: 0, repairCandidates: 0, repairComponents: 0,
    replacementItems: 0, replacementRecords: 0, namedExcludedNoEvidence: 0, discoveryWallMs: 0,
    pathMetrics: { requests: 0, totalMs: 0, pathMs: {}, chunkOnlyCandidates: 0, chunkOnlyWithChunks: 0, candidates: 0 } };
  // Suitability is a separate claim from coverage: it is recorded here and
  // rendered into review metadata, never into an assignment edge or a gap.
  const suitabilityByRow = new Map();
  // §68 — raw judge outcomes for week-gap rounds, keyed by the isolated stage.
  // Filled inside reviewRetainedRound's existing assessNextRound (no new call),
  // read back after the round to describe which staged book was actually judged.
  const weekGapJudgedByStage = new Map();
  // §114 — a week the shared rescue judge actually assessed. A retrieval-path
  // "truncated" flag must not relabel such a week as unavailable/search_truncated:
  // its own verdict (support or honest refusal) is the auditable outcome.
  const rescueJudgedItems = new Set();
  const repairedRows = new Set();
  const SUITABILITY_RANK = { suitable_reading: 2, not_suitable: 1, unavailable: 0 };
  // The reviewer's own graded relation decides whether a source that failed to
  // establish a component is still worth recommending, was off target, or was
  // never judged at all. A relation code is never sufficient by itself: a
  // partial treatment recommends a source only when the reviewer also reported
  // the same instructional meaning and substantive treatment as true. A
  // refusal, a missing check and an unmade judgment are three different things.
  const suitabilityOfDecision = decision => {
    if (decision.verdict === "unavailable" || decision.reason === "budget_exhausted" || decision.reason === "model_unavailable") {
      return "unavailable";
    }
    if (decision.coverageRelation === undefined && decision.reason === undefined) return null;
    const treated = decision.sameInstructionalMeaning === true && decision.substantiveCoverage === true;
    const relation = decision.coverageRelation ?? decision.reason;
    if (relation === "partial_component") return treated ? "suitable_reading" : "not_suitable";
    if (relation === "none" || relation === "related_only" || relation === "different_instructional_meaning"
      || relation === "incidental_mention") return "not_suitable";
    return null;
  };
  const recordSuitability = (item, support, decision, verdict) => {
    if (!verdict || !support.book.title || item.supported.length) return;
    const key = `${item.requirement.rowId}\u0000${item.component.id}\u0000${support.book.id}`;
    const readings = suitabilityByRow.get(item.requirement.rowId) ?? new Map();
    suitabilityByRow.set(item.requirement.rowId, readings);
    const basis = String(decision.sameInstructionalMeaning === false ? "different_instructional_meaning"
      : decision.substantiveCoverage === false ? "incidental_mention"
      : decision.coverageRelation ?? decision.reason ?? "not assessed").replace(/_/g, " ");
    // The reviewer's own bounded explanation is what makes this actionable; the
    // relation code alone would read as an unexplained refusal.
    const explanation = String(decision.explanation ?? "").slice(0, 300);
    const candidate = verdict === "unavailable"
      ? { sourceId: support.book.id, title: support.book.title, identityFingerprint: catalogSourceFingerprint(support.book),
        componentId: item.component.id, phrase: item.component.phrase, verdict,
        reason: decision.reason === "invalid_decision"
          ? `judge returned a decision outside the schema; only the schema fields were allowed`
          : `review could not be completed (${String(decision.reason ?? "unknown").replace(/_/g, " ")})${explanation ? `: ${explanation}` : ""}`.slice(0, 350) }
      : { sourceId: support.book.id, title: support.book.title, identityFingerprint: catalogSourceFingerprint(support.book),
        componentId: item.component.id, phrase: item.component.phrase, verdict,
        evidence: { basis: persistedBasis(support.evidenceRecord.basis), text: support.evidenceRecord.text.slice(0, 600),
          locator: support.evidenceRecord.locator ?? null, contentHash: support.evidenceRecord.contentHash },
        reason: `reviewed as ${basis}${explanation ? `: ${explanation}` : ""}`.slice(0, 350) };
    const previous = readings.get(key);
    if (!previous || (SUITABILITY_RANK[previous.verdict] ?? -1) < SUITABILITY_RANK[verdict]) readings.set(key, candidate);
  };

  // Catalog-assisted review: the draft already named the records it believes
  // belong to the content it wrote, so this path judges those records instead of
  // searching the whole catalog again per component. Round one reviews the
  // proposals. What is still short then gets ONE replacement record per
  // content item, chosen from what this request already retained and fixed
  // before any replacement is judged: round two reviews exactly that set, once.
  // No second candidate after a failure, no refill, no sweep of the pool, and
  // no new discovery request. The whole pass shares the existing allowance,
  // scheduler, batching and frozen decision cache.
  const stageContexts = new Map();
  const stageContextFor = async stageTags => {
    const stageKey = stageTags.join(",");
    if (stageContexts.has(stageKey)) return stageContexts.get(stageKey);
    const retained = options.catalogEvidence?.read({ courseSubject, citationPolicy: options.citationPolicy, sourceTags: stageTags, yearFloor });
    const pool = (retained?.candidates ?? []).filter(bookAllowedBySelection);
    if (!pool.length) emptyPoolStages.add(stageKey);
    const chunksByBookId = retained?.chunksByBookId ?? new Map();
    // Identity must be the same record the rest of the request fingerprints, so
    // authors come from the database when a retained snapshot predates them.
    const stageAuthors = await loadAuthors([...new Set(pool.map(book => book.id).filter(Boolean))], options.client);
    const assessedForStage = item => item.assessedBooksByStage.get(stageKey) ?? new Set();
    // Eligibility, policy filters and ranking are shared by proposal review,
    // replacement selection and replacement review, so the three cannot drift.
    const bundleFor = (book, item) => {
      if (yearFloor && (!book.publishYear || book.publishYear < yearFloor)) { item.policyBlocked = true; return null; }
      const withAuthors = { ...book, authors: book.authors ?? stageAuthors.get(book.id) ?? [] };
      const evidence = buildEvidenceForBook(withAuthors, chunksByBookId.get(book.id) ?? [], item.component.phrase).evidence
        .filter(record => admissibleEvidence(withAuthors, record, item))
        .sort((left, right) => Number(containsPhrase(right.text, item.component.phrase)) - Number(containsPhrase(left.text, item.component.phrase)) ||
          (BASIS_RANK[right.basis] ?? 0) - (BASIS_RANK[left.basis] ?? 0));
      if (!evidence.length || item.assessedEvidence.has(fingerprint([catalogSourceFingerprint(withAuthors), evidence[0]]))) return null;
      const contextTokens = contentTokens([item.requirement.headingContext, courseSubject?.title].filter(Boolean).join(" "));
      const tokens = new Set(contentTokens([book.title, book.subtitle, book.description, ...evidence.map(record => record.text)].filter(Boolean).join(" ")).map(stem));
      const contextMatches = contextTokens.filter(token => tokens.has(stem(token))).length;
      return { stageKey, book: withAuthors, evidence,
        score: Number(containsPhrase(evidence[0].text, item.component.phrase)) * 2 + contextMatches / Math.max(1, contextTokens.length) };
    };
    const context = { stageKey, stageTags, pool, bundleFor, assessedForStage };
    stageContexts.set(stageKey, context);
    return context;
  };
  const rankBundles = (left, right) => Number(isPriorityBook(right.book)) - Number(isPriorityBook(left.book)) ||
    Number(isCampusBook(right.book)) - Number(isCampusBook(left.book)) || right.score - left.score;
  // The single test both rounds use, so a spent allowance stops replacement
  // SELECTION as well as replacement review - exhaustion never buys extra work.
  const assessmentExhausted = () => Boolean(callModel) && (assessmentRun.stats.exhausted || assessmentRun.stats.calls >= assessmentRun.stats.maxCalls ||
    assessmentRun.stats.calls > 0 && assessmentRun.stats.elapsedMs >= assessmentRun.stats.maxDurationMs);

  // §113 — `batchWave` is used ONLY by the relaxed second pass. It schedules
  // the whole staged K in one wave so the scheduler batches them into a single
  // evaluateTopicEvidence call (≤10 cases). The assessor, verdict classes,
  // evidence anchoring and every gate are unchanged; only call accounting moves.
  const reviewRetainedRound = async ({ stageTags, round, bindings, replacementByItem = null, eligibleExtra = null, batchWave = false }) => {
    const { stageKey, pool, bundleFor, assessedForStage } = await stageContextFor(stageTags);
    // A round names its own counters so "assessed proposal pairs", "assessed
    // replacement pairs" and §66 week-gap pairs stay separate in diagnostics.
    const counter = round === "proposed" ? "proposed" : round === "weekgap" ? "weekGap" : "repair";
    // Only a content item that actually had something proposed is worked on
    // here: a proposal that was judged and refused, one whose evidence was not
    // judgeable, or identifiers that resolved to nothing. An item the draft
    // never proposed, and any item whose failure was the provider or the
    // allowance, stays an honest gap instead of earning assessment work.
    // The week-gap round is the one exception: its eligibility was decided by
    // the bounded fallback itself (no_supported_evidence weeks only).
    const eligibleForRound = item => round === "weekgap"
      ? Boolean(eligibleExtra?.has(item)) && !item.sawUnavailable && !item.budgetExhausted
      : round === "proposed" ||
      ((item.proposalStages.size || annotationTopicKeys(item.topic).some(key => declaredProposalKeys.has(key)) ||
      // A priority-round attempt is not a proposal review: it must not read as
      // "this item was already worked", or an unproposed week loses the single
      // replacement record the fallback exists to give it. Re-offering the
      // refused target is prevented by the already-assessed book filter below.
      (unproposedFallback && round === "replacement")) && !item.sawUnavailable && !item.budgetExhausted);
    const pending = [...componentResults.values()].filter(item => !item.budgetExhausted && !supportCapReached(item) &&
      eligibleForRound(item) && assessedForStage(item).size < Math.max(CANDIDATE_JUDGE_POOL_SIZE, CANDIDATE_SHORTLIST_SIZE) * 2 &&
      (round !== "replacement" || replacementByItem?.has(item.topic.annotationKey)));
    if (!pending.length) return;
    if (assessmentExhausted()) {
      const exhaustionReason = assessmentRun.stats.exhaustionReason ?? (assessmentRun.stats.calls >= assessmentRun.stats.maxCalls ? "call_limit" : "time_limit");
      pending.forEach(item => { item.budgetExhausted = true; item.budgetExhaustionReason = exhaustionReason; item.retrievalStatus.truncated = true; });
      return;
    }
    for (const item of pending) {
      const proposed = round === "proposed" ? [...new Map(annotationTopicKeys(item.topic)
        .flatMap(key => bindings?.get(key) ?? []).map(book => [book.id, book])).values()] : [];
      // Remember that a proposal existed for this stage: it is the difference
      // between "reviewed and refused" and "nothing was ever proposed".
      if (round === "proposed" && proposed.length) item.proposalStages.add(stageKey);
      // A replacement round contributes at most one fixed record here, whatever
      // the stage pool or the scheduler batch looks like. A week-gap round is
      // the deliberate exception: it replays the whole staged top-K through the
      // SAME assessor, in bounded concurrent waves (see assessNextRound, §70).
      const fixed = round === "proposed" ? null : replacementByItem?.get(item.topic.annotationKey) ?? null;
      const candidates = round === "proposed" ? proposed : !fixed || fixed.stageKey !== stageKey ? [] :
        round === "weekgap" ? (fixed.books ?? (fixed.book ? [fixed.book] : [])) : [fixed.book];
      const ranked = candidates
        .filter(book => pool.some(candidate => candidate.id === book.id))
        .map(book => bundleFor(book, item)).filter(Boolean)
        .sort(rankBundles);
      // A proposal wider than the bounded batch is reported as truncated rather
      // than quietly reviewed only in part. A week-gap round stages up to the
      // judge pool K on purpose and judges all of it, so it is never truncated
      // by the display shortlist constant.
      const roundShortlistLimit = round === "weekgap" ? (fixed?.limit ?? CANDIDATE_JUDGE_POOL_SIZE) : CANDIDATE_SHORTLIST_SIZE;
      if (ranked.length > roundShortlistLimit) item.shortlistTruncated = true;
      if (ranked.length) item.sawCandidate = true;
      if (round === "proposed") item.proposedUnjudged = proposed.length > 0 && ranked.length === 0;
      // The replacement round is one judgment per claim, never a shortlist.
      // One judgment per pair — but the judged excerpt is the union of the top
      // two evidence records (prose window + the description window that
      // usually carries the table of contents). A single 1600-character
      // window routinely hides the TOC that names the week's topics, and the
      // acceptance verdicts were being lost to excerpts that could not show
      // the coverage the reviewer had already recognized.
      // A replacement round is one judgment per claim; a week-gap round replays
      // up to K discovered candidates through this same assessor (no new grader).
      const roundLimit = round === "weekgap" ? (fixed?.limit ?? 1) : round === "replacement" ? 1 : CANDIDATE_SHORTLIST_SIZE;
      item.queue = ranked.slice(0, roundLimit)
        .flatMap(bundle => {
          const records = excerptRecords(bundle, 2, item);
          // §102 — enrich ONLY the week-gap replay. The legacy proposed/
          // replacement rounds, the kill-switch path and component scope stay
          // byte-identical (their stored evidence/golden contracts are pinned).
          const withEvidence = evidenceRecord => round === "weekgap" ? enrichJudgeRecord(evidenceRecord, bundle.book, item) : evidenceRecord;
          if (records.length <= 1) return records.map(evidenceRecord => ({ book: bundle.book, evidenceRecord: withEvidence(evidenceRecord) }));
          // §117 — carry the provenance block of an external record through the
          // merge, so the reviewer's bookContext can name its source. Local
          // records have no provenance: their merged shape stays byte-identical.
          const provenanceRecord = records.find(record => record.provenance);
          const merged = {
            evidenceId: `m_${records.map(record => record.evidenceId).join("_")}`,
            sourceId: records[0].sourceId,
            basis: provenanceRecord?.basis ?? records[0].basis,
            contentHash: fingerprint(["merged", ...records.map(record => record.contentHash)]),
            text: records.map(record => record.text).join("\n"),
            locator: records.map(record => record.locator).join("+"),
            ...(provenanceRecord ? { provenance: provenanceRecord.provenance } : {}),
          };
          return [{ book: bundle.book, evidenceRecord: withEvidence(merged) }];
        });
      if (item.queue.length && round === "replacement") repairedRows.add(item.requirement.rowId);
    }
    const assessNextRound = async item => {
      if (item.budgetExhausted || supportCapReached(item)) return;
      // §69 — the top-K replay shares the request's assessment allowance. Stop
      // BEFORE consuming the next staged candidate once it is spent, so the rest
      // stay in the queue and are reported as notJudged. This is gated to the
      // week-gap round; replacement keeps its one-judgment-per-claim contract.
      if (round === "weekgap" && assessmentExhausted()) {
        const reason = assessmentRun.stats.exhaustionReason ?? (assessmentRun.stats.calls >= assessmentRun.stats.maxCalls ? "call_limit" : "time_limit");
        item.budgetExhausted = true;
        item.budgetExhaustionReason = reason;
        item.retrievalStatus.truncated = true;
        return;
      }
      const next = item.queue.shift();
      if (!next) return;
      searchStats.evidencePairs++;
      if (round === "weekgap") searchStats.weekGapCandidates = (searchStats.weekGapCandidates ?? 0) + 1;
      else searchStats[`${counter}Candidates`]++;
      item.assessedEvidence.add(fingerprint([catalogSourceFingerprint(next.book), next.evidenceRecord]));
      if (!item.assessedBooksByStage.has(stageKey)) item.assessedBooksByStage.set(stageKey, new Set());
      item.assessedBooksByStage.get(stageKey).add(next.book.id);
      const decision = await decide(item.component.phrase, next.evidenceRecord, next.book, item.requirement, item.topic);
      signal?.throwIfAborted();
      // §114 — remember that the shared reviewer actually reached this week.
      // Track the component itself: that is the key the mapping loop looks up.
      if (round === "weekgap" && decision && decision.reason !== "budget_exhausted" && decision.verdict !== "unavailable") rescueJudgedItems.add(item.component);
      // §68 instrumentation only: record the verdict/reason the SAME reviewer
      // already returned for a week-gap candidate. No new assessment, and the
      // decision itself is untouched.
      if (round === "weekgap") {
        const judged = weekGapJudgedByStage.get(stageKey) ?? [];
        // Prefer the reviewer's own explanation, then its reason code; a
        // supported verdict has no refusal reason, so name its method instead
        // of mislabelling it "not assessed".
        const reason = decision.explanation ?? decision.reason ??
          (decision.verdict === "supported" ? decision.method ?? "supported" : decision.coverageRelation ?? "not assessed");
        judged.push({ bookId: next.book.id, verdict: decision.verdict ?? "unknown", reason: String(reason).slice(0, 300) });
        weekGapJudgedByStage.set(stageKey, judged);
      }
      if (decision.reason === "budget_exhausted") { item.retrievalStatus.truncated = true; item.budgetExhausted = true; item.budgetExhaustionReason = assessmentRun.stats.exhaustionReason ?? "unknown"; }
      if (decision.verdict === "supported") {
        // §114 — a batched wave can return several verdicts after the cap was
        // already reached (all cases were admitted before any landed). Enforce
        // the SAME per-week cap at the point of acceptance; no new cap, no
        // new verdict class, just the existing one applied to concurrent cases.
        if (!supportCapReached(item)) {
          item.supported.push({ ...next, decision });
          if (round === "weekgap") searchStats.weekGapComponents = (searchStats.weekGapComponents ?? 0) + 1;
          else searchStats[`${counter}Components`]++;
        }
        return;
      }
      if (decision.verdict === "unavailable") { item.retrievalStatus.unavailable = true; item.sawUnavailable = true;
        if (decision.reason === "invalid_decision") item.sawInvalidDecision = true;
        recordSuitability(item, next, decision, "unavailable"); return; }
      recordSuitability(item, next, decision, suitabilityOfDecision(decision));
    };
    let queued = pending.filter(item => item.queue.length);
    while (queued.length) {
      let results;
      if (round === "weekgap") {
        // §70 — bounded intra-week parallelism, week-gap only. The week-gap
        // caller stages ONE item per week (eligibleExtra is a single item), so
        // the generic per-item loop below drained its K-candidate queue strictly
        // serially: one decide() in flight at a time, never exercising the
        // scheduler's 2 slots. Drain the queue in waves of up to
        // MAX_CONCURRENT_CITATION_CALLS concurrent assessNextRound calls, awaiting
        // each wave before the next. The assessor, evidence builder, dedup/cache,
        // policy filters, roundLimit and per-week stage are identical — only the
        // overlap of model time changes. The shared scheduler still enforces the
        // 2-call / 32-call / 4-minute allowance atomically; on exhaustion the rest
        // stay queued and surface as notJudged (no throw). proposed/replacement
        // keep the one-judgment-per-claim path in the branch below, unchanged.
        results = [];
        for (const item of queued) {
          while (item.queue.length && !item.budgetExhausted && !supportCapReached(item)) {
            // Week-gap candidates share the existing batched judge path: two
            // assess() calls per wave land in ONE evaluateTopicEvidence call
            // (multiple cases/call), while the 32-call / 4-minute allowance and
            // per-week isolation stay exactly as before.
            // §113 — the relaxed pass queues every staged case in one wave so
            // the shared scheduler batches them into ONE judge call per week.
            // §66/§70 keep the wave-of-2 overlap contract byte-identical.
            // §138 Phase 1 — the wave follows the configured judge concurrency
            // (AI_JUDGE_CONCURRENCY, 1..4, default 3). The scheduler still owns
            // the atomic 32-call/4-minute allowance and degrades to sequential
            // on 429/timeout, so no week is lost.
            const waveSize = batchWave ? item.queue.length : Math.min(judgeConcurrency(), item.queue.length);
            const wave = Array.from({ length: waveSize }, () => assessNextRound(item));
            results.push(...await Promise.allSettled(wave));
          }
        }
      } else {
        // One candidate per component per round, so a cached fast judgment cannot
        // consume the whole allowance before every other short component is seen.
        results = await Promise.allSettled(queued.map(assessNextRound));
      }
      const failure = results.find(result => result.status === "rejected");
      if (failure) throw failure.reason;
      // A component that became supported or ran out of allowance stops
      // consuming, and any candidate left in its queue is deliberately dropped:
      // keeping it would re-enter a round that can never drain it.
      queued = queued.filter(item => item.queue.length && !item.budgetExhausted && !supportCapReached(item));
    }
  };
  /**
   * Fix the replacement set BEFORE any replacement is judged: one record per
   * eligible content item (its `annotationKey`, which every component of that
   * line shares), chosen from the retained pools by the same eligibility and
   * ranking the review uses. Because the map is keyed by content item for the
   * whole pass, neither an extra source pool, an extra component nor a bigger
   * retained pool can add a second record - and an item nobody proposed, or a
   * failure caused by the provider or the allowance, gets no record at all.
   */
  const selectReplacementSet = async ({ stageTagsList, bindings }) => {
    if (assessmentExhausted()) return;
    const eligibleItems = [...componentResults.values()].filter(item => !item.supported.length && !item.budgetExhausted &&
      !item.sawUnavailable && ((item.proposalStages.size || annotationTopicKeys(item.topic).some(key => declaredProposalKeys.has(key))) ||
      // Same reasoning as eligibleForRound: a refused priority target must not
      // disqualify the item from its one fixed replacement record.
      unproposedFallback));
    const claimsByItem = new Map();
    for (const item of eligibleItems) {
      const key = item.topic.annotationKey;
      if (!key) continue;
      claimsByItem.set(key, [...(claimsByItem.get(key) ?? []), item]);
    }
    for (const [key, claims] of claimsByItem) {
      const proposedIds = new Set(annotationTopicKeys(claims[0].topic)
        .flatMap(itemKey => bindings?.get(itemKey) ?? []).map(book => book.id));
      const totals = new Map();
      for (const stage of await Promise.all(stageTagsList.map(stageContextFor))) {
        // Never reconsider a record this item already failed on, in this or any
        // other pool, and never re-offer the proposal that was just refused.
        const alreadyAssessed = new Set(claims.flatMap(claim => [...(claim.assessedBooksByStage.get(stage.stageKey) ?? [])]));
        for (const claim of claims) {
          const ranked = stage.pool
            .filter(book => !alreadyAssessed.has(book.id) && !proposedIds.has(book.id))
            .map(book => stage.bundleFor(book, claim)).filter(Boolean)
            .sort(rankBundles).slice(0, CANDIDATE_SHORTLIST_SIZE);
          for (const bundle of ranked) {
            const previous = totals.get(bundle.book.id);
            totals.set(bundle.book.id, previous ? { ...previous, score: previous.score + bundle.score } : { ...bundle, score: bundle.score });
          }
        }
      }
      const chosen = [...totals.values()].sort(rankBundles)[0];
      if (!chosen) continue;
      replacementByItem.set(key, chosen);
      searchStats.replacementItems += 1;
      if (!replacementRecordIds.has(chosen.book.id)) { replacementRecordIds.add(chosen.book.id); searchStats.replacementRecords += 1; }
    }
  };
  const stages = options.selectedBooks ? [sourceTags] : [sourceTags.filter(tag => tag === KOHA_TAG), sourceTags.filter(tag => tag !== KOHA_TAG)].filter(tags => tags.length);
  // The draft already carried catalog evidence, so the per-component discovery
  // sweep is replaced outright: proposals first, then the one fixed replacement
  // record per short content item.
  const catalogAssisted = Boolean(options.catalogAssisted) && !options.selectedBooks;
  // Instructor-selected books are ranked ahead of everything else so a week is
  // judged against them first. This is a priority, not an approval: the
  // existing assessment still decides whether any of them supports the week.
  const isPriorityBook = book => Boolean(book?.id) && priorityBookIds.has(book.id);
  // Targets make a silent "no search" draft safe to sweep. When the instructor
  // supplies books, the model may reasonably skip its own searches and return
  // no annotations ("not_solicited"); without this, the replacement sweep stays
  // closed and a second targeted book that would have been accepted is never
  // tried. The sweep still evaluates real evidence, so nothing is approved by
  // this alone.
  const prioritySweep = priorityBookIds.size > 0 && ["ok", "not_solicited"].includes(options.annotationTransport);
  // Zero-proposal fallback: when the draft searched the catalog but proposed
  // nothing (annotation transport "ok" with empty sourceIds), uncovered weeks
  // still earn their one fixed replacement candidate from the retained pool.
  // The model's annotations stay a bonus; a silent [] run can no longer zero
  // out coverage. Refused or provider-failed weeks are never re-swept.
  const unproposedFallback = weekScope && catalogAssisted && (options.annotationTransport === "ok" || prioritySweep);
  const declaredProposalKeys = catalogAssisted ? options.declaredBindings ?? new Set() : new Set();
  const replacementByItem = new Map();
  const replacementRecordIds = new Set();
  const emptyPoolStages = new Set();
  // The annotations ride on the draft's own response. When that payload did not
  // arrive, or arrived unreadable, there is no proposal set to review — and the
  // retained pool says nothing about whether a source exists for a component
  // nobody proposed. Treating it as "everything failed" would re-open the
  // whole-pool sweep under a different name, so both rounds are skipped and the
  // affected components report the transport itself as the unresolved state.
  const annotationTransportMissing = catalogAssisted && ["absent", "malformed"].includes(options.annotationTransport);
  /**
   * Instructor-selected books, evaluated first. For every week that is still
   * uncovered, the priority books that have judgeable evidence for that week
   * are queued and assessed in priority order, so a target book is judged
   * before the model's own proposals get the allowance. A book only becomes a
   * week's citation if the assessor approves it; a refusal is recorded exactly
   * like any other refusal, so the week falls through to the normal rounds.
   */
  const reviewPriorityRound = async () => {
    if (!priorityBookIds.size || !callModel) return;
    const seenByItem = new Map();
    for (const stageTags of stages) {
      const { stageKey, pool, bundleFor } = await stageContextFor(stageTags);
      const priorityPool = pool.filter(book => isPriorityBook(book));
      if (!priorityPool.length) continue;
      const pending = [...componentResults.values()].filter(item => !item.budgetExhausted && !supportCapReached(item) && !item.sawUnavailable);
      if (!pending.length) continue;
      // Rank the priority books once per week against that week's own topics.
      const queues = new Map();
      for (const item of pending) {
        const seen = seenByItem.get(item) ?? new Set();
        seenByItem.set(item, seen);
        const ranked = priorityPool.filter(book => !seen.has(book.id)).map(book => bundleFor(book, item)).filter(Boolean)
          .sort((left, right) => rankBundles(left, right) || String(left.book.id).localeCompare(String(right.book.id)));
        if (ranked.length) queues.set(item, ranked);
      }
      if (!queues.size) continue;
      if (assessmentExhausted()) {
        const exhaustionReason = assessmentRun.stats.exhaustionReason ?? (assessmentRun.stats.calls >= assessmentRun.stats.maxCalls ? "call_limit" : "time_limit");
        for (const item of queues.keys()) { item.budgetExhausted = true; item.budgetExhaustionReason = exhaustionReason; item.retrievalStatus.truncated = true; }
        continue;
      }
      // One candidate per open week in each wave shares the existing batch
      // scheduler fairly before another candidate for the same week is tried.
      while ([...queues.values()].some(ranked => ranked.length)) {
        const wave = [];
        for (const [item, ranked] of queues) {
          if (item.budgetExhausted || item.sawUnavailable || supportCapReached(item)) { ranked.length = 0; continue; }
          const bundle = ranked.shift();
          if (!bundle) continue;
          seenByItem.get(item).add(bundle.book.id);
          const records = excerptRecords(bundle, SELECTED_BOOK_EXCERPT_LIMIT, item);
          const evidenceRecord = records.length <= 1 ? records[0] : {
            evidenceId: `p_${records.map(record => record.evidenceId).join("_")}`,
            sourceId: records[0].sourceId,
            basis: records[0].basis,
            contentHash: fingerprint(["merged", ...records.map(record => record.contentHash)]),
            text: records.map(record => record.text).join("\n"),
            locator: records.map(record => record.locator).join("+"),
          };
          if (!evidenceRecord) continue;
          item.sawCandidate = true;
          searchStats.evidencePairs++;
          searchStats.priorityCandidates = (searchStats.priorityCandidates ?? 0) + 1;
          item.assessedEvidence.add(fingerprint([catalogSourceFingerprint(bundle.book), evidenceRecord]));
          if (!item.assessedBooksByStage.has(stageKey)) item.assessedBooksByStage.set(stageKey, new Set());
          item.assessedBooksByStage.get(stageKey).add(bundle.book.id);
          wave.push({ item, bundle, evidenceRecord });
        }
        if (!wave.length) break;
        if (assessmentExhausted()) {
          const reason = assessmentRun.stats.exhaustionReason ?? (assessmentRun.stats.calls >= assessmentRun.stats.maxCalls ? "call_limit" : "time_limit");
          for (const { item } of wave) { item.budgetExhausted = true; item.budgetExhaustionReason = reason; item.retrievalStatus.truncated = true; }
          break;
        }
        const results = await Promise.allSettled(wave.map(async ({ item, bundle, evidenceRecord }) => {
          const decision = await decide(item.component.phrase, evidenceRecord, bundle.book, item.requirement, item.topic);
          signal?.throwIfAborted();
          assessmentRun.selectionDecisions?.push({ bookId: bundle.book.id, rowId: item.requirement.rowId,
            topic: item.topic.text, verdict: decision.verdict, reason: decision.reason ?? null });
          if (decision.reason === "budget_exhausted") {
            item.retrievalStatus.truncated = true;
            item.budgetExhausted = true;
            item.budgetExhaustionReason = assessmentRun.stats.exhaustionReason ?? "unknown";
            return;
          }
          if (decision.verdict === "supported") {
            item.supported.push({ book: bundle.book, evidenceRecord, decision });
            searchStats.priorityComponents = (searchStats.priorityComponents ?? 0) + 1;
            return;
          }
          if (decision.verdict === "unavailable") { item.retrievalStatus.unavailable = true; item.sawUnavailable = true;
            if (decision.reason === "invalid_decision") item.sawInvalidDecision = true;
            recordSuitability(item, { book: bundle.book, evidenceRecord }, decision, "unavailable"); return; }
          recordSuitability(item, { book: bundle.book, evidenceRecord }, decision, suitabilityOfDecision(decision));
        }));
        const failure = results.find(result => result.status === "rejected");
        if (failure) throw failure.reason;
      }
    }
  };
  // Priority targets are honoured on every path, not only when the draft ran
  // its own catalog searches: a section/segment run given targets must still
  // evaluate them first, and so must a full run whose draft searched but
  // returned no annotation payload. The annotation transport gates only the
  // rounds that read the draft's proposals, not this one — gating it here
  // meant an instructor's chosen book was silently never assessed in exactly
  // the full-draft case the feature exists for.
  if (!options.selectedBooks && priorityBookIds.size) {
    signal?.throwIfAborted();
    await reviewPriorityRound();
    try {
      onEvent?.("citation_selection", `Instructor-selected books were prioritized: ${searchStats.priorityComponents ?? 0} supported candidate(s), ${searchStats.priorityCandidates ?? 0} candidate(s) considered. Some candidates may not have been assessed because evidence, capacity, or the assessment allowance was limited.`);
    } catch (_) {}
  }
  if (catalogAssisted && !annotationTransportMissing) {
    signal?.throwIfAborted();
    for (const stageTags of stages) await reviewRetainedRound({ stageTags, round: "proposed", bindings: options.proposedBindings });
    signal?.throwIfAborted();
    // Named-proposal work is counted by content item, and a proposal that was
    // never judgeable is counted apart from one that was judged and refused.
    const proposedKeys = new Set([...componentResults.values()].filter(item => item.proposalStages.size).map(item => item.topic.annotationKey));
    searchStats.proposedItems = proposedKeys.size;
    searchStats.namedExcludedNoEvidence = new Set([...componentResults.values()].filter(item => item.proposedUnjudged)
      .map(item => item.topic.annotationKey)).size;
    // The set is fixed before any replacement is judged, and it is one record
    // per content item across every pool of this pass.
    await selectReplacementSet({ stageTagsList: stages, bindings: options.proposedBindings });
    for (const stageTags of stages) {
      signal?.throwIfAborted();
      await reviewRetainedRound({ stageTags, round: "replacement", replacementByItem });
    }
  }
  // ---- §66 bounded week-gap targeted discovery -------------------------
  // The catalog-assisted path replaces the per-week sweep (phases === []), so a
  // week whose proposals and one replacement were all refused ends as
  // "no_supported_evidence" even when an on-topic record exists in the catalog.
  // For each still-empty, still-judgeable week we issue ONE week-scoped
  // discovery call, then replay its top-K through the SAME evidence builder,
  // replacement reviewer and assessor above. No prompt, policy, identity,
  // exclusivity or grading rule changes. Hard caps keep it bounded and it never
  // fails the surrounding run.
  //
  // Rollback (either is enough):
  //   1. Set REFERENCE_WEEK_GAP_DISCOVERY=false (or any cap to 0) and restart
  //      the server — the legacy path, including byte-identical output, returns.
  //   2. Revert this feature commit.
  const weekGapDiscovery = { enabled: false, weeksAttempted: 0, candidatesAdded: 0, elapsedMs: 0, timeouts: 0, skippedReason: null, weeks: [], discoveryElapsedMs: 0, discoveryConcurrency: 0 };
  // §115 — candidate pools seen by the normal evidence rounds, kept only when
  // the flag is on. The term-claim pass runs LAST (after the legacy sweep), so a
  // normal verified citation always wins over an assumed one.
  const assumePools = new Map();
  let gapWeeks;
  // §113 — attached only when the relaxed pass actually ran, so the kill-switch
  // and no-gap outputs stay byte-identical to legacy.
  let relaxedSecondPass = null;
  // §70 — enabled by default: bounded intra-week parallelism (waves of up to
  // MAX_CONCURRENT_CITATION_CALLS) brought the clean A/B median delta to -2.5%
  // (gate ≤20% AND ≤15s). Set =false for byte-identical legacy behavior.
  const weekGapFlag = weekGapEnv("REFERENCE_WEEK_GAP_DISCOVERY", "true");
  // §77 B: the no-selection, week-scoped reference add reaches this planner
  // from finalizeScopedCitationGroups with the model's own candidate books in
  // options.selectedBooks. Those are proposals, not an instructor selection:
  // priorityBookIds is empty and exclusiveBooks is false. Allow the SAME bounded
  // replay for that path. The flag is set only by the scoped week-add callers;
  // the intrinsic checks keep exclusive/selected-books semantics intact even if
  // a caller mislabels its path. Everything below (top-K, caps, timeouts, the
  // evidence gate and the §76 selector) is unchanged.
  const noSelectionWeekAdd = options.noSelectionWeekAdd === true && !exclusiveBooks && priorityBookIds.size === 0;
  // §149 ablation: week-gap was the NECESSARY introducer of every non-selected
  // citation in exclusive full/auto runs (S2 was clean; S3 introduced 6-7, S4
  // added more). Exclusivity is an output contract: an empty week is an honest
  // refusal when the selected books have no supporting evidence. Gate the entire
  // rescue chain off for exclusive runs; the pool predicate below is the
  // fail-closed backstop if any other caller re-enables it.
  const weekGapApplicable = !exclusiveBooks && ((catalogAssisted && !options.selectedBooks) || noSelectionWeekAdd);
  // §138 Phase 1 — one route-agnostic decision and ONE wall budget shared by
  // the week-gap and relaxed phases. `legacy` is inert: enabled with an
  // infinite cap, so every Math.min() below reduces to the pre-existing
  // per-phase caps and no new event or output appears. Adaptive skips the
  // chain when there is no LP/references need or no uncovered week.
  const rescueMode = policyMode();
  const inScopeWeekKeys = new Set(writableRequirements.map(item => item.rowIndex));
  const coveredWeekKeys = new Set([...componentResults.values()]
    .filter(item => item.supported.length > 0).map(item => item.requirement.rowIndex));
  const uncoveredRescueWeeks = [...inScopeWeekKeys].filter(key => !coveredWeekKeys.has(key)).length;
  const rescueDecision = rescuePolicy({
    lpInScope: weekScope && weekGapApplicable,
    referencesInScope: Boolean(referencesField),
    scopeWeeks: inScopeWeekKeys.size,
    uncoveredWeeks: uncoveredRescueWeeks,
    mode: rescueMode,
  });
  const rescueBudget = createRescueBudget({ totalMs: rescueDecision.combinedWallCapMs });
  if (rescueDecision.enabled && weekScope && weekGapApplicable && !annotationTransportMissing &&
    String(weekGapFlag).toLowerCase() !== "false" && !assessmentExhausted()) {
    const configuredMaxWeeks = weekGapEnv("WEEK_GAP_MAX_WEEKS", 3, { integer: true });
    // §114 — scale the COVERAGE, never the machinery. A fill-missing job scopes
    // every saved-empty, non-CARE week of the request in one pass; the §66
    // default of three would silently starve the later weeks. Scope comes from
    // the caller's in-scope requirements (the derived empty-row set when it
    // narrowed writes), not from the route's prose or from a section count.
    // 0 remains a hard kill switch.
    const unifiedChainEnabled = unifiedRescue === true &&
      String(weekGapEnv("CITATION_UNIFIED_CHAIN", "true")).toLowerCase() !== "false";
    // writableRequirements is the true in-scope set: it is the writableRowIndices
    // narrowing when the caller derived one, otherwise the whole plan section.
    const scopeWeekCount = writableRequirements.length;
    const maxWeeks = unifiedChainEnabled && configuredMaxWeeks > 0 && scopeWeekCount
      ? Math.min(UNIFIED_RESCUE_MAX_WEEKS, Math.max(configuredMaxWeeks, scopeWeekCount))
      : configuredMaxWeeks;
    // One judge call per staged week on the unified route (the §113 batchWave
    // mechanic). §66/§70 keep their wave-of-2 overlap contract unchanged.
    const batchedWeekGap = unifiedChainEnabled;
    // §102 (FIX 1): default judge pool widened 3 -> 5. Operators can still
    // override with the env var (0 disables, as before).
    const topK = weekGapEnv("WEEK_GAP_TOP_K", CANDIDATE_JUDGE_POOL_SIZE, { integer: true });
    const timeoutMs = weekGapEnv("WEEK_GAP_TIMEOUT_MS", 8000, { integer: true });
    const configuredBudgetMs = weekGapEnv("WEEK_GAP_TOTAL_BUDGET_MS", 20000, { integer: true });
    // Discovery wall time scales linearly with the weeks in scope (from the
    // three-week baseline), bounded so a 19-week plan stays inside the 4-minute
    // request allowance. Judge calls remain bounded by the shared 32-call cap.
    const totalBudgetMs = unifiedChainEnabled && maxWeeks > 3
      ? Math.min(UNIFIED_RESCUE_DISCOVERY_BUDGET_MS, Math.max(configuredBudgetMs, Math.ceil(configuredBudgetMs * maxWeeks / 3)))
      : configuredBudgetMs;
    // A zero cap is the same as the kill switch: no work AND no new output.
    // Diagnostics are attached only on the running path, so the disabled path
    // stays byte-identical to the legacy proposal.
    if (maxWeeks && topK && timeoutMs && totalBudgetMs) {
      weekGapDiscovery.enabled = true;
      // Only weeks whose own state produces the "no_supported_evidence" reason:
      // candidates were seen and judged, none supported, and no provider,
      // budget, quota or policy guard already owns the gap. CARE/orientation and
      // mapping-less rows are not in `active` at all (classification gate) and
      // are excluded again here; a week with no substantive topic is skipped.
      // §77 B: the no-selection add runs this fallback BEFORE the normal phases
      // loop assesses the model's attached proposals, so `sawCandidate` is not
      // set yet. The requested week is empty by definition of the add; keep the
      // provider/budget/quota/policy guards, drop only that ordering-dependent
      // condition for this path.
      gapWeeks = [...componentResults.values()].filter(item =>
        !item.supported.length && (noSelectionWeekAdd || item.sawCandidate) && !item.budgetExhausted && !item.sawUnavailable &&
        !item.retrievalStatus.unavailable && !item.retrievalStatus.truncated && !item.shortlistTruncated && !item.policyBlocked &&
        item.requirement.classification === "instructional" && item.topic.annotationKey &&
        contentTokens(item.topic.text).length >= 2);
      // §118 — the staging-shortfall class (ranked candidates existed but
      // overflowed the 3-per-pool shortlist) is a bounded-but-healthy retrieval
      // gap, not a provider/budget/policy failure. It keeps its own terminal
      // `shortlist_truncated` reason; it merely also reaches the SAME relaxed
      // pass with the SAME transparent event. §66 eligibility is untouched.
      const stagingShortfallWeeks = [...componentResults.values()].filter(item =>
        item.shortlistTruncated && !gapWeeks.includes(item) &&
        !item.supported.length && (noSelectionWeekAdd || item.sawCandidate) && !item.budgetExhausted && !item.sawUnavailable &&
        !item.retrievalStatus.unavailable && !item.retrievalStatus.truncated && !item.policyBlocked &&
        item.requirement.classification === "instructional" && item.topic.annotationKey &&
        contentTokens(item.topic.text).length >= 2);
      if (!gapWeeks.length && !stagingShortfallWeeks.length) {
        weekGapDiscovery.skippedReason = "no_eligible_weeks";
      } else {
        const discoveryStartedAt = Date.now();
        const gapRounds = [];
        const eligible = gapWeeks.slice(0, maxWeeks);
        // One worker owns discovery AND all prep for a single week. Weeks are
        // admitted in bounded waves; the settled results are consumed in INPUT
        // order so counters, diagnostics and replay rounds stay deterministic.
        const discoverWeek = async (item, callBudget) => {
          let timer = null;
          let result = null;
          try {
            result = await Promise.race([
              discoverCandidates(item.component.phrase, {
                contextQuery: item.contextQuery,
                sourceTags,
                excludeBookIds: options.citationPolicy?.excludedBookIds ?? [],
                limitPerPool: Math.max(topK, CANDIDATE_SHORTLIST_SIZE),
                chunkLimit: CANDIDATE_SHORTLIST_SIZE,
                vectorSearch: findBooksByVectorSimilarity,
              }),
              new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("week-gap discovery timeout")), callBudget); }),
            ]);
            signal?.throwIfAborted();
          } catch (error) {
            if (error?.name === "AbortError") throw error;
            if (String(error?.message).includes("timeout")) return { timeout: true };
            // A failed search is not evidence the catalog is empty. Leave the
            // week's existing honest gap untouched and keep the run alive.
            return { failed: true };
          } finally {
            if (timer) clearTimeout(timer);
          }
          // Identical eligibility, evidence and ranking rules as every other
          // round — a discovered record earns no exemption and no shortcut.
          const pool = (result?.candidates ?? []).filter(candidate => candidate?.id &&
            bookAllowedBySelection(candidate) &&
            sourceTags.some(tag => candidate.sourceTags?.includes(tag)) &&
            bookMeetsCitationPolicy(candidate, options.citationPolicy) &&
            (!options.allowedCitationIds || options.allowedCitationIds.includes(catalogCitationId(candidate))) &&
            ![...(options.bibliographyByLine?.values() ?? [])].some(resolved => resolved.id !== candidate.id &&
              catalogCitationIds(resolved).some(id => catalogCitationIds(candidate).includes(id))) &&
            !(options.selectedBooks && generalTitles.has(candidate.title.trim().toLowerCase())));
          if (!pool.length) return {};
          // §79 — the replay must judge the SAME full evidence set as the
          // selected phase. Discovery snapshots are sometimes citation-shaped
          // (no description/TOC); merge the verified catalog record by id
          // before the shared §76 excerpt selector runs on this bundle.
          const gapCatalogById = await loadCatalogRecordsById(pool, options.client);
          const fullPool = pool.map(candidate => mergeVerifiedCatalogFields(candidate, gapCatalogById.get(candidate.id)));
          const chunksByBookId = new Map(fullPool.map(candidate => [candidate.id, result?.chunksByBookId?.get(candidate.id) ?? []]));
          if (assumeContextEnabled) {
            const snapshot = assumePools.get(item) ?? { pool: [], chunksByBookId: new Map() };
            for (const candidate of fullPool) if (!snapshot.pool.some(book => book.id === candidate.id)) snapshot.pool.push(candidate);
            for (const [id, chunks] of chunksByBookId) snapshot.chunksByBookId.set(id, [...(snapshot.chunksByBookId.get(id) ?? []), ...chunks]);
            assumePools.set(item, snapshot);
          }
          const gapAuthors = await loadAuthors(fullPool.map(candidate => candidate.id), options.client);
          // One isolated stage per week: a candidate discovered for one week is
          // never eligible for another, so a multi-week plan cannot cross-fill.
          const stageKey = `week_gap_discovery_${item.requirement.rowIndex}`;
          const bundleFor = (book, targetItem) => {
            if (yearFloor && (!book.publishYear || book.publishYear < yearFloor)) { targetItem.policyBlocked = true; return null; }
            const withAuthors = { ...mergeVerifiedCatalogFields(book, gapCatalogById.get(book.id)),
              authors: book.authors?.length ? book.authors : gapAuthors.get(book.id) ?? [] };
            const evidence = buildEvidenceForBook(withAuthors, chunksByBookId.get(book.id) ?? [], targetItem.component.phrase).evidence
              .filter(record => admissibleEvidence(withAuthors, record, targetItem))
              .sort((left, right) => Number(containsPhrase(right.text, targetItem.component.phrase)) - Number(containsPhrase(left.text, targetItem.component.phrase)) ||
                (BASIS_RANK[right.basis] ?? 0) - (BASIS_RANK[left.basis] ?? 0));
            if (!evidence.length || targetItem.assessedEvidence.has(fingerprint([catalogSourceFingerprint(withAuthors), evidence[0]]))) return null;
            const contextTokens = contentTokens([targetItem.requirement.headingContext, courseSubject?.title].filter(Boolean).join(" "));
            const tokens = new Set(contentTokens([withAuthors.title, withAuthors.subtitle, withAuthors.description, ...evidence.map(record => record.text)].filter(Boolean).join(" ")).map(stem));
            const contextMatches = contextTokens.filter(token => tokens.has(stem(token))).length;
            return { stageKey, book: withAuthors, evidence,
              score: Number(containsPhrase(evidence[0].text, targetItem.component.phrase)) * 2 + contextMatches / Math.max(1, contextTokens.length) };
          };
          stageContexts.set(stageKey, { stageKey, stageTags: [stageKey], pool, bundleFor,
            assessedForStage: targetItem => targetItem.assessedBooksByStage.get(stageKey) ?? new Set() });
          const ranked = pool.map(candidate => bundleFor(candidate, item)).filter(Boolean).sort(rankBundles).slice(0, topK);
          if (!ranked.length) return {};
          // §68/§69 — describe the staged set here, but fill judged/notJudged
          // only AFTER the replay: a staged book is "not judged" solely when the
          // shared allowance/cap actually skipped it. Nothing here is fed back
          // into ranking, eligibility, or the assessor.
          const staged = ranked.slice(0, WEEK_GAP_DIAG_MAX_ENTRIES).map(bundle => ({
            bookId: bundle.book.id,
            title: bundle.book.title,
            year: bundle.book.publishYear ?? null,
            source: bundle.book.sourceTags?.[0] ?? null,
            ...(bundle.book.similarity != null ? { similarity: bundle.book.similarity } : {}),
          }));
          const weekEntry = {
            weekRef: weekGapWeekRef(item.requirement),
            topicSnippet: weekGapTopicSnippet(item.topic),
            query: item.component.phrase,
            staged,
            judged: [],
            notJudged: [],
          };
          return {
            candidatesAdded: ranked.length,
            weekEntry,
            round: { item, stageKey, books: ranked.map(bundle => bundle.book), limit: ranked.length, weekEntry: null },
          };
        };

        for (let offset = 0; offset < eligible.length;) {
          signal?.throwIfAborted();
          // §138 — clamp to the remaining COMBINED rescue allowance as well as
          // the phase cap. Legacy's budget is infinite, so this is identical to
          // the original `totalBudgetMs - elapsed` there.
          const remaining = Math.min(totalBudgetMs - (Date.now() - discoveryStartedAt), rescueBudget.remainingMs);
          if (remaining <= 0) { weekGapDiscovery.skippedReason = "total_budget_exhausted"; break; }
          // A wave never starts more calls than the wall allowance can pay for
          // at one full per-call timeout. Below one timeout it degrades to a
          // single call rather than launching work that is certain to abort.
          const affordable = Math.max(1, Math.floor(remaining / timeoutMs));
          const waveSize = Math.min(WEEK_GAP_DISCOVERY_CONCURRENCY, affordable, eligible.length - offset);
          const callBudget = Math.min(timeoutMs, remaining);
          const wave = eligible.slice(offset, offset + waveSize);
          weekGapDiscovery.weeksAttempted += wave.length;
          const settled = await Promise.allSettled(wave.map(item => discoverWeek(item, callBudget)));
          for (const settledResult of settled) {
            if (settledResult.status === "rejected") throw settledResult.reason;
            const work = settledResult.value;
            if (work.timeout) {
              weekGapDiscovery.timeouts++;
              weekGapDiscovery.skippedReason = "per_call_timeout";
            }
            if (!work.round) continue;
            const keepWeek = weekGapDiscovery.weeks.length < WEEK_GAP_DIAG_MAX_WEEKS;
            weekGapDiscovery.candidatesAdded += work.candidatesAdded;
            if (keepWeek) weekGapDiscovery.weeks.push(work.weekEntry);
            gapRounds.push({ ...work.round, weekEntry: keepWeek ? work.weekEntry : null });
          }
          offset += wave.length;
        }
        weekGapDiscovery.discoveryElapsedMs = Date.now() - discoveryStartedAt;
        weekGapDiscovery.discoveryConcurrency = WEEK_GAP_DISCOVERY_CONCURRENCY;
        // §143 — bounded WEEK-level judge batches. The old loop awaited one
        // staged week at a time, so the assessor's 3-slot scheduler saw only one
        // case per week and stayed at peak 1. Weeks are now admitted in waves
        // of up to AI_JUDGE_CONCURRENCY (1 restores the exact legacy sequence);
        // each week keeps its own stage, fixed record, eligibility and verdicts.
        // The scheduler still reserves all 32 calls / 4 minutes atomically and
        // degrades to one slot on 429/timeout; no week is dropped.
        const markWeekSkipped = (round, reason) => {
          weekGapDiscovery.skippedReason = reason;
          if (!round.weekEntry) return;
          round.weekEntry.skippedReason = reason;
          round.weekEntry.notJudged = round.weekEntry.staged.slice(0, WEEK_GAP_DIAG_MAX_ENTRIES)
            .map(entry => ({ bookId: entry.bookId, title: entry.title }));
          if (round.weekEntry.notJudged.length) round.weekEntry.notJudgedReason = WEEK_GAP_NOT_JUDGED_REASON;
        };
        const weeksPerWave = judgeConcurrency();
        weekGapDiscovery.weekConcurrency = weeksPerWave;
        const runWeekGapRound = async round => {
          signal?.throwIfAborted();
          // §138 — the combined wall cap also governs the replay judge time,
          // not just discovery call starts. Legacy's budget is infinite here.
          if (rescueBudget.remainingMs <= 0) {
            markWeekSkipped(round, "total_budget_exhausted");
            return "stop_total";
          }
          if (assessmentExhausted()) {
            const reason = assessmentRun.stats.exhaustionReason ?? (assessmentRun.stats.calls >= assessmentRun.stats.maxCalls ? "call_limit" : "time_limit");
            round.item.budgetExhausted = true;
            round.item.budgetExhaustionReason = reason;
            round.item.retrievalStatus.truncated = true;
            markWeekSkipped(round, "assessment_budget_exhausted");
            return "stop_assessment";
          }
          // §69 — hand the FULL staged set to the week-gap replay; the round
          // keeps its own limit/per-week isolation and uses the same assessor.
          const fixed = new Map([[round.item.topic.annotationKey, { stageKey: round.stageKey, book: round.books[0], books: round.books, limit: round.limit }]]);
          await reviewRetainedRound({ stageTags: [round.stageKey], round: "weekgap", replacementByItem: fixed, eligibleExtra: new Set([round.item]), batchWave: batchedWeekGap });
          if (round.weekEntry) {
            const assessed = weekGapJudgedByStage.get(round.stageKey) ?? [];
            const judgedIds = new Set(assessed.map(entry => entry.bookId));
            round.weekEntry.judged = assessed.slice(0, WEEK_GAP_DIAG_MAX_ENTRIES).map(entry => ({
              bookId: entry.bookId,
              title: round.books.find(book => book.id === entry.bookId)?.title ?? entry.bookId,
              verdict: entry.verdict,
              reason: entry.reason,
            }));
            const notJudged = round.books.filter(book => !judgedIds.has(book.id)).slice(0, WEEK_GAP_DIAG_MAX_ENTRIES)
              .map(book => ({ bookId: book.id, title: book.title }));
            round.weekEntry.notJudged = notJudged;
            if (notJudged.length) {
              round.weekEntry.notJudgedReason = !round.item.budgetExhausted && round.item.supported.length >= MAX_SOURCES_PER_WEEK
                ? WEEK_GAP_SOURCE_CAP_REASON : WEEK_GAP_NOT_JUDGED_REASON;
            }
          }
          return "continue";
        };
        const weekBatchStartedAt = Date.now();
        for (let offset = 0; offset < gapRounds.length; offset += weeksPerWave) {
          const wave = gapRounds.slice(offset, offset + weeksPerWave);
          // allSettled keeps completion order out of the result contract; the
          // wave is consumed in INPUT order below, so diagnostics, the first
          // failure and skippedReason stay deterministic.
          const settled = await Promise.allSettled(wave.map(round => runWeekGapRound(round)));
          let stop = false;
          for (const [index, result] of settled.entries()) {
            if (result.status === "rejected") throw result.reason;
            const round = wave[index];
            if (result.value !== "continue") stop = true;
            if (round.weekEntry && round.item.budgetExhausted && !weekGapDiscovery.skippedReason) weekGapDiscovery.skippedReason = "assessment_budget_exhausted";
          }
          if (stop) break;
        }
        weekGapDiscovery.weekBatchElapsedMs = Date.now() - weekBatchStartedAt;
        try {
          onEvent?.("citation_timing", `Week-level judge batches (§143): ${gapRounds.length} staged week(s) replayed in waves of up to ${weeksPerWave} in ${weekGapDiscovery.weekBatchElapsedMs}ms; assessor peak ${assessmentRun.stats.peakInFlight} in flight, ${assessmentRun.stats.calls}/${assessmentRun.stats.maxCalls} calls${assessmentRun.stats.degraded ? ", degraded to 1" : ""}. No judge criterion, cap or verdict class changed.`);
        } catch (_) {}
        weekGapDiscovery.elapsedMs = Date.now() - discoveryStartedAt;

        // ---- §113 adaptive relaxed second-pass discovery -----------------
        // A week that STILL has zero supported citations after every existing
        // round gets ONE deeper/lower-floor discovery for its own topic. This
        // widens only candidate admission: the same evidence builder, the same
        // admissibleEvidence gate, the same §76 excerpt selector, the same
        // decide()/§112 judge, the same K=5 and the same caps apply. Weeks that
        // found a citation in the first pass are excluded here; provider,
        // budget, policy and CARE/orientation gaps are excluded by the shared
        // eligibility above. §118 also admits the staging-shortfall class with
        // its own reason untouched. Nothing is silently widened: every
        // attempted week emits a grounding_gap event with its count.
        const relaxedFlag = weekGapEnv("REFERENCE_RELAXED_SECOND_PASS", "true");
        const relaxedMaxWeeks = weekGapEnv("RELAXED_SECOND_PASS_MAX_WEEKS", RELAXED_SECOND_PASS_MAX_WEEKS, { integer: true });
        const relaxedTotalBudgetMs = weekGapEnv("RELAXED_SECOND_PASS_TOTAL_BUDGET_MS", 20000, { integer: true });
        // The §66 total budget still governs the whole fallback phase: if it
        // already ran out, no relaxed pass may reopen the searches.
        const combinedRelaxedGate = relaxedAllowed({ budget: rescueBudget, weekGapElapsedMs: weekGapDiscovery.elapsedMs,
          weekGapStoppedReason: weekGapDiscovery.skippedReason, mode: rescueMode });
        // Adaptive mode stops honestly instead of silently truncating: week-gap
        // diagnostics already carry the full record, and this says why relaxed
        // did not run. Legacy emits nothing new.
        if (rescueMode === "adaptive" && !combinedRelaxedGate && String(relaxedFlag).toLowerCase() !== "false" &&
          weekGapDiscovery.enabled && relaxedMaxWeeks && relaxedTotalBudgetMs) {
          try {
            onEvent?.("citation_reuse", `Adaptive citation rescue (§138): relaxed second pass skipped — combined week-gap+relaxed wall allowance exhausted or >=80% consumed after week-gap ${weekGapDiscovery.elapsedMs}ms of ${rescueBudget.capMs}ms. Week-gap diagnostics are unchanged; no judge criterion, cap or verdict changed.`);
          } catch (_) {}
        }
        if (String(relaxedFlag).toLowerCase() !== "false" && relaxedMaxWeeks && relaxedTotalBudgetMs &&
          totalBudgetMs - (Date.now() - discoveryStartedAt) > 0 &&
          weekGapDiscovery.skippedReason !== "total_budget_exhausted" && !assessmentExhausted() &&
          combinedRelaxedGate) {
          const stillEmpty = [...gapWeeks, ...stagingShortfallWeeks].filter(item => !item.supported.length && item.sawCandidate &&
            !item.budgetExhausted && !item.sawUnavailable && !item.retrievalStatus.unavailable &&
            !item.retrievalStatus.truncated && !item.policyBlocked);
          if (stillEmpty.length) {
            relaxedSecondPass = { enabled: true, weeksAttempted: 0, candidatesAdded: 0, elapsedMs: 0, skippedReason: null, weeks: [] };
            const relaxedStartedAt = Date.now();
            const emitRelaxed = (weekRef, count) => {
              try { onEvent?.("grounding_gap", `Relaxed second-pass discovery for ${weekRef}: ${count} additional candidate(s).`); } catch (_) {}
            };
            for (const item of stillEmpty.slice(0, relaxedMaxWeeks)) {
              signal?.throwIfAborted();
              if (assessmentExhausted()) { relaxedSecondPass.skippedReason = "assessment_budget_exhausted"; break; }
              const relaxedRemaining = Math.min(relaxedTotalBudgetMs - (Date.now() - relaxedStartedAt), rescueBudget.remainingMs);
              if (relaxedRemaining <= 0) { relaxedSecondPass.skippedReason = "total_budget_exhausted"; break; }
              const relaxedCallBudget = Math.min(timeoutMs, relaxedRemaining);
              const weekRef = weekGapWeekRef(item.requirement);
              relaxedSecondPass.weeksAttempted++;
              let result = null;
              let timer = null;
              // §118 — a compound week phrase is ANDed by websearch_to_tsquery,
              // so its contents path is empty and its vector pool can rank a
              // specific index-backed book below depth 20. Discover each
              // authored constituent line in parallel, bounded to five, inside
              // the SAME per-week timeout; non-compound weeks keep the single
              // call byte-for-byte.
              const units = compoundQueryUnits(item.component.phrase);
              const compound = Boolean(units);
              const queries = units ?? [item.component.phrase];
              try {
                const discovered = await Promise.race([
                  Promise.all(queries.map(query => discoverCandidates(query, {
                    contextQuery: compound
                      ? [courseSubject?.title, item.requirement.headingContext, query].filter(Boolean).join(". ")
                      : item.contextQuery,
                    sourceTags,
                    excludeBookIds: options.citationPolicy?.excludedBookIds ?? [],
                    // §113 — the decisive widening: 5 -> 20 per source tag, with
                    // a lower vector floor as a secondary guard. Both affect
                    // retrieval only; the judge never sees a relaxed criterion.
                    limitPerPool: RELAXED_SECOND_PASS_POOL_DEPTH,
                    chunkLimit: CANDIDATE_SHORTLIST_SIZE,
                    vectorSearch: (queryVector, vectorOptions) => findBooksByVectorSimilarity(queryVector, {
                      ...vectorOptions, minSimilarity: RELAXED_SECOND_PASS_MIN_SIMILARITY,
                    }),
                  }))),
                  new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("relaxed discovery timeout")), relaxedCallBudget); }),
                ]);
                signal?.throwIfAborted();
                result = mergeRelaxedDiscoveries(discovered);
              } catch (error) {
                if (error?.name === "AbortError") throw error;
                // A failed search is not evidence the catalog is empty. Keep the
                // week's honest gap untouched, but still say the pass ran.
                emitRelaxed(weekRef, 0);
                continue;
              } finally { if (timer) clearTimeout(timer); }
              // Identical identity/policy/exclusion filters as every other round.
              const pool = (result?.candidates ?? []).filter(candidate => candidate?.id &&
                bookAllowedBySelection(candidate) &&
                sourceTags.some(tag => candidate.sourceTags?.includes(tag)) &&
                bookMeetsCitationPolicy(candidate, options.citationPolicy) &&
                (!options.allowedCitationIds || options.allowedCitationIds.includes(catalogCitationId(candidate))) &&
                ![...(options.bibliographyByLine?.values() ?? [])].some(resolved => resolved.id !== candidate.id &&
                  catalogCitationIds(resolved).some(id => catalogCitationIds(candidate).includes(id))) &&
                !(options.selectedBooks && generalTitles.has(candidate.title.trim().toLowerCase())));
              if (!pool.length) { emitRelaxed(weekRef, 0); continue; }
              // §79 — merge the verified catalog record so the judge reads the
              // same full evidence set as the selected phase.
              const relaxedCatalogById = await loadCatalogRecordsById(pool, options.client);
              const fullPool = pool.map(candidate => mergeVerifiedCatalogFields(candidate, relaxedCatalogById.get(candidate.id)));
              const relaxedChunks = new Map(fullPool.map(candidate => [candidate.id, result?.chunksByBookId?.get(candidate.id) ?? []]));
              if (assumeContextEnabled) {
                const snapshot = assumePools.get(item) ?? { pool: [], chunksByBookId: new Map() };
                for (const candidate of fullPool) if (!snapshot.pool.some(book => book.id === candidate.id)) snapshot.pool.push(candidate);
                for (const [id, chunks] of relaxedChunks) snapshot.chunksByBookId.set(id, [...(snapshot.chunksByBookId.get(id) ?? []), ...chunks]);
                assumePools.set(item, snapshot);
              }
              const relaxedAuthors = await loadAuthors(fullPool.map(candidate => candidate.id), options.client);
              // One isolated stage per week: a relaxed candidate never crosses
              // into another week, and already-judged books are deduped by the
              // shared assessedEvidence fingerprint inside bundleFor.
              const stageKey = `week_relaxed_discovery_${item.requirement.rowIndex}`;
              const relaxedBundleFor = (book, targetItem) => {
                if (yearFloor && (!book.publishYear || book.publishYear < yearFloor)) { targetItem.policyBlocked = true; return null; }
                const withAuthors = { ...mergeVerifiedCatalogFields(book, relaxedCatalogById.get(book.id)),
                  authors: book.authors?.length ? book.authors : relaxedAuthors.get(book.id) ?? [] };
                const evidence = buildEvidenceForBook(withAuthors, relaxedChunks.get(book.id) ?? [], targetItem.component.phrase).evidence
                  .filter(record => admissibleEvidence(withAuthors, record, targetItem))
                  .sort((left, right) => Number(containsPhrase(right.text, targetItem.component.phrase)) - Number(containsPhrase(left.text, targetItem.component.phrase)) ||
                    (BASIS_RANK[right.basis] ?? 0) - (BASIS_RANK[left.basis] ?? 0));
                // No evidence text -> metadata-only: never staged, never judged.
                if (!evidence.length || targetItem.assessedEvidence.has(fingerprint([catalogSourceFingerprint(withAuthors), evidence[0]]))) return null;
                const contextTokens = contentTokens([targetItem.requirement.headingContext, courseSubject?.title].filter(Boolean).join(" "));
                const tokens = new Set(contentTokens([withAuthors.title, withAuthors.subtitle, withAuthors.description, ...evidence.map(record => record.text)].filter(Boolean).join(" ")).map(stem));
                const contextMatches = contextTokens.filter(token => tokens.has(stem(token))).length;
                return { stageKey, book: withAuthors, evidence,
                  score: Number(containsPhrase(evidence[0].text, targetItem.component.phrase)) * 2 + contextMatches / Math.max(1, contextTokens.length) };
              };
              stageContexts.set(stageKey, { stageKey, stageTags: [stageKey], pool, bundleFor: relaxedBundleFor,
                assessedForStage: targetItem => targetItem.assessedBooksByStage.get(stageKey) ?? new Set() });
              // §102 K=5 — unchanged. Only the pool feeding the ranking widened.
              // §118 — for a compound week the old exact-phrase score is
              // degenerate (no ToC line contains the whole joined phrase), so
              // campus-first ranking let broad field adjacency crowd out a
              // specific ToC match. Rank evidence score first for compound
              // weeks only; campus stays a tie-break. Judge, criteria, K and
              // every cap remain identical. Non-compound weeks use rankBundles.
              const rankRelaxed = compound
                ? (left, right) => Number(isPriorityBook(right.book)) - Number(isPriorityBook(left.book)) ||
                    right.score - left.score ||
                    Number(isCampusBook(right.book)) - Number(isCampusBook(left.book))
                : rankBundles;
              const ranked = pool.map(candidate => relaxedBundleFor(candidate, item)).filter(Boolean).sort(rankRelaxed).slice(0, CANDIDATE_JUDGE_POOL_SIZE);
              if (!ranked.length) { emitRelaxed(weekRef, 0); continue; }
              relaxedSecondPass.candidatesAdded += ranked.length;
              emitRelaxed(weekRef, ranked.length);
              const fixed = new Map([[item.topic.annotationKey, { stageKey, book: ranked[0].book, books: ranked.map(bundle => bundle.book), limit: ranked.length }]]);
              await reviewRetainedRound({ stageTags: [stageKey], round: "weekgap", replacementByItem: fixed, eligibleExtra: new Set([item]), batchWave: true });
              const judged = weekGapJudgedByStage.get(stageKey) ?? [];
              relaxedSecondPass.weeks.push({ weekRef, staged: ranked.length, judged: judged.length,
                ...(compound ? { compoundQueries: queries.length } : {}),
                verdicts: judged.map(entry => ({ title: ranked.find(bundle => bundle.book.id === entry.bookId)?.book.title ?? entry.bookId, verdict: entry.verdict })) });
            }
            relaxedSecondPass.elapsedMs = Date.now() - relaxedStartedAt;
          }
        }
      }
    }
  }
  // An assisted pass whose pool was empty everywhere reports the pool, not the
  // draft: "nothing was retained" and "nothing was proposed" are different
  // facts about different fixes.
  const assistedPoolEmpty = catalogAssisted && !annotationTransportMissing &&
    stages.every(stageTags => emptyPoolStages.has(stageTags.join(",")));
  // §79 — model-attached candidates are proposals, not instructor selections.
  // The request-local evidence store may not contain them, so resolve the
  // verified catalog record by id ONCE here. Every queued excerpt (title +
  // best non-title via the §76 selector) then comes from verified fields, not
  // from the citation-shaped proposal. A DB miss changes nothing.
  const selectedCatalogById = options.selectedBooks
    ? await loadCatalogRecordsById(options.selectedBooks, options.client) : new Map();
  const phases = catalogAssisted ? [] : stages.flatMap(stageTags => (options.selectedBooks ? ["selected"] :
    [...(options.catalogEvidence || bibliographyBooks.length ? ["retained"] : []), ...(options.catalogEvidence ? ["block", "shared"] : []), "component"])
    .map(phase => ({ stageTags, phase })));
  for (const { stageTags, phase } of phases) {
    const stageKey = stageTags.join(",");
    const pendingComponents = [...componentResults.values()].filter(item => !item.budgetExhausted && (!item.supported.length || options.selectedBooks) &&
      (options.selectedBooks || (item.assessedBooksByStage.get(stageKey)?.size ?? 0) < CANDIDATE_SHORTLIST_SIZE - Number(phase === "shared")));
    if (!pendingComponents.length) continue;
    if (["block", "component"].includes(phase) && callModel && (assessmentRun.stats.exhausted || assessmentRun.stats.calls >= assessmentRun.stats.maxCalls ||
      assessmentRun.stats.calls > 0 && assessmentRun.stats.elapsedMs >= assessmentRun.stats.maxDurationMs)) {
      const exhaustionReason = assessmentRun.stats.exhaustionReason ?? (assessmentRun.stats.calls >= assessmentRun.stats.maxCalls ? "call_limit" : "time_limit");
      pendingComponents.forEach(item => { item.budgetExhausted = true; item.budgetExhaustionReason = exhaustionReason; item.retrievalStatus.truncated = true; });
      break;
    }
    const discoveries = new Map();
    const retained = options.catalogEvidence?.read({ courseSubject, citationPolicy: options.citationPolicy, sourceTags: stageTags, yearFloor });
    const searchKey = item => phase === "block" ? item.requirement : item.contextQuery;
    const searches = [...new Map(pendingComponents.map(item => [searchKey(item), item])).values()]
      .filter(item => phase !== "block" || pendingComponents.filter(other => other.requirement === item.requirement).length > 1);
    pendingComponents.forEach(item => { item.queue = []; });
    const assessNext = async item => {
      if (item.budgetExhausted || item.supported.length && !options.selectedBooks) return;
      while (item.queue.length && item.supported.some(support => support.book.id === item.queue[0].book.id)) item.queue.shift();
      const next = item.queue.shift();
      if (!next) return;
      searchStats.evidencePairs++;
      if (phase === "retained") searchStats.retainedCandidates++;
      if (phase === "shared") searchStats.sharedCandidates++;
      item.assessedEvidence.add(fingerprint([catalogSourceFingerprint(next.book), next.evidenceRecord]));
      if (!item.assessedBooksByStage.has(stageKey)) item.assessedBooksByStage.set(stageKey, new Set());
      item.assessedBooksByStage.get(stageKey).add(next.book.id);
      const decision = await decide(item.component.phrase, next.evidenceRecord, next.book, item.requirement, item.topic);
      signal?.throwIfAborted();
      if (decision.reason === "budget_exhausted") { item.retrievalStatus.truncated = true; item.budgetExhausted = true; item.budgetExhaustionReason = assessmentRun.stats.exhaustionReason ?? "unknown"; }
      if (decision.verdict === "supported") {
        item.supported.push({ ...next, decision });
        if (phase === "retained") searchStats.retainedComponents++;
        if (phase === "shared") searchStats.sharedComponents++;
      }
      if (decision.verdict === "unavailable") { item.retrievalStatus.unavailable = true; item.sawUnavailable = true;
        if (decision.reason === "invalid_decision") item.sawInvalidDecision = true; }
    };
    const firstRound = [];
    let firstRoundError = null;
    const ready = [];
    try {
      for (let offset = 0; offset < searches.length; offset += TOPIC_SEARCH_CONCURRENCY) {
        signal?.throwIfAborted();
        if (["block", "component"].includes(phase) && callModel && (assessmentRun.stats.exhausted || assessmentRun.stats.calls >= assessmentRun.stats.maxCalls ||
          assessmentRun.stats.calls > 0 && assessmentRun.stats.elapsedMs >= assessmentRun.stats.maxDurationMs)) {
          const exhaustionReason = assessmentRun.stats.exhaustionReason ?? (assessmentRun.stats.calls >= assessmentRun.stats.maxCalls ? "call_limit" : "time_limit");
          const unsearched = new Set(searches.slice(offset).map(searchKey));
          pendingComponents.filter(item => unsearched.has(searchKey(item))).forEach(item => { item.budgetExhausted = true; item.budgetExhaustionReason = exhaustionReason; item.retrievalStatus.truncated = true; });
          break;
        }
        const discoveryStartedAt = ["block", "component"].includes(phase) ? Date.now() : null;
        const cohort = searches.slice(offset, offset + TOPIC_SEARCH_CONCURRENCY);
        const discoveryResults = await Promise.allSettled(cohort.map(async item => {
          try {
            const query = phase === "block" ? item.requirement.topics.map(topic => topic.text).join(". ") : item.component.phrase;
            const contextQuery = phase === "block" ? [courseSubject?.title, item.requirement.headingContext, query].filter(Boolean).join(". ") : item.contextQuery;
            if (["block", "component"].includes(phase)) {
              searchStats[stageTags.includes(KOHA_TAG) ? "campusQueries" : "backupQueries"]++;
              if (phase === "block") searchStats.blockQueries++;
            }
            // §78/M3 + §79 — a model-attached candidate is a PROPOSAL, not an
            // instructor selection. In the no-selection week-add path this
            // request's retained discovery snapshots may have ranked other
            // books (or may not contain the attached id at all), so the reviewer
            // would otherwise see only the proposal's title. Attach the FULL
            // catalog evidence set (title, contents, description windows) from
            // the verified catalog record resolved by id, so the judge can use
            // `catalog_description` exactly as it does on the discovery path.
            // No new policy, no inferred content: every field comes from a
            // verified catalog record (request snapshot or catalog DB).
            const result = options.selectedBooks ? (() => {
              const retainedCandidates = retained?.candidates ?? [];
              const candidates = options.selectedBooks.map(book => {
                const snapshot = retainedCandidates.find(candidate => candidate.id === book.id);
                const fromDb = selectedCatalogById.get(book.id);
                return mergeVerifiedCatalogFields(mergeVerifiedCatalogFields(book, fromDb), snapshot);
              });
              return { candidates,
                chunksByBookId: new Map(options.selectedBooks.map(book => [book.id,
                  retainedCandidates.some(candidate => candidate.id === book.id && catalogSourceFingerprint(candidate) === catalogSourceFingerprint(book))
                    ? retained.chunksByBookId.get(book.id) ?? [] : []])), status: { selected: "completed" } };
            })() :
              ["retained", "shared"].includes(phase) ? retained ?? { candidates: [], chunksByBookId: new Map(), status: {} } :
              await discoverCandidates(query, { contextQuery, sourceTags: stageTags,
                excludeBookIds: options.citationPolicy?.excludedBookIds ?? [], limitPerPool: CANDIDATE_SHORTLIST_SIZE, chunkLimit: CANDIDATE_SHORTLIST_SIZE,
                vectorSearch: findBooksByVectorSimilarity });
            signal?.throwIfAborted();
            discoveries.set(searchKey(item), result);
            const metrics = result.metrics;
            if (metrics) {
              searchStats.pathMetrics.requests++;
              searchStats.pathMetrics.totalMs += metrics.totalMs ?? 0;
              for (const [path, ms] of Object.entries(metrics.pathMs ?? {})) searchStats.pathMetrics.pathMs[path] = (searchStats.pathMetrics.pathMs[path] ?? 0) + ms;
              searchStats.pathMetrics.chunkOnlyCandidates += metrics.chunkOnlyCandidates ?? 0;
              searchStats.pathMetrics.chunkOnlyWithChunks += metrics.chunkOnlyWithChunks ?? 0;
              searchStats.pathMetrics.candidates += metrics.candidateCount ?? 0;
            }
          } catch (error) {
            signal?.throwIfAborted();
            discoveries.set(searchKey(item), { candidates: [], chunksByBookId: new Map(), status: { discovery: "unavailable" }, discoveryFailed: true });
            console.warn(`[ai/references] planner discovery failed for "${item.component.phrase.slice(0, 50)}":`, error?.message);
          }
        }));
        if (discoveryStartedAt !== null) searchStats.discoveryWallMs += Date.now() - discoveryStartedAt;
        const failure = discoveryResults.find(result => result.status === "rejected");
        if (failure) throw failure.reason;
        signal?.throwIfAborted();
        for (const item of cohort) {
          const result = discoveries.get(searchKey(item));
          if (["block", "component"].includes(phase) && !result.discoveryFailed) {
            const query = phase === "block" ? item.requirement.topics.map(topic => topic.text).join(". ") : item.component.phrase;
            const contextQuery = phase === "block" ? [courseSubject?.title, item.requirement.headingContext, query].filter(Boolean).join(". ") : item.contextQuery;
            options.catalogEvidence?.retain({ query, contextQuery, courseSubject, citationPolicy: options.citationPolicy, sourceTags: stageTags, yearFloor, result });
          }
          if (exclusiveBooks && !result.discoveryFailed) result.candidates = result.candidates.filter(bookAllowedBySelection);
          if (!options.selectedBooks && !result.discoveryFailed) result.candidates = [...result.candidates, ...bibliographyBooks.filter(book => !result.candidates.some(candidate => candidate.id === book.id) && bookAllowedBySelection(book))];
        }
        if (assumeContextEnabled) for (const item of cohort) {
          const result = discoveries.get(searchKey(item));
          if (!result) continue;
          const snapshot = assumePools.get(item) ?? { pool: [], chunksByBookId: new Map() };
          for (const candidate of result.candidates ?? []) if (candidate?.id && !snapshot.pool.some(book => book.id === candidate.id)) snapshot.pool.push(candidate);
          for (const [id, chunks] of result.chunksByBookId ?? []) snapshot.chunksByBookId.set(id, [...(snapshot.chunksByBookId.get(id) ?? []), ...(chunks ?? [])]);
          assumePools.set(item, snapshot);
        }
        const cohortKeys = new Set(cohort.map(searchKey));
        const stageAuthors = await loadAuthors([...new Set(cohort.flatMap(item => discoveries.get(searchKey(item)).candidates.map(book => book.id)))], options.client);
        signal?.throwIfAborted();
        for (const item of pendingComponents.filter(item => cohortKeys.has(searchKey(item)))) {
          const discovery = discoveries.get(searchKey(item));
          if (!discovery) continue;
          // A course/block pool is not an exhaustive component search. Its path
          // failures remain in the request store; a gap gets its own discovery.
          const states = ["retained", "block", "shared"].includes(phase) ? [] : Object.values(discovery.status).filter(state => typeof state === "string");
          item.retrievalStatus.pathsCompleted += states.filter(state => state === "completed").length;
          item.retrievalStatus.truncated ||= states.includes("truncated");
          item.retrievalStatus.unavailable ||= states.includes("unavailable");
          const contextTokens = contentTokens([item.requirement.headingContext, courseSubject?.title].filter(Boolean).join(" "));
          const ranked = discovery.candidates.filter(book => stageTags.some(tag => book.sourceTags?.includes(tag)) &&
            bookMeetsCitationPolicy(book, options.citationPolicy) && (!options.allowedCitationIds || options.allowedCitationIds.includes(catalogCitationId(book))) &&
            ![...(options.bibliographyByLine?.values() ?? [])].some(resolved => resolved.id !== book.id &&
              catalogCitationIds(resolved).some(id => catalogCitationIds(book).includes(id))) &&
            !(options.selectedBooks && generalTitles.has(book.title.trim().toLowerCase())))
            .flatMap(book => {
              if (yearFloor && (!book.publishYear || book.publishYear < yearFloor)) { item.policyBlocked = true; return []; }
              item.sawCandidate = true;
              const withAuthors = { ...book, authors: book.authors ?? stageAuthors.get(book.id) ?? [] };
              const evidence = buildEvidenceForBook(withAuthors, discovery.chunksByBookId.get(book.id) ?? [], item.component.phrase).evidence
                .filter(record => admissibleEvidence(withAuthors, record, item))
                .sort((left, right) => Number(containsPhrase(right.text, item.component.phrase)) - Number(containsPhrase(left.text, item.component.phrase)) ||
                  (BASIS_RANK[right.basis] ?? 0) - (BASIS_RANK[left.basis] ?? 0));
              if (!evidence.length || !options.selectedBooks && item.assessedEvidence.has(fingerprint([catalogSourceFingerprint(withAuthors), evidence[0]]))) return [];
              const tokens = new Set(contentTokens([book.title, book.subtitle, book.description, ...evidence.map(record => record.text)].filter(Boolean).join(" ")).map(stem));
              const contextMatches = contextTokens.filter(token => tokens.has(stem(token))).length;
              return [{ book: withAuthors, evidence, score: Number(containsPhrase(evidence[0].text, item.component.phrase)) * 2 + contextMatches / Math.max(1, contextTokens.length) }];
            }).sort(rankBundles);
          if (ranked.length > CANDIDATE_SHORTLIST_SIZE && !options.selectedBooks) item.shortlistTruncated = true;
          const assessedBooks = item.assessedBooksByStage.get(stageKey) ?? new Set();
          const remainingCandidates = Math.max(0, CANDIDATE_SHORTLIST_SIZE - assessedBooks.size);
          if (!options.selectedBooks && ranked.length > remainingCandidates) item.shortlistTruncated = true;
          // Try the strongest shared-pool candidate first. Reserve the remaining
          // existing allowance for gap-specific discovery instead of exhausting
          // all three judgments on a broad course/block pool.
          const phaseLimit = ["retained", "block", "shared"].includes(phase) ? Math.min(1, remainingCandidates) : remainingCandidates;
          item.queue = (options.selectedBooks ? ranked : ranked.filter(bundle => !assessedBooks.has(bundle.book.id)).slice(0, phaseLimit))
            .flatMap(bundle => excerptRecords(bundle, options.selectedBooks ? SELECTED_BOOK_EXCERPT_LIMIT : 1, item)
              .map(evidenceRecord => ({ book: bundle.book, evidenceRecord })));
          if (item.queue.length) ready.push(item);
        }
        while (ready.length >= TOPIC_EVIDENCE_BATCH_SIZE) {
          // Queue a full model batch before continuing discovery. The barrier
          // drains started assessments on both cancellation and discovery errors.
          firstRound.push(...ready.splice(0, TOPIC_EVIDENCE_BATCH_SIZE).map(item => assessNext(item).catch(error => { firstRoundError ??= error; })));
        }
      }
      firstRound.push(...ready.splice(0).map(item => assessNext(item).catch(error => { firstRoundError ??= error; })));
    } finally {
      await Promise.all(firstRound);
      // Pre-existing barrier: throwing here intentionally overrides any in-flight
      // error from the try block. Keep that behavior; silence the stylistic rule.
      // eslint-disable-next-line no-unsafe-finally
      if (firstRoundError) throw firstRoundError;
    }
    // Round barriers keep fast/cache-hit components from consuming the allowance
    // before every other uncovered component gets its next ranked candidate.
    while (pendingComponents.some(item => item.queue.length && !item.budgetExhausted && (!item.supported.length || options.selectedBooks))) {
      const results = await Promise.allSettled(pendingComponents.map(assessNext));
      const failure = results.find(result => result.status === "rejected");
      if (failure) throw failure.reason;
    }
  }
  // ---- §117 judge-time evidence oracle ------------------------------------
  // Runs AFTER the §66/§113/ordinary rounds, only on a week they left empty.
  // It can only ADD text: candidates are thin records (title + description,
  // no ToC/chunks) resolved to a verified external identity; every retrieved
  // line goes through the very same admissibleEvidence -> §76 -> decide() ->
  // §112 judge path as a local chunk. The judge, its criteria, the caps and
  // the verdict classes are not touched. Flag off => no require, no call,
  // no event, no diagnostic: byte-identical legacy output.
  const oracleEnabled = weekScope && String(weekGapEnv("EVIDENCE_ORACLE_ENABLED", "false")).toLowerCase() !== "false";
  let evidenceOracleDiag = null;
  if (oracleEnabled && !assessmentExhausted()) {
    const oracleModule = require("./evidence-oracle");
    const oracle = options.evidenceOracle ?? oracleModule.createEvidenceOracle({ client: options.client ?? prisma });
    const maxOracleWeeks = Math.min(
      weekGapEnv("EVIDENCE_ORACLE_MAX_WEEKS", 19, { integer: true }),
      Math.max(0, assessmentRun.stats.maxCalls - assessmentRun.stats.calls),
    );
    if (maxOracleWeeks > 0) {
      evidenceOracleDiag = { enabled: true, weeksAttempted: 0, fetches: 0, cacheHits: 0, linesRetrieved: 0, elapsedMs: 0, skippedReason: null, weeks: [] };
      const oracleStartedAt = Date.now();
      const oracleTotalBudgetMs = weekGapEnv("EVIDENCE_ORACLE_TOTAL_BUDGET_MS", 60000, { integer: true });
      const perWeekLimit = weekGapEnv("EVIDENCE_ORACLE_FETCHES_PER_WEEK", 2, { integer: true });
      const retainedForOracle = options.catalogEvidence?.read({ courseSubject, citationPolicy: options.citationPolicy, sourceTags, yearFloor });
      const oracleEligible = [...componentResults.values()].filter(item =>
        !item.supported.length && item.requirement.classification === "instructional" && item.topic.annotationKey &&
        contentTokens(item.topic.text).length >= 2 && !item.budgetExhausted && !item.sawUnavailable &&
        !item.retrievalStatus.unavailable && !item.policyBlocked);
      // Truncation is NOT a reason to skip the oracle: it means normal search
      // was cut short, which is exactly when an additive external source can
      // help. The oracle never relabels the gap — it can only resolve it.
      for (const item of oracleEligible.slice(0, maxOracleWeeks)) {
        signal?.throwIfAborted();
        if (assessmentExhausted()) { evidenceOracleDiag.skippedReason = "assessment_budget_exhausted"; break; }
        if (Date.now() - oracleStartedAt >= oracleTotalBudgetMs) { evidenceOracleDiag.skippedReason = "total_budget_exhausted"; break; }
        const weekRef = weekGapWeekRef(item.requirement);
        const weekKey = `oracle_${item.requirement.rowIndex}`;
        // Pools this request already touched; no new catalog discovery.
        const byId = new Map();
        const remember = book => {
          if (!book?.id || !book.title) return;
          if (!bookAllowedBySelection(book)) return;
          byId.set(book.id, book);
        };
        (retainedForOracle?.candidates ?? []).forEach(remember);
        (options.selectedBooks ?? []).forEach(remember);
        bibliographyBooks.forEach(remember);
        for (const stage of [`week_gap_discovery_${item.requirement.rowIndex}`, `week_relaxed_discovery_${item.requirement.rowIndex}`]) {
          (stageContexts.get(stage)?.pool ?? []).forEach(remember);
        }
        // §79 — selected/proposed snapshots are citation-shaped. Resolve the
        // VERIFIED catalog record once so DOI/ISBN identity and thin-record
        // detection read the fields the rest of the planner fingerprints.
        const oracleCandidates = [...byId.values()];
        const oracleVerified = await loadCatalogRecordsById(oracleCandidates, options.client);
        const oracleAuthors = await loadAuthors([...byId.keys()], options.client);
        const externalByBook = new Map();
        const attempts = [];
        let fetched = 0;
        let cacheHits = 0;
        let lines = 0;
        for (const candidate of oracleCandidates.slice(0, Math.max(2, perWeekLimit * 2))) {
          const chunks = retainedForOracle?.chunksByBookId?.get(candidate.id) ?? [];
          const verified = mergeVerifiedCatalogFields(candidate, oracleVerified.get(candidate.id));
          if (oracleModule.isThinRecord && oracle.isThinRecord && !oracle.isThinRecord(verified, chunks)) continue;
          const withAuthors = { ...verified, authors: verified.authors?.length ? verified.authors : oracleAuthors.get(candidate.id) ?? [] };
          const outcome = await oracle.collect({ book: withAuthors, topic: item.component.phrase, weekRef, weekKey, chunks, signal });
          attempts.push(...(outcome?.attempts ?? []).map(attempt => ({ ...attempt, bookId: withAuthors.id, title: withAuthors.title })));
          fetched += outcome?.fetches ?? 0;
          if (outcome?.fromCache) cacheHits += 1;
          if (outcome?.records?.length) {
            externalByBook.set(withAuthors.id, { book: withAuthors, records: outcome.records, source: outcome.sources?.[0] ?? "unknown", identity: outcome.identity });
            lines += outcome.records.length;
          }
          if (externalByBook.size >= Math.max(1, perWeekLimit)) break;
        }
        evidenceOracleDiag.weeksAttempted += 1;
        evidenceOracleDiag.fetches += fetched;
        evidenceOracleDiag.cacheHits += cacheHits;
        evidenceOracleDiag.linesRetrieved += lines;
        for (const entry of externalByBook.values()) {
          try { onEvent?.("grounding_gap", `Evidence oracle (${entry.source}): retrieved ${entry.records.length} evidence line(s) for «${entry.book.title}».`); } catch (_) {}
        }
        const weekEntry = { weekRef, staged: 0, judged: 0, sources: [...new Set([...externalByBook.values()].map(entry => entry.source))], lines,
          fromCache: cacheHits > 0, verdicts: [], attempts: attempts.slice(0, 6) };
        evidenceOracleDiag.weeks.push(weekEntry);
        if (!externalByBook.size) {
          try { onEvent?.("grounding_gap", `Evidence oracle: no admissible external evidence for ${weekRef}.`); } catch (_) {}
          continue;
        }
        const stageKey = `week_oracle_${item.requirement.rowIndex}`;
        const oracleBundleFor = (book, targetItem) => {
          const chunks = retainedForOracle?.chunksByBookId?.get(book.id) ?? [];
          const withAuthors = { ...book, authors: book.authors?.length ? book.authors : oracleAuthors.get(book.id) ?? [] };
          const local = buildEvidenceForBook(withAuthors, chunks, targetItem.component.phrase).evidence;
          const external = externalByBook.get(book.id)?.records ?? [];
          const evidence = [...local, ...external].filter(record => admissibleEvidence(withAuthors, record, targetItem))
            .sort((left, right) => Number(containsPhrase(right.text, targetItem.component.phrase)) - Number(containsPhrase(left.text, targetItem.component.phrase)) ||
              basisRank(right.basis) - basisRank(left.basis));
          if (!evidence.length || targetItem.assessedEvidence.has(fingerprint([catalogSourceFingerprint(withAuthors), evidence[0]]))) return null;
          const contextTokens = contentTokens([targetItem.requirement.headingContext, courseSubject?.title].filter(Boolean).join(" "));
          const tokens = new Set(contentTokens([withAuthors.title, withAuthors.subtitle, withAuthors.description, ...evidence.map(record => record.text)].filter(Boolean).join(" ")).map(stem));
          const contextMatches = contextTokens.filter(token => tokens.has(stem(token))).length;
          return { stageKey, book: withAuthors, evidence,
            score: Number(containsPhrase(evidence[0].text, targetItem.component.phrase)) * 2 + contextMatches / Math.max(1, contextTokens.length) };
        };
        stageContexts.set(stageKey, { stageKey, stageTags: [stageKey], pool: [...externalByBook.values()].map(entry => entry.book),
          bundleFor: oracleBundleFor, assessedForStage: targetItem => targetItem.assessedBooksByStage.get(stageKey) ?? new Set() });
        const ranked = [...externalByBook.values()].map(entry => oracleBundleFor(entry.book, item)).filter(Boolean).sort(rankBundles).slice(0, CANDIDATE_JUDGE_POOL_SIZE);
        if (!ranked.length) {
          try { onEvent?.("grounding_gap", `Evidence oracle: no admissible external evidence for ${weekRef}.`); } catch (_) {}
          continue;
        }
        weekEntry.staged = ranked.length;
        const fixed = new Map([[item.topic.annotationKey, { stageKey, book: ranked[0].book, books: ranked.map(bundle => bundle.book), limit: ranked.length }]]);
        await reviewRetainedRound({ stageTags: [stageKey], round: "weekgap", replacementByItem: fixed, eligibleExtra: new Set([item]), batchWave: true });
        const judged = weekGapJudgedByStage.get(stageKey) ?? [];
        weekEntry.judged = judged.length;
        weekEntry.verdicts = judged.map(entry => ({ title: ranked.find(bundle => bundle.book.id === entry.bookId)?.book.title ?? entry.bookId, verdict: entry.verdict, reason: entry.reason })).slice(0, WEEK_GAP_DIAG_MAX_ENTRIES);
      }
      evidenceOracleDiag.elapsedMs = Date.now() - oracleStartedAt;
      try { onEvent?.("citation_reuse", `Evidence oracle (§117): ${evidenceOracleDiag.weeksAttempted} week(s), ${evidenceOracleDiag.fetches} fetch(es), ${evidenceOracleDiag.cacheHits} cache hit(s), ${evidenceOracleDiag.linesRetrieved} line(s) in ${evidenceOracleDiag.elapsedMs}ms${evidenceOracleDiag.skippedReason ? `; stopped: ${evidenceOracleDiag.skippedReason}` : ""}. No judge criterion, cap or verdict class changed.`); } catch (_) {}
      // Same pattern as §68 week_gap_diagnostics: structured detail for a run
      // that ends after planning, carried as a bounded JSON string event.
      try { onEvent?.("evidence_oracle_diagnostics", JSON.stringify(evidenceOracleDiag)); } catch (_) {}
    }
  }

  // ---- §115 assumed-context term claims (LAST resort, default OFF) -------
  // Every normal evidence round above has finished. A week that is still empty
  // may now accept a book whose title/description/retained chunk literally
  // contains a DISTINCTIVE term from that week's own topic text. No judge call,
  // no criterion edit, no gate change: the claim is labeled, not verified.
  // Cap, exclusivity, CARE, additivity and bibliography selection all stay in
  // force (the same selection/build path below processes these supports).
  let assumeContext = null;
  if (assumeContextEnabled) {
    assumeContext = { enabled: true, weeksAttempted: 0, candidatesAccepted: 0, entries: [] };
    const eligible = [...componentResults.values()].filter(item =>
      !item.supported.length && !supportCapReached(item) && !item.budgetExhausted && !item.sawUnavailable &&
      !item.retrievalStatus.unavailable && item.requirement.classification === "instructional" &&
      item.topic.annotationKey && assumePools.has(item));
    for (const item of eligible) {
      const snapshot = assumePools.get(item);
      assumeContext.weeksAttempted++;
      const supports = qualifyAssumeCandidates({ weekText: item.component.phrase,
        pool: snapshot.pool, chunksByBookId: snapshot.chunksByBookId,
        cap: MAX_SOURCES_PER_WEEK - item.supported.length });
      for (const support of supports) {
        if (supportCapReached(item)) break; // same ≤3/week cap, checked at acceptance
        item.supported.push(support);
        const week = weekGapWeekRef(item.requirement);
        assumeContext.candidatesAccepted++;
        assumeContext.entries.push({
          rowIndex: item.requirement.rowIndex,
          week,
          sourceId: support.book.id,
          title: support.book.title,
          matchedTerm: support.matchedTerm,
          matchedField: support.matchedField,
          assumed: true,
          assumedReason: ASSUMED_REASON,
          reason: assumedReason(support.matchedTerm),
        });
        try { onEvent?.("grounding_gap", `Assumed-context match for ${week}: "${support.book.title}" matched on "${support.matchedTerm}" (evidence floor relaxed).`); } catch (_) {}
      }
    }
  }
  // Explicitly selected pages reuse the same component judge and allowance.
  // They never enter catalog discovery, book selection, or campus quotas.
  for (const webSource of selectedWebSources) {
    const { record } = webSource;
    const evidenceRecord = { evidenceId: `web_${record.refId}`, sourceId: record.refId, basis: "web_record",
      contentHash: record.contentHash, text: collapseSpaces(record.content), locator: record.url };
    await Promise.all([...componentResults.values()].map(async item => {
      if (item.budgetExhausted) return;
      item.sawCandidate = true;
      searchStats.evidencePairs++;
      const decision = await decide(item.component.phrase, evidenceRecord, record, item.requirement, item.topic);
      if (decision.reason === "budget_exhausted") { item.budgetExhausted = true; item.budgetExhaustionReason = assessmentRun.stats.exhaustionReason ?? "unknown"; item.retrievalStatus.truncated = true; }
      if (decision.verdict === "supported") item.supported.push({ webSource, evidenceRecord, decision });
      if (decision.verdict === "unavailable") { item.sawUnavailable = true; item.retrievalStatus.unavailable = true;
        if (decision.reason === "invalid_decision") item.sawInvalidDecision = true; }
    }));
  }
  signal?.throwIfAborted();

  // v6 — decide every required unit before the mapping is serialized, once per
  // (unit, supported evidence) and through the shared allowance/cache. A topic
  // with no required units adds no work at all.
  const requiredUnitCoverage = new Map();
  if (weekScope) {
    const checks = [];
    for (const item of componentResults.values()) {
      const units = item.topic?.requiredUnits ?? [];
      if (!units.length) continue;
      const statuses = new Map();
      requiredUnitCoverage.set(item.component, statuses);
      for (const unit of units) {
        checks.push(assessRequiredUnit(item, unit).then(status => statuses.set(unit.id, status)));
      }
    }
    await Promise.all(checks);
  }

  const mappings = [];
  // §66 diagnostics are attached only on the enabled path; the disabled/caps-0
  // path stays byte-identical to the legacy summary shape.
  const summary = { complete: 0, partial: 0, unsupported: 0, unavailable: 0, assignments: 0, gaps: 0, searchStats,
    ...(weekGapDiscovery.enabled ? { weekGapDiscovery } : {}),
    ...(relaxedSecondPass?.enabled ? { relaxedSecondPass } : {}),
    ...(assumeContext?.entries.length ? { assumeContext } : {}),
    ...(evidenceOracleDiag?.enabled ? { evidenceOracle: evidenceOracleDiag } : {}) };
  const sourceRegistry = new Map(); // bookId -> composed citation line
  const protectedCitationIds = new Set([...(options.protectedCitationIds ?? []), ...planRows.flatMap(row =>
    String(row[referencesField] ?? "").split("\n").map(extractCatalogLinkId).filter(Boolean))]);
  const assessed = new Map();

  for (const requirement of active) {
    const sources = new Map();
    const evidenceRecords = new Map();
    const assignments = [];
    const gaps = [];
    const retrievalStatus = { pathsCompleted: 0, truncated: false, unavailable: false };

    for (const topic of requirement.topics) {
      for (const component of topic.components) {
        if (topic.decompositionPending) {
          gaps.push({ componentId: component.id, phrase: component.phrase, status: "unavailable", reason: "ambiguous_topic" });
          continue;
        }
        const { supported, sawCandidate, sawUnavailable, sawInvalidDecision, budgetExhausted, budgetExhaustionReason, policyBlocked, shortlistTruncated, proposalStages, retrievalStatus: componentRetrieval } = componentResults.get(component);
        retrievalStatus.pathsCompleted += componentRetrieval.pathsCompleted;
        retrievalStatus.truncated ||= componentRetrieval.truncated;
        retrievalStatus.unavailable ||= componentRetrieval.unavailable;
        if (supported.length) {
          for (const support of supported) {
           const book = support.book;
           if (support.webSource) {
             const { record, renderedCitation } = support.webSource;
             sources.set(record.refId, { kind: "web", sourceId: record.refId, citationId: record.refId, title: record.title,
               identityFingerprint: webRecordFingerprint(record), role: "credited", campus: false,
               inBibliography: renderedBibliographyLines.includes(renderedCitation), record });
             sourceRegistry.set(record.refId, renderedCitation);
             evidenceRecords.set(support.evidenceRecord.evidenceId, support.evidenceRecord);
             assignments.push({ componentId: component.id, sourceId: record.refId, evidenceId: support.evidenceRecord.evidenceId,
               basis: "web_record", method: assignmentMethod(support.decision.method), quote: support.decision.quote });
             continue;
           }
          if (!sources.has(book.id)) {
            const canonical = composeCatalogCitation(book);
            const citation = (!independentWeeklySources && bibliographyLines.find(line => matchesFormattedCitation(line, { title: book.title, year: book.publishYear, citation: canonical }))) || humanizeReferenceEntries(canonical).trim();
            // One derivation everywhere: the id the rendered line carries
            // wins; duplicate-biblio books diverge from the first catalog id.
            const citationId = extractCatalogLinkId(citation) ?? catalogCitationId(book);
            sources.set(book.id, {
              sourceId: book.id,
              bookId: book.id,
              citationId,
              title: book.title,
              identityFingerprint: catalogSourceFingerprint(book),
              role: "credited",
              campus: isCampusBook(book),
              inBibliography: true, // Final selection establishes membership below.
            });
            sourceRegistry.set(book.id, citation);
          }
          if (!evidenceRecords.has(support.evidenceRecord.evidenceId)) {
            evidenceRecords.set(support.evidenceRecord.evidenceId, persistedEvidenceRecord(support.evidenceRecord));
          }
          assignments.push({
            componentId: component.id,
            sourceId: book.id,
            evidenceId: support.evidenceRecord.evidenceId,
            basis: persistedBasis(support.evidenceRecord.basis),
            method: assignmentMethod(support.decision.method),
            quote: support.decision.quote,
          });
          if (!assessed.has(book.id)) assessed.set(book.id, { book, edges: [] });
          assessed.get(book.id).edges.push({ rowIndex: requirement.rowIndex, componentId: component.id });
          }
          // v6 — a required unit with no supported record under component scope
          // is a named gap. The component keeps every assignment and citation;
          // only status/gaps/review metadata change.
          const unitStatuses = requiredUnitCoverage.get(component);
          for (const unit of topic.requiredUnits ?? []) {
            const unitStatus = unitStatuses?.get(unit.id);
            if (!unitStatus || unitStatus.status === "covered") continue;
            gaps.push({ componentId: component.id, unitId: unit.id, phrase: unit.text,
              status: unitStatus.status, reason: "requested_topic_uncited" });
          }
        } else {
          // Outcomes stay distinct (plan §E): assessed-and-refused is
          // unsupported; a provider/model failure or an absent candidate pool
          // is unavailable and proves nothing about the catalog. §136 keeps a
          // judge that returned a schema-invalid decision distinct from a real
          // outage (`judge_decision_invalid` vs `provider_unavailable`). The gap label
          // reads component-local state only — a sibling's failed path or
          // shortlist overflow never relabels this component. Budget
          // exhaustion names whether calls or time ran out; shortlist overflow
          // is bounded-but-healthy retrieval, distinct from truncated paths.
          // Catalog-assisted runs name the states that are NOT evidence about
          // the catalog: a proposal payload that never arrived, identifiers the
          // draft named that resolved to nothing this request kept, and a
          // component the draft proposed nothing for at all.
          const assistedGapReason = !catalogAssisted || proposalStages.size || sawCandidate ? null
            : annotationTransportMissing ? "annotation_transport_missing"
            : annotationTopicKeys(topic).some(key => declaredProposalKeys.has(key)) && !sawCandidate ? "proposed_source_unresolved"
            : assistedPoolEmpty ? null : "no_proposal";
          // §114 — a broad-sweep path truncation is a property of that path.
          // Once the shared rescue judge has actually assessed this week, the
          // honest verdict/no-support reason supersedes the path flag; a week
          // that was never searched or judged keeps its truncation label.
          const truncatedWithoutRescueJudgment = componentRetrieval.truncated && !rescueJudgedItems.has(component);
          const unavailable = sawUnavailable || budgetExhausted || !sawCandidate || componentRetrieval.unavailable || truncatedWithoutRescueJudgment || shortlistTruncated;
          gaps.push({
            componentId: component.id,
            phrase: component.phrase,
            status: unavailable ? "unavailable" : "unsupported",
            reason: policyBlocked ? "bibliography_constraint" : budgetExhausted ? `budget_exhausted_${budgetExhaustionReason ?? "unknown"}` : sawUnavailable ? (sawInvalidDecision ? "judge_decision_invalid" : "provider_unavailable") : componentRetrieval.unavailable ? "retrieval_unavailable" : truncatedWithoutRescueJudgment ? "search_truncated" : shortlistTruncated ? "shortlist_truncated" : assistedGapReason ?? (sawCandidate ? "no_supported_evidence" : "no_usable_candidates"),
          });
        }
      }
    }

    // Never truncate the selected union independently of its support edges.
    const selectedSources = [...sources.values()].sort((left, right) => {
      const campus = Number(right.campus) - Number(left.campus);
      if (campus !== 0) return campus;
      return left.sourceId < right.sourceId ? -1 : 1;
    });

     const renderedCitations = selectedSources.map(source => source.kind === "web" ? sourceRegistry.get(source.sourceId) :
       humanizeReferenceEntries(sourceRegistry.get(source.bookId) ?? source.title).trim());
    const cell = joinReferenceLines(renderedCitations);

    // Topic-level relationship requirements ("Compare TCP and UDP") are met
    // only when their components are covered — a relationship is never
    // satisfied by two unrelated definitions.
    const uncovered = gaps;
    const status = uncovered.length === 0
      ? "complete"
      : assignments.length === 0
        ? (gaps.some(gap => gap.status === "unavailable") ? "unavailable" : "unsupported")
        : "partial";
    const mapping = {
      contractVersion: CITATION_MAPPING_VERSION,
      sourceMembership,
      rowId: requirement.rowId,
      rowIndex: requirement.rowIndex,
      topicField,
      topicHash: requirement.topicHash,
      topicText: requirement.topicText,
      classification: requirement.classification,
      topics: requirement.topics.map(({ id, text, hash, components, relationship, purpose, purposeSource, requiredUnits }) => ({ id, text, hash, components,
        ...(requiredUnits?.length ? { requiredUnits } : {}),
        ...(purpose ? { purpose } : {}), ...(purposeSource ? { purposeSource } : {}), ...(relationship ? { relationship } : {}) })),
      sources: selectedSources,
      evidence: [...evidenceRecords.values()],
      assignments,
      gaps: uncovered,
      status,
      citationCellHash: citationCellHash(cell),
      renderedCitations,
      policyVersion: POLICY_VERSION,
      courseContextHash: courseSubject ? courseContextFingerprint(courseSubject) : null,
      retrievalStatus: {
        pathsCompleted: retrievalStatus.pathsCompleted,
        truncated: retrievalStatus.truncated,
        unavailable: retrievalStatus.unavailable,
      },
      ...(suitabilityByRow.get(requirement.rowId)?.size ? {
        suitableReadings: [...suitabilityByRow.get(requirement.rowId).values()]
          .filter(reading => !assignments.some(edge => edge.sourceId === reading.sourceId && edge.componentId === reading.componentId)),
      } : {}),
      ...(repairedRows.has(requirement.rowId) ? { repairRound: 1 } : {}),
    };
    if (options.citationPolicy) mapping.citationPolicy = options.citationPolicy;
    if (requirement.assessmentScope) mapping.assessmentScope = requirement.assessmentScope;
    mappings.push(mapping);
  }

  for (const book of generalBooks) {
    if (!generalReadings.has(book.id)) continue;
    assessed.set(book.id, { book, edges: [], generalReading: true });
    const canonical = composeCatalogCitation(book);
    sourceRegistry.set(book.id, (!independentWeeklySources && bibliographyLines.find(line => matchesFormattedCitation(line, { title: book.title, year: book.publishYear, citation: canonical }))) || humanizeReferenceEntries(canonical).trim());
  }
  const selection = selectCitationSources([...assessed.values()], { bibliographyLines, bibliographyBooks, bibliographyByLine: options.bibliographyByLine,
    rebuildBibliography: options.rebuildBibliography,
    writableLines: options.writableBibliographyLines, protectedCitationIds, allowAdditions: allowBibliographyAdditions,
    // §77 B: in a no-selection week add, `selectedBooks` is the model's own
    // proposal (Harris in the reproduced failure), not an instructor target.
    // The selector's required-target branch must include the books the evidence
    // gate actually SUPPORTED - including a deterministically discovered one -
    // while still honouring explicitly designated general readings (which live
    // in options.selectedBooks). An unsupported proposal is absent from
    // `assessed`, so naming it here cannot force an unevidenced citation.
    referenceLimit, requiredBookIds: noSelectionWeekAdd
      ? (() => {
          const ids = [...new Set([
            ...(options.selectedBooks ?? []).map(book => book.id),
            ...[...componentResults.values()].flatMap(item => item.supported.map(support => support.book?.id).filter(Boolean)),
          ])];
          return ids.length ? ids : null;
        })()
      : options.selectedBooks?.map(book => book.id) ?? null,
    maxAdditions: options.citationPolicy?.countMode === "add" ? options.citationPolicy.requestedCount : null,
    weekScope, maxSourcesPerWeek: MAX_SOURCES_PER_WEEK, weekRowCount });
  const refusals = selection.refusals ?? [];
  if (refusals.length) {
    const byReason = new Map();
    for (const refusal of refusals) byReason.set(refusal.reason, (byReason.get(refusal.reason) ?? 0) + 1);
    const detail = refusals.slice(0, 6).map(refusal => `${refusal.reason}: ${String(refusal.title).slice(0, 60)}`).join("; ");
    try { onEvent?.("citation_selection", `Final selection refused ${refusals.length} supported source(s) with uncovered edges (${[...byReason].map(([reason, count]) => `${reason} ${count}`).join(", ")}). Examples: ${detail}. Refusal is a capacity/identity constraint, not evidence the catalog lacks support.`); } catch (_) {}
  }
  for (const mapping of mappings) {
    mapping.sources = mapping.sources.filter(source => source.kind === "web" || selection.selected.has(source.bookId));
    for (const source of mapping.sources) source.inBibliography = !independentWeeklySources ||
      renderedBibliographyIds.has(source.citationId) || renderedBibliographyLines.includes(sourceRegistry.get(source.sourceId));
    mapping.assignments = mapping.assignments.filter(edge => mapping.sources.some(source => source.sourceId === edge.sourceId));
    mapping.evidence = mapping.evidence.filter(item => mapping.assignments.some(edge => edge.evidenceId === item.evidenceId));
    for (const book of generalBooks) {
      const general = generalReadings.get(book.id);
      if (!general || !selection.selected.has(book.id)) continue;
      mapping.sources.push({ sourceId: book.id, bookId: book.id, citationId: extractCatalogLinkId(sourceRegistry.get(book.id) ?? "") ?? catalogCitationId(book), title: book.title,
        identityFingerprint: catalogSourceFingerprint(book), role: "general_reading", campus: isCampusBook(book),
        inBibliography: !independentWeeklySources || renderedBibliographyIds.has(catalogCitationId(book)) || renderedBibliographyLines.includes(sourceRegistry.get(book.id)),
        generalReadingAssessment: general.assessment });
      mapping.evidence.push(general.evidence);
    }
    const assignedComponentIds = new Set(mapping.assignments.map(edge => edge.componentId));
    const survivingEvidenceIds = new Set(mapping.assignments.map(edge => edge.evidenceId));
    // v6 — selection can remove the last source of a component. A unit gap is
    // only valid on a covered component, so those unit gaps collapse back into
    // the ordinary whole-component gap below.
    mapping.gaps = mapping.gaps.filter(gap => !gap.unitId || assignedComponentIds.has(gap.componentId));
    for (const topic of mapping.topics) {
      for (const component of topic.components) {
        if (!assignedComponentIds.has(component.id)) continue;
        const coverage = requiredUnitCoverage.get(component);
        for (const unit of topic.requiredUnits ?? []) {
          const unitStatus = coverage?.get(unit.id);
          if (unitStatus?.status !== "covered" || survivingEvidenceIds.has(unitStatus.evidenceId)) continue;
          // The record that established this unit was refused by final
          // selection, so the remaining mapping no longer supports it. Keep the
          // honest gap instead of claiming complete coverage.
          if (mapping.gaps.some(gap => gap.componentId === component.id && gap.unitId === unit.id)) continue;
          mapping.gaps.push({ componentId: component.id, unitId: unit.id, phrase: unit.text,
            status: "unsupported", reason: "requested_topic_uncited" });
        }
      }
    }
    for (const topic of mapping.topics) {
      for (const component of topic.components) {
        if (assignedComponentIds.has(component.id)) continue;
        if (mapping.gaps.some(gap => gap.componentId === component.id && !gap.unitId)) continue;
        mapping.gaps.push({ componentId: component.id, phrase: component.phrase, status: "unavailable", reason: "bibliography_constraint" });
      }
    }
    mapping.status = rowStatusFromCoverage({ gaps: mapping.gaps, assignments: mapping.assignments });
    mapping.renderedCitations = mapping.sources.map(source => sourceRegistry.get(source.sourceId));
    const cell = joinReferenceLines(mapping.renderedCitations);
    mapping.citationCellHash = citationCellHash(cell);
    const validated = validateRowMapping(mapping);
    if (!validated.ok) throw new AppError(`Citation mapping failed validation: ${validated.error}. Regenerate the suggestion. Your saved content has not changed.`, 422);
    summary[mapping.status]++;
    summary.assignments += mapping.assignments.length;
    summary.gaps += mapping.gaps.length;
  }
  // This is the selected source registry. Bibliography-mode callers render its
  // changes; additional-reference callers retain it separately from that view.
  const { additions, removals } = selection;
  const updatedReferenceText = updateBibliographyText(referenceText, { remove: removals, add: additions });
  for (const mapping of mappings) planRows[mapping.rowIndex][referencesField] = joinReferenceLines(mapping.renderedCitations);
  // Web-scoped only: retained weekly lines can repeat across rows, and the
  // registry count must not treat the same verified line as a new citation.
  // Book-only runs keep the exact previous accounting.
  const mergedFinalLines = [...bibliographyLines.filter(line => !removals.includes(line)), ...additions];
  const finalLines = selectedWebSources.length ? [...new Set(mergedFinalLines)] : mergedFinalLines;
  const campusCount = finalLines.filter(line => extractCatalogLinkId(line)?.startsWith("b:")).length;
  const recentFloor = new Date().getFullYear() - REF_RECENCY_WINDOW_YEARS;
  const recentCount = finalLines.filter(line => Number(line.match(/\b(?:19|20)\d{2}\b/)?.[0]) >= recentFloor).length;
  // Count and limit must share a base: finalLines is the combined source
  // registry in week scope, so the limit is the same scaled allowance the
  // selector used (derived from the target section's week-row count). Comparing
  // it with a bibliography-only base is the false positive this guard reported.
  const totalLimit = effectiveCitationLimit({ referenceLimit, weekScope, weekRowCount });
  summary.policyGaps = [
    ...(finalLines.length > totalLimit ? ["total_limit_exceeded"] : []),
    ...(campusCount < KOHA_MIN_CITES ? ["campus_minimum_unmet_or_unresolved"] : []),
    ...(recentCount < REF_MIN_RECENT_ENTRIES ? ["recent_minimum_unmet_or_unresolved"] : []),
    ...(options.citationPolicy?.requestedCount && options.citationPolicy.countMode === "replace" && finalLines.length !== options.citationPolicy.requestedCount ? ["requested_count_unmet"] : []),
    // Web additions arrive through selectedWebSources, not the catalog
    // selection's `additions`. A complete web row must not raise a false
    // catalog shortfall; its own mapping/partial_fulfillment reports gaps.
    ...(selectedWebSources.length === 0 && options.citationPolicy?.requestedCount && options.citationPolicy.countMode === "add" && additions.length < options.citationPolicy.requestedCount ? ["requested_addition_count_unmet"] : []),
  ];
  if (summary.policyGaps.length) {
    try { onEvent?.("grounding_gap", `Bibliography constraints need review: ${summary.policyGaps.join(", ")}. No unrelated sources were added to fill a quota.`); } catch (_) {}
  }

  summary.catalogAssisted = catalogAssisted;
  summary.annotationTransport = catalogAssisted ? options.annotationTransport ?? "ok" : null;
  summary.suitableReadings = [...suitabilityByRow.values()]
    .reduce((count, readings) => count + [...readings.values()].filter(reading => reading.verdict === "suitable_reading").length, 0);
  summary.repairedRows = repairedRows.size;
  summary.assessmentBudget = assessmentRun.stats;
  signal?.throwIfAborted();
  // The assisted-path summary must not keep claiming "no per-component search"
  // once the §66 bounded fallback actually ran.
  const weekGapNote = weekGapDiscovery.enabled
    ? ` Bounded week-gap discovery (§66) added ${weekGapDiscovery.weeksAttempted} targeted week search(es) for still-empty weeks, replayed through the same reviewer.`
    : "";
  try { onEvent?.("citation_reuse", catalogAssisted
    ? annotationTransportMissing
      // Named out loud, because a silent zero here reads as "the catalog had
      // nothing" instead of "this request never got the draft's proposals".
      ? `The block draft's source proposals did not survive its response (${options.annotationTransport}), so no source/exercise pair was reviewed and no replacement was issued. Components still short of coverage report 'annotation_transport_missing', which is an integration gap in this run — not an empty catalog.`
      : `Reviewed ${searchStats.proposedCandidates} proposed source/exercise pair(s) from ${searchStats.proposedItems} content item(s) in the draft's own catalog lookups (${searchStats.proposedComponents} component(s) supported; ${searchStats.namedExcludedNoEvidence} item(s) named a record with no judgeable evidence), then assessed one fixed replacement record for each of ${searchStats.replacementItems} short content item(s) - ${searchStats.replacementRecords} distinct record(s), ${searchStats.repairCandidates} pair(s), ${searchStats.repairComponents} component(s) supported. No second candidate, no pool sweep and no per-component catalog search in this pass; every attempt shares the request's existing assessment allowance.${weekGapNote}`
    : `Tried ${searchStats.retainedCandidates} retained and ${searchStats.sharedCandidates} post-block shared candidate/component pair(s); ${searchStats.retainedComponents} and ${searchStats.sharedComponents} component(s) supported respectively. Shared block searches: ${searchStats.blockQueries}. Attempts may reuse a decision or remain unassessed when the budget ends.`); } catch (_) {}
  if (weekGapDiscovery.enabled) {
    try { onEvent?.("citation_reuse", `Week-gap targeted discovery (§66, bounded): ${weekGapDiscovery.weeksAttempted} still-empty week(s) searched, ${weekGapDiscovery.candidatesAdded} top-ranked candidate(s) replayed through the existing reviewer in ${weekGapDiscovery.elapsedMs}ms; ${weekGapDiscovery.timeouts} timeout(s)${weekGapDiscovery.skippedReason ? `; stopped: ${weekGapDiscovery.skippedReason}` : ""}. No prompt, policy or grading rule changed.`); } catch (_) {}
    // §68 — terminal summary event carries the SAME structured week detail as
    // the proposal metadata. The controller persists this on the job so a run
    // that fails after planning (no proposal) still exposes staged vs judged.
    // Emitted only on the enabled path; the kill switch stays byte-identical.
    try { onEvent?.("week_gap_diagnostics", weekGapDiscovery); } catch (_) {}
  }
  if (relaxedSecondPass?.enabled) {
    try { onEvent?.("citation_reuse", `Adaptive relaxed second pass (§113): ${relaxedSecondPass.weeksAttempted} still-empty week(s) given one deeper/lower-floor discovery, ${relaxedSecondPass.candidatesAdded} additional judgeable candidate(s) replayed through the same reviewer in ${relaxedSecondPass.elapsedMs}ms${relaxedSecondPass.skippedReason ? `; stopped: ${relaxedSecondPass.skippedReason}` : ""}. No judge criterion, cap or verdict class changed.`); } catch (_) {}
  }
  if (assumeContext?.entries.length) {
    try { onEvent?.("citation_reuse", `Assumed-context term claims (§115, env-gated): ${assumeContext.weeksAttempted} still-empty week(s), ${assumeContext.candidatesAccepted} source(s) accepted by distinctive-term claim WITHOUT the §112 evidence judge; every one is marked assumed_context in the proposal diagnostics.`); } catch (_) {}
  }
  try { onEvent?.("citation_timing", `Discovery batches: ${searchStats.discoveryWallMs}ms wall time; assessment model calls: ${assessmentRun.stats.modelDurationMs ?? 0}ms cumulative request time, peak ${assessmentRun.stats.peakInFlight ?? 0} in flight. Discovery and assessment may overlap; assessment includes all citation model calls in the request.` +
    ` Discovery requests: ${searchStats.pathMetrics.requests} summing ${searchStats.pathMetrics.totalMs}ms path time (${Object.entries(searchStats.pathMetrics.pathMs).map(([path, ms]) => `${path} ${ms}ms`).join(", ") || "no path metrics"}); ${searchStats.pathMetrics.candidates} candidates, ${searchStats.pathMetrics.chunkOnlyCandidates} from chunks only (${searchStats.pathMetrics.chunkOnlyWithChunks} with retained chunks).`); } catch (_) {}
  try { onEvent?.("citation_plan", `Component-level citation planning: ${summary.complete} complete, ${summary.partial} partial, ${summary.unsupported} without support, ${summary.gaps} uncovered component(s). Searches: ${searchStats.campusQueries} campus, ${searchStats.backupQueries} backup; ${searchStats.evidencePairs} evidence pair(s). Assessment calls: ${assessmentRun.stats.calls}/${assessmentRun.stats.maxCalls}; elapsed ${Math.round(assessmentRun.stats.elapsedMs / 1000)}s/${assessmentRun.stats.maxDurationMs / 1000}s${assessmentRun.stats.exhausted ? `; budget exhausted (${assessmentRun.stats.exhaustionReason})` : ""}.`); } catch (_) {}
  return { mappings, referenceText: independentWeeklySources ? options.renderedReferenceText ?? referenceText : updatedReferenceText,
    sourceRegistryText: updatedReferenceText, additions: independentWeeklySources ? [] : additions,
    removals: independentWeeklySources ? [] : removals,
    selectedBooks: [...selection.selected.values()].map(candidate => candidate.book), summary,
    // §74 — carried to the zero-match/group metadata builder. Kept OFF the
    // summary so the week-gap kill switch stays byte-identical to legacy.
    ...(gateDiagnostics.length ? { gateDiagnostics } : {}) };
}

module.exports = { planWeeklyCitations, POLICY_VERSION, MAX_SELECTED_BOOKS, CANDIDATE_SHORTLIST_SIZE, CANDIDATE_JUDGE_POOL_SIZE, selectExcerptRecords,
  RELAXED_SECOND_PASS_MIN_SIMILARITY, RELAXED_SECOND_PASS_POOL_DEPTH, RELAXED_SECOND_PASS_MAX_WEEKS,
  RELAXED_COMPOUND_MAX_UNITS };
