"use strict";

const DEFAULT_MAX_RESULTS = 8;
const MAX_MAX_RESULTS = 25;
const CACHE_TTL_MS = 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;
const DEFAULT_EMBEDDING_MODEL = "Xenova/all-MiniLM-L6-v2";
const EMBEDDING_DIMENSIONS = 384;
const RRF_K = 60;

const FETCH_TIMEOUT_MS = 15000;
const MAX_PDF_SIZE_MB = 50;
const MAX_PAGES = 200;
const MAX_HTML_SIZE_MB = 10;
const BOT_CHALLENGE_MIN_SIZE = 5000;
const NAV_TIMEOUT_MS = 20000;

const CHUNK_SIZE = 1000;
const CHUNK_OVERLAP = 200;
const CHUNK_SEPARATOR = " ";

const LEADING_ARTICLE_RE = /^(the|a|an)\s+/i;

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
  EMBEDDING_DIMENSIONS,
  RRF_K,
  FETCH_TIMEOUT_MS,
  MAX_PDF_SIZE_MB,
  MAX_PAGES,
  MAX_HTML_SIZE_MB,
  BOT_CHALLENGE_MIN_SIZE,
  NAV_TIMEOUT_MS,
  CHUNK_SIZE,
  CHUNK_OVERLAP,
  CHUNK_SEPARATOR,
  LEADING_ARTICLE_RE,
  WALLED_HOSTS,
  DESCRIPTION_FIRST_MIN_CHARS,
  KOHA_DESCRIPTION_MIN_CHARS,
};
