"use strict";

/**
 * Book-lookup service — in-process book search, cache, and result serialization.
 *
 * Uses a homegrown LRU cache (no external dependencies) to cache serialized results
 * keyed by normalized query string.
 */

const { z } = require("zod");
const { AppError } = require("../../utils/app-error.utils");
const { prisma } = require("../../config/db");
const {
  DEFAULT_MAX_RESULTS,
  MAX_MAX_RESULTS,
  CACHE_TTL_MS,
  CACHE_MAX_ENTRIES,
} = require("./bookLookup.constants");

// ---------------------------------------------------------------------------
// Homegrown LRU cache — simple, dependency-free, max 500 entries, TTL 1 h
// ---------------------------------------------------------------------------

class LruCache {
  /**
   * @param {number} maxEntries
   * @param {number} ttlMs — default entry time-to-live in milliseconds
   */
  constructor(maxEntries, ttlMs) {
    this.max = maxEntries;
    this.ttl = ttlMs;
    /** @type {Map<string, {value: *, expiresAt: number}>} */
    this._map = new Map();
  }

  /**
   * Retrieves a cached value by key. Returns `undefined` if expired or missing.
   * Implements LRU by re-inserting on access.
   * @param {string} key
   * @returns {* | undefined}
   */
  get(key) {
    const entry = this._map.get(key);
    if (!entry) return undefined;

    if (Date.now() > entry.expiresAt) {
      this._map.delete(key);
      return undefined;
    }

    // Move to back to approximate LRU
    this._map.delete(key);
    this._map.set(key, entry);
    return entry.value;
  }

  /**
   * Sets a value in the cache. Evicts oldest entries when full.
   * @param {string} key
   * @param {*} value
   * @param {number} [ttlMs] — optional per-entry TTL, falls back to instance default
   */
  set(key, value, ttlMs) {
    if (this._map.size >= this.max) {
      // Evict LRU (first entry)
      const oldest = this._map.keys().next();
      if (!oldest.done) {
        this._map.delete(oldest.value);
      }
    }

    const expiresAt = Date.now() + (ttlMs ?? this.ttl);
    this._map.set(key, { value, expiresAt });
  }

  /**
   * @returns {number} current number of cached entries
   */
  get size() {
    return this._map.size;
  }

  /**
   * Clears all entries.
   */
  clear() {
    this._map.clear();
  }
}

// Singleton cache instance
const cache = new LruCache(CACHE_MAX_ENTRIES, CACHE_TTL_MS);

// ---------------------------------------------------------------------------
// Query normalization
// ---------------------------------------------------------------------------

/** Leading English articles regex */
const LEADING_ARTICLE_RE = /^(the|a|an)\s+/i;

/**
 * Lowercases, trims, collapses whitespace, and removes leading English articles
 * (the, a, an) from the query.
 * @param {string} query
 * @returns {string}
 */
function normalizeQuery(query) {
  return query
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(LEADING_ARTICLE_RE, "");
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

/**
 * Search books by keyword (title or author name) with `contains` mode `insensitive`.
 * Results are cached by normalized query.
 *
 * @param {Object} opts
 * @param {string}  opts.query   — search query
 * @param {number}  [opts.limit] — max results (default: DEFAULT_MAX_RESULTS)
 * @returns {Promise<Array<{title: string, authors: string[], year: number|null, publisher: string|null, isbn13: string|null}>>}
 */
async function searchBooks({ query, limit = DEFAULT_MAX_RESULTS }) {
  // Validate inputs with Zod (defense in depth — controller also validates)
  const inputSchema = z.object({
    query: z.string().min(1, "query must not be empty"),
    limit: z
      .number()
      .int()
      .min(1, "limit must be >= 1")
      .max(MAX_MAX_RESULTS, `limit must be <= ${MAX_MAX_RESULTS}`)
      .optional()
      .default(DEFAULT_MAX_RESULTS),
  });

  const { query: rawQuery, limit: rawLimit } = inputSchema.parse({ query, limit });

  const normalized = normalizeQuery(rawQuery);
  const capped = Math.min(rawLimit, MAX_MAX_RESULTS);

  // Check cache
  const cached = cache.get(normalized);
  if (cached !== undefined) {
    return cached.slice(0, capped);
  }

  const results = await queryDatabase(rawQuery, capped);

  // Cache full serialized result
  cache.set(normalized, results);

  return results.slice(0, capped);
}

/**
 * @param {string} query
 * @param {number} limit
 * @returns {Promise<Array>}
 */
async function queryDatabase(query, limit) {
  // Use `contains` (case-insensitive) on title AND author name
  const books = await prisma.book.findMany({
    where: {
      OR: [
        { title: { contains: query, mode: "insensitive" } },
        { authors: { some: { name: { contains: query, mode: "insensitive" } } } },
      ],
    },
    include: { authors: true },
    take: MAX_MAX_RESULTS, // fetch slightly more than needed for sorting precision
  });

  // Sort: exact title match first (case-insensitive), then year desc
  const queryLower = query.toLowerCase().trim();
  books.sort((a, b) => {
    const aTitle = (a.title ?? "").toLowerCase();
    const bTitle = (b.title ?? "").toLowerCase();

    // Exact match (full title equals query) — highest priority
    const aExact = aTitle === queryLower;
    const bExact = bTitle === queryLower;

    if (aExact && !bExact) return -1;
    if (!aExact && bExact) return 1;

    // Contains exact (title starts with query) — second
    const aStarts = aTitle.startsWith(queryLower);
    const bStarts = bTitle.startsWith(queryLower);
    if (aStarts && !bStarts) return -1;
    if (!aStarts && bStarts) return 1;

    // Then year desc
    const aYear = a.publishYear ?? 0;
    const bYear = b.publishYear ?? 0;
    return bYear - aYear;
  });

  return books.map(formatBookForTool).slice(0, limit);
}

// ---------------------------------------------------------------------------
// getBookById
// ---------------------------------------------------------------------------

/**
 * Fetch a single book by ID. Throws AppError 404 if not found.
 * @param {string} id
 * @returns {Promise<Object>}
 */
async function getBookById(id) {
  const zId = z.string().min(1, "id must not be empty");
  const safeId = zId.parse(id);

  const book = await prisma.book.findUnique({
    where: { id: safeId },
    include: { authors: true },
  });

  if (!book) {
    throw new AppError("Book not found", 404);
  }

  return formatBookForTool(book);
}

// ---------------------------------------------------------------------------
// Serialisation — compact view for AI/LLM tool results
// ---------------------------------------------------------------------------

/**
 * Formats a Prisma Book record (with authors) into a compact result object.
 * Does NOT expose `rawData`, `id`, `sourceTags`, `sourceUrls`, or `lastSyncedAt`.
 *
 * @param {import("@prisma/client").Book & { authors: import("@prisma/client").Author[] }} book
 * @returns {{ title: string, authors: string[], year: number|null, publisher: string|null, isbn13: string|null }}
 */
function formatBookForTool(book) {
  return {
    title: book.title,
    authors: (book.authors ?? []).map((a) => a.name),
    year: book.publishYear ?? null,
    publisher: book.publisher ?? null,
    isbn13: book.isbn13 ?? null,
  };
}

module.exports = {
  searchBooks,
  getBookById,
  normalizeQuery,
  formatBookForTool,
  // Expose for testing
  LruCache,
};