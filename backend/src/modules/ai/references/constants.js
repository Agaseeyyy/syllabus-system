"use strict";

// CSPC KOHA catalog policy: cited references must be majority campus-library
// holdings, with a small supplementary allowance for topics KOHA lacks.
// The campus minimum is 6; supplementary citations stay capped at 5, and the
// full list stays capped at 15. Shared policy — the same thresholds drive the
// AI prompt, output verification, and deterministic repair, so they must
// never diverge.
const KOHA_TAG = "CSPC_LIBRARY";
const CATALOG_SOURCE_TAGS = [KOHA_TAG, "OPEN_ALEX", "OAPEN"];
const KOHA_MIN_CITES = 6;
const SUPP_MAX_CITES = 5;
const REFERENCE_TOTAL_ENTRIES = 15;

// Week scope keeps up to this many verified sources per week (the real BSCS
// syllabi cite 2-4 references inside one week's cell), so a whole term's total
// allowance scales with the number of week rows in the target section. Shared
// by the planner's per-week fan-out and the selector's effective total cap so
// the two can never drift apart.
const MAX_SOURCES_PER_WEEK = 3;
// Floor for week-scope total citations when the plan is shorter than
// MAX_SOURCES_PER_WEEK rows; every real plan has at least 10 weeks.
const WEEK_SCOPE_BASE_CITATION_LIMIT = 30;

// Institutional recency rule: a panel must be able to count this many cited
// books published inside the window. Undated entries can never satisfy it.
const REF_MIN_RECENT_ENTRIES = 5;
const REF_RECENCY_WINDOW_YEARS = 5;

// Retrieval ordering uses a recency bonus, not a hard year-sort: a book inside
// the window gets this similarity lift so recent titles rise among near-tied
// matches, but never enough for a weakly-relevant recent book to outrank a
// strongly-relevant older one. The >=5 recent rule is enforced separately by
// reference-verification, so ordering must not bury the best topical matches.
const REF_RECENCY_SIMILARITY_BONUS = 0.05;

// Top-matching KOHA books to suggest per uncovered topic in retry feedback.
const TOPIC_MATCH_LIMIT = 5;
const TOPIC_DESCRIPTION_LIMIT = 10;
const TOPIC_SEARCH_CONCURRENCY = 4;
const TOPIC_MATCH_MIN_SIMILARITY = 0.3;

// §117 — judge-time oracle evidence basis names. They are data labels only:
// the planner's BASIS_RANK, admissibleEvidence and the §112 judge are unchanged.
const ORACLE_BASIS = Object.freeze({
  ZENODO_TOC: "oracle_oa_toc",
  OL_SNIPPET: "oracle_ocr_snippet",
  GOOGLE_SNIPPET: "oracle_google_snippet",
  PUBLISHER_TOC: "oracle_publisher_toc",
});

module.exports = {
  ORACLE_BASIS,
  KOHA_TAG,
  CATALOG_SOURCE_TAGS,
  KOHA_MIN_CITES,
  SUPP_MAX_CITES,
  REFERENCE_TOTAL_ENTRIES,
  MAX_SOURCES_PER_WEEK,
  WEEK_SCOPE_BASE_CITATION_LIMIT,
  REF_MIN_RECENT_ENTRIES,
  REF_RECENCY_WINDOW_YEARS,
  REF_RECENCY_SIMILARITY_BONUS,
  TOPIC_MATCH_LIMIT,
  TOPIC_DESCRIPTION_LIMIT,
  TOPIC_SEARCH_CONCURRENCY,
  TOPIC_MATCH_MIN_SIMILARITY,
};
