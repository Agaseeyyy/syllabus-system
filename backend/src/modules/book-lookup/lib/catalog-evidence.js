"use strict";

// Source-policy-aware candidate discovery and typed evidence records for the
// topic citation planner (plan §C + §B). book-lookup owns source identity,
// retrieval, and evidence classification; ai/references owns what to search
// and what counts as support.
//
// Discovery paths per query, each reported with its own status so a bounded
// search that returned nothing is never treated as proof the catalog lacks a
// source:
//  - title:      lexical tsquery + phrase ILIKE over title/subtitle. Runs
//                WITHOUT a chunk requirement — a chunkless campus record whose
//                title explicitly names the topic is a valid title-supported
//                candidate (measured: 473 campus records have no chunks).
//  - vector:     book-level embedding similarity (no chunk requirement).
//  - description: lexical tsquery over the stored description/summary.
//  - contents:   lexical tsquery over Koha rawData.tableOfContents entries.
//  - subjects:   Koha rawData.subjects — discovery/context basis only.
//  - chunks:     the existing hybrid chunk search, scoped when bookIds given.

const { prisma } = require("../../../shared/lib/db");
const { Prisma } = require("../../../shared/lib/db/generated/prisma");
const { searchChunks } = require("./rag");
const { createHash } = require("node:crypto");

// Vector book search is injected by the caller (which imports it through the
// book-lookup public barrel) — a lib/ file cannot reach the module-root
// repository file across the boundary config.
function defaultVectorSearch() {
  return Promise.resolve([]);
}

const DEFAULTS = {
  limitPerPool: 10,
  concurrency: 4,
  chunkLimit: 8,
  chunkMinSimilarity: 0.3,
};

// Evidence ids are stable within a planning request: hash of basis + source +
// normalized text, so identical evidence reuses one id across components.
function evidenceIdFor({ basis, sourceId, text }) {
  return `e_${createHash("sha256").update(`${basis}\u0000${sourceId}\u0000${String(text).slice(0, 400)}`).digest("hex").slice(0, 16)}`;
}

function bookIdsFilter(bookIds) {
  return Array.isArray(bookIds) && bookIds.length > 0 ? Prisma.sql`AND b.id IN (${Prisma.join(bookIds)})` : Prisma.empty;
}

const BOOK_COLUMNS = Prisma.sql`b.id, b.title, b.subtitle, b.description, b.publisher, b.isbn10, b.isbn13, b."publishYear", b."sourceTags", b."sourceUrls", b."rawData"`;

function withTagScan(rows, sourceTag) {
  return rows
    .filter(row => !sourceTag || (Array.isArray(row.sourceTags) && row.sourceTags.includes(sourceTag)))
    .filter(row => typeof row.id === "string" && row.title);
}

/**
 * One discovery request. All paths run in parallel with per-path failure
 * capture; results merge by book id with a diversity-aware order: within a
 * pool, distinct books interleave by best rank BEFORE the candidate limit
 * cuts, so one crowded neighborhood cannot fill a whole allowance.
 */
