/**
 * Book-lookup module constants.
 * Centralised configuration for route paths, tool names, cache settings, and limits.
 */

const BOOK_LOOKUP_ROUTE = "/book-lookup";
const LOOKUP_BOOK_TOOL_NAME = "lookup_book";
const DEFAULT_MAX_RESULTS = 5;
const MAX_MAX_RESULTS = 10;
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const CACHE_MAX_ENTRIES = 500;

module.exports = {
  BOOK_LOOKUP_ROUTE,
  LOOKUP_BOOK_TOOL_NAME,
  DEFAULT_MAX_RESULTS,
  MAX_MAX_RESULTS,
  CACHE_TTL_MS,
  CACHE_MAX_ENTRIES,
};