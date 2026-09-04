"use strict";

// CSPC KOHA catalog policy: cited references must be majority campus-library
// holdings, with a small supplementary allowance for topics KOHA lacks.
// Shared policy — the same thresholds drive the AI prompt, output
// verification, and deterministic repair, so they must never diverge.
const KOHA_TAG = "CSPC_LIBRARY";
const KOHA_MIN_CITES = 10;
const SUPP_MAX_CITES = 5;
const REFERENCE_TOTAL_ENTRIES = 15;

// Top-matching KOHA books to suggest per uncovered topic in retry feedback.
const TOPIC_MATCH_LIMIT = 5;
const TOPIC_MATCH_MIN_SIMILARITY = 0.3;

module.exports = {
  KOHA_TAG,
  KOHA_MIN_CITES,
  SUPP_MAX_CITES,
  REFERENCE_TOTAL_ENTRIES,
  TOPIC_MATCH_LIMIT,
  TOPIC_MATCH_MIN_SIMILARITY,
};
