const { z } = require("zod");
const { AppError } = require("../../shared/utils/AppError");
const { prisma } = require("../../shared/lib/db");
const {
  DEFAULT_MAX_RESULTS,
  MAX_MAX_RESULTS,
  CACHE_TTL_MS,
  CACHE_MAX_ENTRIES,
  RRF_K,
  LEADING_ARTICLE_RE,
  SEARCH_QUERY_MIN_TOP_SIMILARITY,
  SEARCH_RESULT_MIN_SIMILARITY,
} = require("./utils/constants");
const { embedOne } = require("./lib/embedding.model");
const {
  findBooksByVectorSimilarity,
} = require("./embedding.repository");
const {
  composeCatalogCitation,
  tableOfContentsPreview,
  sourceTagsOf,
} = require("./utils/citation-format");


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


function normalizeQuery(query) {
  return query
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(LEADING_ARTICLE_RE, "");
}


async function searchBooks({ query, limit = DEFAULT_MAX_RESULTS, useVector = true, sourceTags = null }) {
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
  // An empty filter means every source; a non-empty one restricts the result
  // to records held by any of those catalogs.
  const filterTags = Array.isArray(sourceTags) && sourceTags.length ? [...new Set(sourceTags)] : null;
  const matchesFilter = (book) => !filterTags || filterTags.some((tag) => book.sourceTags?.includes(tag));

  const cacheKey = `${rawUseVector ? normalized : `${normalized}:kw-only`}${filterTags ? `|${[...filterTags].sort().join(",")}` : ""}`;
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

  // Filtering after ranking can return fewer than `limit`; that is the honest
  // answer to "only this catalog", not a reason to pad with other sources.
  if (filterTags) results = results.filter(matchesFilter);

  cache.set(cacheKey, results);
  return results.slice(0, capped);
}


async function vectorSearch(query, limit) {
  const queryVector = await embedOne(query);
  // Explicit per-result floor: the shared repository default (0.25, inherited
  // by the citation pipeline) is intentionally left untouched.
  return findBooksByVectorSimilarity(queryVector, { limit, minSimilarity: SEARCH_RESULT_MIN_SIMILARITY });
}


async function fetchAndFormatFullBooks(vecResults) {
  const ids = vecResults.map((r) => r.id);
  const fullBooks = await prisma.book.findMany({
    where: { id: { in: ids } },
    include: { authors: true },
  });
  const orderMap = new Map(ids.map((id, index) => [id, index]));
  fullBooks.sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));
  return fullBooks.map(formatBookForSearch);
}


async function hybridSearch(query, limit) {

  const fetchLimit = Math.min(limit * 3, MAX_MAX_RESULTS);

  const [kwResults, vecResults] = await Promise.all([
    queryDatabase(query, fetchLimit).catch(() => []),
    vectorSearch(query, fetchLimit).catch(() => []),
  ]);

  // Query-level relevance gate. A garbage query can still clear the per-result
  // floor with a few 0.26–0.44 tail similarities, so an absolute floor alone
  // fails OPEN. The top-1 similarity cleanly separates genuine queries
  // (weakest 0.5185) from garbage (ceiling 0.4428); reject the entire query
  // when it falls below the gate so neither vector nor keyword results leak.
  const topSimilarity = vecResults.length
    ? Math.max(...vecResults.map((row) => row.similarity))
    : 0;
  if (topSimilarity < SEARCH_QUERY_MIN_TOP_SIMILARITY) {
    console.debug(
      `[book-lookup] search relevance gate rejected query: query=${JSON.stringify(query)} topSimilarity=${topSimilarity} gate=${SEARCH_QUERY_MIN_TOP_SIMILARITY}`,
    );
    return [];
  }

  if (kwResults.length === 0 && vecResults.length === 0) return [];
  if (kwResults.length === 0) {
    const sliced = vecResults.slice(0, limit);
    return fetchAndFormatFullBooks(sliced);
  }
  if (vecResults.length === 0) return kwResults.slice(0, limit);

  // Merge on the catalog record's own identity. Keying by ISBN or title
  // collapsed separate biblio records into one (the schema notes an ISBN
  // identifies a publication, not a record), so a faculty member could not
  // select the second edition of a book the search had already shown.
  const recordKey = (book) => book.id ?? `t:${book.title}`;

  const kwRankMap = new Map();
  kwResults.forEach((book, i) => {
    kwRankMap.set(recordKey(book), i + 1);
  });

  const vecRankMap = new Map();
  vecResults.forEach((row, i) => {
    vecRankMap.set(recordKey(row), i + 1);
  });


  const allBooksById = new Map();
  for (const book of kwResults) {
    allBooksById.set(recordKey(book), book);
  }


  const onlyInVec = vecResults.filter((r) => {
    return !allBooksById.has(recordKey(r));
  });

  if (onlyInVec.length > 0) {
    const vecBookIds = onlyInVec.map((r) => r.id);
    const fullBooks = await prisma.book.findMany({
      where: { id: { in: vecBookIds } },
      include: { authors: true },
    });
    for (const book of fullBooks) {
      const formatted = formatBookForSearch(book);
      allBooksById.set(recordKey(formatted), formatted);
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

  return books.map(formatBookForSearch).slice(0, limit);
}


async function getBookById(id) {
  const zId = z.string().min(1, "id must not be empty");
  const safeId = zId.parse(id);

  const book = await prisma.book.findUnique({
    where: { id: safeId },
    include: { authors: true },
  });

  if (!book) {
    throw new AppError("Book not found.", 404);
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

/**
 * The search result a faculty member selects from and later sends back as a
 * pre-generation target. Same bibliographic fields as the tool projection,
 * plus the record identity and the catalog evidence a selector needs to judge
 * relevance: source tags for the badge, and the description / table-of-contents
 * the citation assessor will later read as Evidence.
 * @param {object} book - prisma book row with authors included
 * @returns {object} serialized search result
 */
function formatBookForSearch(book) {
  const authors = (book.authors ?? []).map((author) => author.name);
  return {
    id: book.id,
    title: book.title,
    subtitle: book.subtitle ?? null,
    authors,
    year: book.publishYear ?? null,
    publisher: book.publisher ?? null,
    isbn13: book.isbn13 ?? null,
    sourceTags: sourceTagsOf(book),
    sourceUrls: Array.isArray(book.sourceUrls) ? book.sourceUrls.filter((url) => typeof url === "string") : [],
    description: book.description ? book.description.trim() : null,
    tableOfContents: tableOfContentsPreview(book),
    // Where a physical copy lives. Only Koha records carry these; a student
    // looking for a campus book needs the shelf, not a web link.
    libraryLocation: typeof book.rawData?.location === "string" ? book.rawData.location : null,
    callNumber: typeof book.rawData?.callnumber === "string" ? book.rawData.callnumber : null,
    // Rendered from the same canonical form the reference pipeline writes, so
    // hand-added Section VI lines resolve to this record when verified.
    citation: composeCatalogCitation({ ...book, authors }),
  };
}

module.exports = {
  searchBooks,
  getBookById,
  formatBookForSearch,
};
