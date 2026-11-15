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

module.exports = {
  KOHA_TAG,
  CATALOG_SOURCE_TAGS,
  KOHA_MIN_CITES,
  SUPP_MAX_CITES,
  REFERENCE_TOTAL_ENTRIES,
  REF_MIN_RECENT_ENTRIES,
  REF_RECENCY_WINDOW_YEARS,
  REF_RECENCY_SIMILARITY_BONUS,
  TOPIC_MATCH_LIMIT,
  TOPIC_DESCRIPTION_LIMIT,
  TOPIC_SEARCH_CONCURRENCY,
  TOPIC_MATCH_MIN_SIMILARITY,
};
