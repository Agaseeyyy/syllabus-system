"use strict";

const DEFAULT_MAX_RESULTS = 8;
const MAX_MAX_RESULTS = 25;
const CACHE_TTL_MS = 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;
const DEFAULT_EMBEDDING_MODEL = "Xenova/all-MiniLM-L6-v2";
const RRF_K = 60;

const FETCH_TIMEOUT_MS = 15000;

// Rag extraction limits (extractTextFast in lib/rag.js). Kept separate from
// scraper limits — the fast path trades precision for speed. HTML limit is
// in JS string length units (UTF-16 code units), matching html.length; the
// PDF limit is in bytes, matching buffer.length.
const RAG_MAX_HTML_CHARS = 10 * 1024 * 1024;
const RAG_MAX_PDF_BYTES = 50 * 1024 * 1024;
const RAG_MAX_PDF_PAGES = 200;

const CHUNK_SIZE = 1000;
const CHUNK_OVERLAP = 200;
const CHUNK_SEPARATOR = " ";

const LEADING_ARTICLE_RE = /^(the|a|an)\s+/i;

// Books-tab search fails CLOSED. Calibrated on a 29,870-book clone with a
// 16-query similarity battery (see test-records/search-analysis/results.json):
// garbage top-1 similarities span 0.3106–0.4428 while the weakest genuine
// query ("pagpapatupad ng web system") reached 0.5185 — a clean 0.0757 gap.
// Reject the whole query when its top vector similarity falls below 0.47;
// keep only results at/above 0.35 (the floor that removed garbage tail rows
// without dropping the weakest real query's retained titles).
const SEARCH_QUERY_MIN_TOP_SIMILARITY = 0.47;
const SEARCH_RESULT_MIN_SIMILARITY = 0.35;

// Hosts behind unsolvable bot walls (Cloudflare/Akamai managed challenges).
// Verified 2026-09-03: direct fetch 403s and headless browsers stall here,
// so content extraction skips them instead of burning 30-60s per URL.
const WALLED_HOSTS = [
  "dl.acm.org",
  "onlinelibrary.wiley.com",
  "ieeexplore.ieee.org",
  "jstor.org",
];

// Stored descriptions at/above this length chunk directly without fetching
// source URLs first (avoids slow, usually-walled publisher fetches).
const DESCRIPTION_FIRST_MIN_CHARS = 500;

// KOHA (CSPC_LIBRARY) catalog records: MARC TOC/subjects/summaries are short
// but dense — the library audit's RAG-usable threshold (≥50 chars, 99.5% of
// records) is the right floor for them.
const KOHA_DESCRIPTION_MIN_CHARS = 50;

module.exports = {
  DEFAULT_MAX_RESULTS,
  MAX_MAX_RESULTS,
  CACHE_TTL_MS,
  CACHE_MAX_ENTRIES,
  DEFAULT_EMBEDDING_MODEL,
  RRF_K,
  FETCH_TIMEOUT_MS,
  RAG_MAX_HTML_CHARS,
  RAG_MAX_PDF_BYTES,
  RAG_MAX_PDF_PAGES,
  CHUNK_SIZE,
  CHUNK_OVERLAP,
  CHUNK_SEPARATOR,
  LEADING_ARTICLE_RE,
  SEARCH_QUERY_MIN_TOP_SIMILARITY,
  SEARCH_RESULT_MIN_SIMILARITY,
  WALLED_HOSTS,
  DESCRIPTION_FIRST_MIN_CHARS,
  KOHA_DESCRIPTION_MIN_CHARS,
};