async function discoverCandidates(query, {
  sourceTags = [],
  bookIds = null,
  limitPerPool = DEFAULTS.limitPerPool,
  chunkLimit = DEFAULTS.chunkLimit,
  chunkMinSimilarity = DEFAULTS.chunkMinSimilarity,
  excludeBookIds = [],
  vectorSearch = defaultVectorSearch,
  contextQuery = query,
} = {}) {
  const status = { title: "completed", vector: "completed", description: "completed", contents: "completed", subjects: "completed", chunks: "completed" };
  const excluded = new Set(excludeBookIds);
  const allowedIds = Array.isArray(bookIds) ? new Set(bookIds) : null;
  const eligible = book => book?.id && !excluded.has(book.id) && (!allowedIds || allowedIds.has(book.id)) &&
    (!sourceTags.length || sourceTags.some(tag => book.sourceTags?.includes(tag)));
  const scopedQuery = async (path, queryForScope) => {
    const pools = await Promise.allSettled((sourceTags.length ? sourceTags : [null]).map(async tag => {
      const scope = Prisma.sql`${bookIdsFilter(bookIds)}
        ${Array.isArray(bookIds) && !bookIds.length ? Prisma.sql`AND FALSE` : Prisma.empty}
        ${excludeBookIds.length ? Prisma.sql`AND b.id NOT IN (${Prisma.join(excludeBookIds)})` : Prisma.empty}
        ${tag ? Prisma.sql`AND b."sourceTags"::jsonb ? ${tag}` : Prisma.empty}`;
      const rows = await prisma.$queryRaw(queryForScope(scope));
      if (rows.length >= limitPerPool * 2) status[path] = "truncated";
      return rows.filter(eligible);
    }));
    if (pools.some(pool => pool.status === "rejected")) status[path] = "unavailable";
    return pools.flatMap(pool => pool.status === "fulfilled" ? pool.value : []);
  };
  const tasks = [];

  // Read-only instrumentation for discovery cost/yield attribution. Additive
  // to the returned object only; status values stay plain strings.
  const startedAt = Date.now();
  const pathStarts = {};
  const pathMs = { title: 0, vector: 0, description: 0, contents: 0, subjects: 0, chunks: 0, embedMs: 0 };

  const runTitle = (async () => {
    pathStarts.title = Date.now();
    const rows = await scopedQuery("title", scope => Prisma.sql`
      SELECT ${BOOK_COLUMNS},
        GREATEST(
          ts_rank(to_tsvector('english', coalesce(b.title, '') || ' ' || coalesce(b.subtitle, '')), query),
          CASE WHEN (coalesce(b.title, '') || ' ' || coalesce(b.subtitle, '')) ILIKE ${"%" + query.trim() + "%"} THEN 1.0 ELSE 0 END
        ) AS rank
      FROM book b
      CROSS JOIN websearch_to_tsquery('english', ${query}) query
       WHERE (to_tsvector('english', coalesce(b.title, '') || ' ' || coalesce(b.subtitle, '')) @@ query
        ${(query.trim().length >= 4) ? Prisma.sql`OR (coalesce(b.title, '') || ' ' || coalesce(b.subtitle, '')) ILIKE ${"%" + query.trim() + "%"}` : Prisma.empty}
         ) ${scope}
      ORDER BY rank DESC, b.id
      LIMIT ${limitPerPool * 2}
    `);
    return withTagScan(rows, null).filter(row => !excluded.has(row.id));
  })().catch(error => {
    status.title = "unavailable";
    console.warn("[book-lookup/catalog-evidence] title path failed:", error?.message);
    return [];
  }).finally(() => { pathMs.title = Date.now() - pathStarts.title; });

  const runVector = (async () => {
    pathStarts.vector = Date.now();
    // Vector book search without requireChunks: title-embedded books match
    // even when the catalog holds no chunks for them. Lexical exact-title
    // hits from the title path are merged afterwards and are never dropped
    // for being below an embedding threshold.
    const { embedOne } = require("./embedding.model");
    // Keep lexical paths literal so context cannot hide an explicitly named
    // title. Semantic paths disambiguate the component within its course/row.
    const embedStartedAt = Date.now();
    const queryVector = await embedOne(contextQuery);
    pathMs.embedMs += Date.now() - embedStartedAt;
    const pools = await Promise.allSettled((sourceTags.length ? sourceTags : [null]).map(sourceTag =>
      vectorSearch(queryVector, { limit: limitPerPool, sourceTag, bookIds, excludeBookIds }),
    ));
    const byId = new Map();
    for (const pool of pools) {
      if (pool.status !== "fulfilled") { status.vector = "unavailable"; continue; }
      if (pool.value.length >= limitPerPool && status.vector !== "unavailable") status.vector = "truncated";
      for (const row of pool.value) {
        const previous = byId.get(row.id);
        if (!previous || Number(row.similarity) > Number(previous.similarity)) byId.set(row.id, row);
      }
    }
    const rows = [];
    for (const [bookId, row] of byId) {
      if (excluded.has(bookId)) continue;
      const [full] = await prisma.$queryRaw(Prisma.sql`SELECT ${BOOK_COLUMNS} FROM book b WHERE b.id = ${bookId}`);
      if (full && eligible(full)) rows.push({ ...full, similarity: Number(row.similarity) });
    }
    return rows;
  })().catch(error => {
    status.vector = "unavailable";
    console.warn("[book-lookup/catalog-evidence] vector path failed:", error?.message);
    return [];
  }).finally(() => { pathMs.vector = Date.now() - pathStarts.vector; });

  const runMetadata = (column, key) => (async () => {
    pathStarts[key] = Date.now();
    const rows = await scopedQuery(key, scope => Prisma.sql`
      SELECT ${BOOK_COLUMNS}
      FROM book b
      CROSS JOIN websearch_to_tsquery('english', ${query}) query
      WHERE ${column} IS NOT NULL
        AND to_tsvector('english', ${column}) @@ query
         ${scope}
      ORDER BY ts_rank(to_tsvector('english', ${column}), query) DESC, b.id
      LIMIT ${limitPerPool * 2}
    `);
    return withTagScan(rows, null).filter(row => !excluded.has(row.id));
  })().catch(error => {
    status[key] = "unavailable";
    console.warn(`[book-lookup/catalog-evidence] ${key} path failed:`, error?.message);
    return [];
  }).finally(() => { pathMs[key] = Date.now() - pathStarts[key]; });

  const runContents = (async () => {
    pathStarts.contents = Date.now();
    const rows = await scopedQuery("contents", scope => Prisma.sql`
      SELECT ${BOOK_COLUMNS}
      FROM book b
      CROSS JOIN websearch_to_tsquery('english', ${query}) query
      WHERE b."rawData"->'tableOfContents' IS NOT NULL
        AND EXISTS (
           SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(b."rawData"->'tableOfContents') = 'array' THEN b."rawData"->'tableOfContents' ELSE '[]'::jsonb END) toc
          WHERE to_tsvector('english', toc) @@ query
        )
         ${scope}
      ORDER BY b.id
      LIMIT ${limitPerPool * 2}
    `);
    return withTagScan(rows, null).filter(row => !excluded.has(row.id));
  })().catch(error => {
    status.contents = "unavailable";
    console.warn("[book-lookup/catalog-evidence] contents path failed:", error?.message);
    return [];
  }).finally(() => { pathMs.contents = Date.now() - pathStarts.contents; });

  const runSubjects = (async () => {
    pathStarts.subjects = Date.now();
    const rows = await scopedQuery("subjects", scope => Prisma.sql`
      SELECT ${BOOK_COLUMNS}
      FROM book b
      CROSS JOIN websearch_to_tsquery('english', ${query}) query
      WHERE b."rawData"->'subjects' IS NOT NULL
        AND EXISTS (
           SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(b."rawData"->'subjects') = 'array' THEN b."rawData"->'subjects' ELSE '[]'::jsonb END) subject
          WHERE to_tsvector('english', subject) @@ query
        )
         ${scope}
      ORDER BY b.id
      LIMIT ${limitPerPool * 2}
    `);
    return withTagScan(rows, null).filter(row => !excluded.has(row.id));
  })().catch(error => {
    status.subjects = "unavailable";
    console.warn("[book-lookup/catalog-evidence] subjects path failed:", error?.message);
    return [];
  }).finally(() => { pathMs.subjects = Date.now() - pathStarts.subjects; });

  pathStarts.chunks = Date.now();
  const runChunks = Promise.all((sourceTags.length ? sourceTags : [null]).map(sourceTag => searchChunks(contextQuery, {
    limit: chunkLimit,
    minSimilarity: chunkMinSimilarity,
    sourceTag, bookIds, excludeBookIds,
    onStatus: ({ vectorFailed, keywordFailed, truncated }) => {
      if (vectorFailed || keywordFailed) status.chunks = "unavailable";
      else if (truncated && status.chunks !== "unavailable") status.chunks = "truncated";
    },
  }).catch(error => {
    status.chunks = "unavailable";
    console.warn("[book-lookup/catalog-evidence] chunk path failed:", error?.message);
    return [];
  }))).then(pools => pools.flat()).finally(() => { pathMs.chunks = Date.now() - pathStarts.chunks; });

  tasks.push(runTitle, runVector, runMetadata(Prisma.sql`b.description`, "description"), runContents, runSubjects, runChunks);
  const [titleRows, vectorRows, descriptionRows, contentsRows, subjectRows, chunkRows] = await Promise.all(tasks);

  // Merge by book id keeping the highest-priority discovery basis, then apply
  // the allowance: distinct books only, best rank first.
  const byId = new Map();
  const addBook = (book, path, priority) => {
    if (!book?.id || !book.title || !eligible(book)) return;
    const existing = byId.get(book.id);
    const entry = existing ?? { ...book, paths: {} };
    entry.paths[path] = Math.max(entry.paths[path] ?? 0, priority);
    if (!existing) byId.set(book.id, entry);
  };
  titleRows.forEach((book, index) => addBook(book, "title", 1 - index / Math.max(1, titleRows.length)));
  vectorRows.forEach(book => addBook(book, "vector", Number(book.similarity) || 0));
  descriptionRows.forEach((book, index) => addBook(book, "description", 1 - index / Math.max(1, descriptionRows.length)));
  contentsRows.forEach((book, index) => addBook(book, "contents", 1 - index / Math.max(1, contentsRows.length)));
  subjectRows.forEach((book, index) => addBook(book, "subjects", 1 - index / Math.max(1, subjectRows.length)));

  const ranked = [...byId.values()]
    .sort((left, right) => {
      const best = entry => Math.max(...Object.values(entry.paths ?? { none: 0 }));
      return best(right) - best(left);
    });
  const candidates = [];
  for (const tag of sourceTags.length ? sourceTags : [null]) {
    const pool = ranked.filter(book => !tag || book.sourceTags?.includes(tag));
    if (pool.length > limitPerPool) status.selection = "truncated";
    for (const book of pool.slice(0, limitPerPool)) if (!candidates.some(item => item.id === book.id)) candidates.push(book);
  }

  // Chunk rows carry evidence, not candidate identity: their books join the
  // candidate set too (a book matched by its text is a valid candidate even
  // if every metadata path missed).
  const chunkByBook = new Map();
  for (const chunk of chunkRows ?? []) {
    if (!chunkByBook.has(chunk.bookId)) chunkByBook.set(chunk.bookId, []);
    chunkByBook.get(chunk.bookId).push(chunk);
  }
  for (const [bookId] of chunkByBook) {
    if (candidates.some(book => book.id === bookId) || excluded.has(bookId)) continue;
    const [full] = await prisma.$queryRaw(Prisma.sql`SELECT ${BOOK_COLUMNS} FROM book b WHERE b.id = ${bookId}`).catch(() => [null]);
    if (full?.title && eligible(full)) candidates.push(full);
    else chunkByBook.delete(bookId);
  }

  // Attribution: ranked-merge candidates carry the per-path keys recorded in
  // entry.paths; chunk-appended candidates carry none, so the chunk path's
  // candidate contribution is measured separately from its evidence basis.
  const chunkOnlyCandidates = candidates.filter(book => !book.paths || Object.keys(book.paths).length === 0);
  const pathCandidateContributions = { title: 0, vector: 0, description: 0, contents: 0, subjects: 0, chunks: 0 };
  for (const book of candidates) {
    for (const path of Object.keys(book.paths ?? {})) {
      if (path in pathCandidateContributions) pathCandidateContributions[path] += 1;
    }
  }
  const metrics = {
    pathMs,
    totalMs: Date.now() - startedAt,
    pathRows: {
      title: titleRows.length,
      vector: vectorRows.length,
      description: descriptionRows.length,
      contents: contentsRows.length,
      subjects: subjectRows.length,
      chunks: (chunkRows ?? []).length,
    },
    pathCandidateContributions,
    chunkOnlyCandidates: chunkOnlyCandidates.length,
    chunkOnlyWithChunks: chunkOnlyCandidates.filter(book => chunkByBook.has(book.id)).length,
    candidateCount: candidates.length,
  };

  return { candidates, chunksByBookId: chunkByBook, status, metrics };
}

module.exports = { discoverCandidates, evidenceIdFor, DEFAULTS };
