const crypto = require("crypto");
const { z } = require("zod");
const { AppError } = require("../../../utils/app-error.utils");
const { prisma } = require("../../../config/db");
const {
  DEFAULT_MAX_RESULTS,
  MAX_MAX_RESULTS,
  CACHE_TTL_MS,
  CACHE_MAX_ENTRIES,
  RRF_K,
} = require("../utils/constants");
const { embedOne } = require("./embedding.service");
const {
  findBooksByVectorSimilarity,
} = require("../repositories/embedding.repository");


class LruCache {

  constructor(maxEntries, ttlMs) {
    this.max = maxEntries;
    this.ttl = ttlMs;

    this._map = new Map();
  }


  get(key) {
    const entry = this._map.get(key);
    if (!entry) return undefined;

    if (Date.now() > entry.expiresAt) {
      this._map.delete(key);
      return undefined;
    }


    this._map.delete(key);
    this._map.set(key, entry);
    return entry.value;
  }


  set(key, value, ttlMs) {
    if (this._map.size >= this.max) {

      const oldest = this._map.keys().next();
      if (!oldest.done) {
        this._map.delete(oldest.value);
      }
    }

    const expiresAt = Date.now() + (ttlMs ?? this.ttl);
    this._map.set(key, { value, expiresAt });
  }


  get size() {
    return this._map.size;
  }


  clear() {
    this._map.clear();
  }
}


const cache = new LruCache(CACHE_MAX_ENTRIES, CACHE_TTL_MS);


const LEADING_ARTICLE_RE = /^(the|a|an)\s+/i;


function normalizeQuery(query) {
  return query
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(LEADING_ARTICLE_RE, "");
}


async function searchBooks({ query, limit = DEFAULT_MAX_RESULTS, useVector = true }) {
  const inputSchema = z.object({
    query: z.string().min(1, "query must not be empty"),
    limit: z
      .number()
      .int()
      .min(1, "limit must be >= 1")
      .max(MAX_MAX_RESULTS, `limit must be <= ${MAX_MAX_RESULTS}`)
      .optional()
      .default(DEFAULT_MAX_RESULTS),
    useVector: z.boolean().optional().default(true),
  });

  const { query: rawQuery, limit: rawLimit, useVector: rawUseVector } =
    inputSchema.parse({ query, limit, useVector });

  const normalized = normalizeQuery(rawQuery);
  const capped = Math.min(rawLimit, MAX_MAX_RESULTS);


  const cacheKey = rawUseVector ? normalized : `${normalized}:kw-only`;
  const cached = cache.get(cacheKey);
  if (cached !== undefined) {
    return cached.slice(0, capped);
  }

  let results;
  if (!rawUseVector) {
    results = await queryDatabase(rawQuery, capped);
  } else {
    results = await hybridSearch(rawQuery, capped);
  }

  cache.set(cacheKey, results);
  return results.slice(0, capped);
}


async function queryDatabase(query, limit) {
  const books = await prisma.book.findMany({
    where: {
      OR: [
        { title: { contains: query, mode: "insensitive" } },
        { authors: { some: { name: { contains: query, mode: "insensitive" } } } },
      ],
    },
    include: { authors: true },
    take: MAX_MAX_RESULTS,
  });

  const queryLower = query.toLowerCase().trim();
  books.sort((a, b) => {
    const aTitle = (a.title ?? "").toLowerCase();
    const bTitle = (b.title ?? "").toLowerCase();

    const aExact = aTitle === queryLower;
    const bExact = bTitle === queryLower;
    if (aExact && !bExact) return -1;
    if (!aExact && bExact) return 1;

    const aStarts = aTitle.startsWith(queryLower);
    const bStarts = bTitle.startsWith(queryLower);
    if (aStarts && !bStarts) return -1;
    if (!aStarts && bStarts) return 1;

    const aYear = a.publishYear ?? 0;
    const bYear = b.publishYear ?? 0;
    return bYear - aYear;
  });

  return books.map(formatBookForTool).slice(0, limit);
}


async function vectorSearch(query, limit) {
  const queryVector = await embedOne(query);
  return findBooksByVectorSimilarity(queryVector, { limit });
}


async function hybridSearch(query, limit) {

  const fetchLimit = Math.min(limit * 3, MAX_MAX_RESULTS);

  const [kwResults, vecResults] = await Promise.all([
    queryDatabase(query, fetchLimit).catch(() => []),
    vectorSearch(query, fetchLimit).catch(() => []),
  ]);


  if (kwResults.length === 0 && vecResults.length === 0) return [];
  if (kwResults.length === 0) return vecResults.slice(0, limit);
  if (vecResults.length === 0) return kwResults.slice(0, limit);


  const kwRankMap = new Map();
  kwResults.forEach((book, i) => {
    const key = book.isbn13 || book.title;
    kwRankMap.set(key, i + 1);
  });

  const vecRankMap = new Map();
  vecResults.forEach((row, i) => {
    const key = row.isbn13 || row.title;
    vecRankMap.set(key, i + 1);
  });


  const allBooksById = new Map();
  for (const book of kwResults) {
    const key = book.isbn13 || book.title;
    allBooksById.set(key, book);
  }


  const onlyInVec = vecResults.filter((r) => {
    const key = r.isbn13 || r.title;
    return !allBooksById.has(key);
  });

  if (onlyInVec.length > 0) {
    const vecBookIds = onlyInVec.map((r) => r.id);
    const fullBooks = await prisma.book.findMany({
      where: { id: { in: vecBookIds } },
      include: { authors: true },
    });
    for (const book of fullBooks) {
      const formatted = formatBookForTool(book);
      const key = formatted.isbn13 || formatted.title;
      allBooksById.set(key, formatted);
    }
  }


  const scored = [];
  for (const [key, book] of allBooksById) {
    const kwRank = kwRankMap.get(key);
    const vecRank = vecRankMap.get(key);

    let rrfScore = 0;
    if (kwRank != null) rrfScore += 1 / (RRF_K + kwRank);
    if (vecRank != null) rrfScore += 1 / (RRF_K + vecRank);

    scored.push({ book, rrfScore });
  }


  scored.sort((a, b) => b.rrfScore - a.rrfScore);
  return scored.slice(0, limit).map((s) => s.book);
}


async function queryDatabase(query, limit) {

  const books = await prisma.book.findMany({
    where: {
      OR: [
        { title: { contains: query, mode: "insensitive" } },
        { authors: { some: { name: { contains: query, mode: "insensitive" } } } },
      ],
    },
    include: { authors: true },
    take: MAX_MAX_RESULTS,
  });


  const queryLower = query.toLowerCase().trim();
  books.sort((a, b) => {
    const aTitle = (a.title ?? "").toLowerCase();
    const bTitle = (b.title ?? "").toLowerCase();


    const aExact = aTitle === queryLower;
    const bExact = bTitle === queryLower;

    if (aExact && !bExact) return -1;
    if (!aExact && bExact) return 1;


    const aStarts = aTitle.startsWith(queryLower);
    const bStarts = bTitle.startsWith(queryLower);
    if (aStarts && !bStarts) return -1;
    if (!aStarts && bStarts) return 1;


    const aYear = a.publishYear ?? 0;
    const bYear = b.publishYear ?? 0;
    return bYear - aYear;
  });

  return books.map(formatBookForTool).slice(0, limit);
}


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
  queryDatabase,
  vectorSearch,
  hybridSearch,

  LruCache,
};
