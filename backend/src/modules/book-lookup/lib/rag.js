const { prisma } = require("../../../shared/lib/db");
const { Prisma } = require("../../../shared/lib/db/generated/prisma");
const { embedTexts } = require("./embedding.model");
const { fetchWithTimeout, extractTextFromHtml, isBotChallenge } = require("./content-scraper");
const { chunkText } = require("../utils/text-chunker");
const { DEFAULT_EMBEDDING_MODEL, DESCRIPTION_FIRST_MIN_CHARS, KOHA_DESCRIPTION_MIN_CHARS, RRF_K, RAG_MAX_HTML_CHARS, RAG_MAX_PDF_BYTES, RAG_MAX_PDF_PAGES } = require("../utils/constants");
const { chunkCatalogDescription } = require("../utils/catalog-chunker");
const crypto = require("crypto");
const { matchPageIdentity } = require("../utils/page-identity");
const { classifyProvenance } = require("../utils/evidence-provenance");

// Append a separately identified page without replacing legacy chunks. A book
// lock serializes index allocation; identical fetched pages are idempotent.
async function ingestIdentifiedPage(bookId, url) {
  const book = await prisma.book.findUnique({ where: { id: bookId }, select: { isbn10: true, isbn13: true, sourceUrls: true } });
  if (!book || !Array.isArray(book.sourceUrls) || !book.sourceUrls.includes(url)) return { chunksCreated: 0 };
  const response = await fetchWithTimeout(url);
  if (!response.ok || !(response.headers.get("content-type") || "").includes("text/html")) return { chunksCreated: 0 };
  const html = await response.text();
  if (html.length > RAG_MAX_HTML_CHARS || isBotChallenge(html, "")) return { chunksCreated: 0 };
  const identity = matchPageIdentity(html, book);
  if (!identity) return { chunksCreated: 0 };
  const extracted = await extractTextFromHtml(html, url);
  const text = extracted?.text ?? "";
  const chunks = chunkText(text);
  if (!chunks.length) return { chunksCreated: 0 };
  const vectors = await embedTexts(chunks.map(chunk => chunk.content));
  const pageHash = crypto.createHash("sha256").update(html).digest("hex");
  // Munispace changes this cover cache-buster on every request. Keep every
  // other byte, including other URL parameters, in the comparison.
  const stableText = text.replace(/(https:\/\/munispace\.muni\.cz\/library\/\$\$\$call\$\$\$\/submission\/cover\/(?:cover|thumbnail)\?submissionId=\d+&random=)[a-zA-Z0-9]+/g, "$1");
  const textHash = crypto.createHash("sha256").update(stableText).digest("hex");
  return prisma.$transaction(async tx => {
    const locked = await tx.$queryRaw(Prisma.sql`SELECT "isbn10", "isbn13", "sourceUrls" FROM book WHERE id = ${bookId} FOR UPDATE`);
    const current = locked[0];
    const currentIsbns = [current?.isbn10, current?.isbn13].filter(Boolean).map(value => String(value).replace(/[\s-]/g, "").toUpperCase());
    if (!current || !Array.isArray(current.sourceUrls) || !current.sourceUrls.includes(url) || !currentIsbns.includes(identity.value)) return { chunksCreated: 0 };
    const existing = await tx.$queryRaw(Prisma.sql`SELECT 1 FROM book_chunk WHERE "bookId" = ${bookId} AND ("pageIdentity"->>'pageHash' = ${pageHash} OR "pageIdentity"->>'textHash' = ${textHash}) AND "sourceUrl" = ${url} LIMIT 1`);
    if (existing.length) return { chunksCreated: 0 };
    const [{ nextIndex }] = await tx.$queryRaw(Prisma.sql`SELECT COALESCE(MAX("chunkIndex") + 1, 0)::int AS "nextIndex" FROM book_chunk WHERE "bookId" = ${bookId}`);
    const values = chunks.map((chunk, index) => {
      const evidence = JSON.stringify({ version: 1, ...identity, pageHash, textHash, sourceUrl: url, chunkHash: crypto.createHash("sha256").update(chunk.content).digest("hex") });
      return Prisma.sql`(${crypto.randomUUID()}, ${bookId}, ${nextIndex + index}, ${chunk.content}, ${chunk.tokenCount}, ${url}, ${evidence}::jsonb, ${`[${vectors[index].join(",")}]`}::vector, ${DEFAULT_EMBEDDING_MODEL}, NOW())`;
    });
    await tx.$executeRaw(Prisma.sql`INSERT INTO book_chunk (id, "bookId", "chunkIndex", content, "tokenCount", "sourceUrl", "pageIdentity", embedding, "embeddingModel", "embeddedAt") VALUES ${Prisma.join(values)}`);
    return { chunksCreated: chunks.length };
  });
}

async function extractTextFast(url) {
  if (!url || url.includes("handle.net")) return null;

  try {
    const response = await fetchWithTimeout(url);
    const contentType = response.headers.get("content-type") || "";

    if (contentType.includes("text/html") || contentType.includes("text/plain")) {
      const html = await response.text();
      if (html.length > RAG_MAX_HTML_CHARS) return null;
      // Never ingest challenge pages (e.g. 200-with-challenge like JSTOR).
      if (isBotChallenge(html, "")) return null;
      return await extractTextFromHtml(html, url);
    }

    if (contentType.includes("application/pdf") || contentType.includes("octet-stream")) {
      const pdfParse = require("pdf-parse");
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length > RAG_MAX_PDF_BYTES) return null;
      const result = await pdfParse(buffer, { max: RAG_MAX_PDF_PAGES });
      return { text: result.text || "", type: "pdf" };
    }
  } catch (_) {}

  return null;
}

async function ingestBookContent(bookId, sourceUrls = [], description = null, { forceFetch = false } = {}) {
  // Re-ingestion rewrites the legacy (description-derived) chunks but must
  // never erase separately identified pages: ingestIdentifiedPage validated
  // each against the book's ISBN and stored them under a page identity, and
  // an erase here would destroy valid evidence before any fetch/embed
  // succeeded (plan §D). Identified contents still join the dedup set below
  // so a byte-identical legacy re-ingest does not duplicate them.
  await prisma.$executeRaw(Prisma.sql`DELETE FROM book_chunk WHERE "bookId" = ${bookId} AND "pageIdentity" IS NULL`);

  const descText = typeof description === "string" ? description.trim() : "";

  // KOHA (CSPC_LIBRARY) catalog records carry short-but-dense TOC/subject
  // text (audit: 99.5% of records are RAG-usable at ≥50 chars), so they
  // chunk at a much lower floor than scraped OpenAlex/OAPEN abstracts.
  const tags = await prisma.book
    .findUnique({ where: { id: bookId }, select: { sourceTags: true } })
    .then((b) => b?.sourceTags ?? [])
    .catch(() => []);
  const isKoha = tags.includes("CSPC_LIBRARY");
  const minChars = isKoha ? KOHA_DESCRIPTION_MIN_CHARS : DESCRIPTION_FIRST_MIN_CHARS;

  // Description-first: substantial stored abstracts (OpenAlex/OAPEN) chunk
  // directly, skipping slow and usually-walled publisher fetches.
  // forceFetch bypasses the shortcut (upgrade pass: re-try source URLs).
  if (!forceFetch && descText.length >= minChars) {
    // Koha descriptions are an assembled block (summary + TOC + subjects).
    // Chunk them structurally so a chapter list becomes evidence instead of
    // diluting one giant chunk.
    if (isKoha) {
      const units = chunkCatalogDescription(descText);
      return ingestText(bookId, units.map((unit) => ({ text: unit.text, sourceUrl: null })));
    }
    return ingestText(bookId, [{ text: descText, sourceUrl: null }]);
  }

  const sources = [];

  // KOHA detail URLs are the OPAC page itself — no scrapeable extra content,
  // and the live API is rate-limited; skip the fetch loop for them entirely.
  const fetchableUrls = isKoha ? [] : sourceUrls || [];
  for (const url of fetchableUrls) {
    const result = await extractTextFast(url);
    if (result?.text) {
      sources.push({ text: result.text, sourceUrl: url });
    }
  }

  if (sources.length === 0 && descText) {
    sources.push({ text: descText, sourceUrl: null });
  }

  return ingestText(bookId, sources);
}

async function ingestText(bookId, sources) {
  // A fetched page can repeat the same passage twice (an abstract shown in
  // both the body and a summary block), and two sources can overlap. A byte-
  // identical duplicate adds no evidence, gets a wasted embedding, and later
  // consumes one of alignment's two per-book candidate slots, so keep the
  // first copy only. Identified chunks already stored for this book join the
  // seen-set (deleting them is forbidden above), so re-ingesting the same
  // description cannot duplicate them either.
  const chunks = [];
  const seen = new Set(
    (await prisma.$queryRaw(Prisma.sql`SELECT content FROM book_chunk WHERE "bookId" = ${bookId} AND "pageIdentity" IS NOT NULL`).catch(() => []))
      .map(row => String(row.content ?? "")),
  );
  for (const { text, sourceUrl } of sources) {
    for (const chunk of chunkText(text)) {
      if (seen.has(chunk.content)) continue;
      seen.add(chunk.content);
      chunks.push({ ...chunk, sourceUrl });
    }
  }
  if (chunks.length === 0) return { chunksCreated: 0 };

  const texts = chunks.map((c) => c.content);
  const vectors = await embedTexts(texts);

  // Legacy chunks were deleted above but identified pages stay; new chunk
  // indices continue after the highest surviving one so the two never collide.
  const [{ startIndex }] = await prisma.$queryRaw(
    Prisma.sql`SELECT COALESCE(MAX("chunkIndex") + 1, 0)::int AS "startIndex" FROM book_chunk WHERE "bookId" = ${bookId}`,
  );

  let created = 0;
  const BATCH_SIZE = 50;
  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);
    const values = batch.map((chunk, j) => {
      const vecStr = `[${vectors[i + j].join(",")}]`;
      const chunkId = crypto.randomUUID();
      return Prisma.sql`(${chunkId}, ${bookId}, ${startIndex + i + j}, ${chunk.content}, ${chunk.tokenCount}, ${chunk.sourceUrl}, ${vecStr}::vector, ${DEFAULT_EMBEDDING_MODEL}, NOW())`;
    });

    try {
      await prisma.$executeRaw(
        Prisma.sql`INSERT INTO book_chunk (id, "bookId", "chunkIndex", content, "tokenCount", "sourceUrl", embedding, "embeddingModel", "embeddedAt") VALUES ${Prisma.join(values)}`
      );
      created += batch.length;
    } catch (err) {
      console.warn(`[rag] Failed to insert chunk batch for book ${bookId}:`, err.message);
    }
  }

  return { chunksCreated: created };
}

// A page identity is only a provenance upgrade when it actually binds to this
// exact content. Alignment revalidates ISBN, source URL and page hash later,
// but the dedup decision happens before that, so a malformed or stale
// identity must not displace a legacy copy of the same content — and the
// shared provenance classifier is what decides, not a shape check: an invalid
// identified copy must not suppress a valid duplicate, and when every variant
// is invalid the unit stays (consumers get the untraceable diagnostic).
const PROVENANCE_RANK = { identified_page: 2, catalog_description: 1, unidentified: 0 };
function bindsIdentifiedPage(candidate, kept) {
  const book = book => ({
    isbn10: book?.bookIsbn10 ?? null,
    isbn13: book?.bookIsbn13 ?? null,
    sourceUrls: Array.isArray(book?.bookSourceUrls) ? book.bookSourceUrls : [],
    description: book?.bookDescription ?? null,
  });
  const candidateRank = PROVENANCE_RANK[classifyProvenance(candidate, book(candidate)).status] ?? 0;
  const keptRank = PROVENANCE_RANK[classifyProvenance(kept, book(kept)).status] ?? 0;
  return candidateRank > keptRank;
}

// Reciprocal Rank Fusion of two ranked lists. RRF is rank-based, so it
// needs no score normalization between cosine similarity and ts_rank —
// chunks that both paths agree on float to the top, keyword-only hits
// (exact terms like "cwnd" that embeddings blur) still surface.
function fuseByRrf(vectorRows, keywordRows, rrfK) {
  const scores = new Map(); // chunkId -> fused score
  const byId = new Map(); // chunkId -> best row (vector row keeps its similarity)
  const addRanking = (rows, weight = 1) => {
    rows.forEach((row, index) => {
      const id = row.id;
      const score = weight / (rrfK + index + 1);
      scores.set(id, (scores.get(id) ?? 0) + score);
      if (!byId.has(id) || row.similarity !== undefined) byId.set(id, row);
    });
  };
  addRanking(vectorRows);
  addRanking(keywordRows);
  // Legacy ingests can hold byte-identical chunks for one book. They rank at
  // the same position, carry no extra evidence, and would consume one of the
  // two per-book candidate slots in plan alignment (or crowd another cited
  // book out of the limit), so keep only the best-ranked copy — except that
  // identical content can still differ in provenance: prefer the variant the
  // shared provenance classifier ranks higher (a valid identified page beats
  // a legacy copy; an invalid identified copy never displaces a valid
  // duplicate).
  const order = [];
  const byKey = new Map();
  for (const row of [...scores.entries()]
    .map(([id, fusedScore]) => ({ ...byId.get(id), rrfScore: fusedScore }))
    .sort((a, b) => b.rrfScore - a.rrfScore)) {
    const key = JSON.stringify([row.bookId, row.content]);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, row);
      order.push(key);
    } else if (bindsIdentifiedPage(row, existing)) {
      byKey.set(key, row);
    }
  }
  return order.map(key => byKey.get(key));
}

async function searchChunks(query, { limit = 5, minSimilarity = 0.3, sourceTag, bookIds, excludeBookIds = [], onStatus } = {}) {
  const { embedOne } = require("./embedding.model");
  // Optional jsonb tag filter — scope content search to one source pool
  // (e.g. "CSPC_LIBRARY" so topic coverage checks campus holdings first).
  const tagFilter = sourceTag ? Prisma.sql`AND b."sourceTags"::jsonb ? ${sourceTag}` : Prisma.empty;
  // Optional book scoping — restrict the search to specific books. Used by
  // the plan-reference alignment, which must pick the best CITED book, not
  // the best catalog book (crowded topics push cited books out of a
  // whole-catalog top-N before the cited filter can see them).
  const bookFilter = Prisma.sql`${Array.isArray(bookIds)
    ? bookIds.length ? Prisma.sql`AND bc."bookId" IN (${Prisma.join(bookIds)})` : Prisma.sql`AND FALSE`
    : Prisma.empty}
    ${excludeBookIds.length ? Prisma.sql`AND bc."bookId" NOT IN (${Prisma.join(excludeBookIds)})` : Prisma.empty}`;

  // Hybrid retrieval: vector similarity (semantic) + PostgreSQL full-text ranking
  // (ts_rank on the generated searchVector column). The keyword path catches
  // exact terms ("cwnd", "OSI model") that MiniLM embeddings blur; the two
  // rankings fuse by RRF below. A failed path degrades to the other instead
  // of failing the whole search — logged, not swallowed.
  let vectorFailed = false;
  let keywordFailed = false;

  // Distinct-unit paging: fusion deduplicates byte-identical same-book chunks
  // AFTER the SQL window, so a window full of duplicate variants can leave
  // fewer distinct units than the limit even at a fixed 2x over-fetch. Page
  // (bounded) until the distinct budget is met instead of guessing a window
  // multiplier — duplicate clusters no longer displace distinct chunks, and
  // provenance variants of one unit are validated before any copy is dropped.
  const PAGE_SIZE = Math.max(limit * 2, 10);
  const MAX_PAGES = 3;
  const vectorRows = [];
  const keywordRows = [];
  let truncated = false;
  for (let page = 0; page < MAX_PAGES; page++) {
    const offset = page * PAGE_SIZE;
    const [pageVectorRows, pageKeywordRows] = await Promise.all([
      (async () => {
        const queryVector = await embedOne(query);
        const vecStr = `[${queryVector.join(",")}]`;
        return prisma.$queryRaw(
        Prisma.sql`
          WITH distances AS MATERIALIZED (
            SELECT bc.id, bc.embedding <=> ${vecStr}::vector AS distance
            FROM book_chunk bc JOIN book b ON b.id = bc."bookId"
            WHERE bc.embedding IS NOT NULL ${tagFilter} ${bookFilter}
          ), top_chunks AS (
            SELECT id, distance FROM distances
            WHERE 1 - distance >= ${minSimilarity}
            ORDER BY distance, id
            LIMIT ${PAGE_SIZE} OFFSET ${offset}
          )
          SELECT
            bc.id,
            bc."bookId" as "bookId",
            bc.content,
            bc."chunkIndex",
            bc."tokenCount",
            bc."sourceUrl",
            to_jsonb(bc)->'pageIdentity' as "pageIdentity",
            b.title as "bookTitle",
            b.isbn10 as "bookIsbn10",
            b.isbn13 as "bookIsbn13",
            b.publisher as "bookPublisher",
            b.description as "bookDescription",
            b."sourceTags" as "bookSourceTags",
            b."sourceUrls" as "bookSourceUrls",
            1 - top_chunks.distance AS similarity
          FROM top_chunks JOIN book_chunk bc ON bc.id = top_chunks.id
          JOIN book b ON b.id = bc."bookId"
          ORDER BY top_chunks.distance, bc.id
        `
        );
      })().catch((err) => {
        vectorFailed = true;
        console.warn("[rag] vector chunk search failed; keyword path only:", err?.message);
        return [];
      }),
      prisma.$queryRaw(
        Prisma.sql`
          SELECT
            bc.id,
            bc."bookId" as "bookId",
            bc.content,
            bc."chunkIndex",
            bc."tokenCount",
            bc."sourceUrl",
            to_jsonb(bc)->'pageIdentity' as "pageIdentity",
            b.title as "bookTitle",
            b.isbn10 as "bookIsbn10",
            b.isbn13 as "bookIsbn13",
            b.publisher as "bookPublisher",
            b.description as "bookDescription",
            b."sourceTags" as "bookSourceTags",
            b."sourceUrls" as "bookSourceUrls",
            ts_rank(bc."searchVector", query) AS keywordRank
          FROM book_chunk bc
          JOIN book b ON b.id = bc."bookId"
          CROSS JOIN websearch_to_tsquery('english', ${query}) query
          WHERE
            bc."searchVector" @@ query
            ${tagFilter}
            ${bookFilter}
          ORDER BY
            keywordRank DESC, bc.id
          LIMIT ${PAGE_SIZE} OFFSET ${offset}
        `
      ).catch((err) => {
        keywordFailed = true;
        console.warn("[rag] keyword chunk search failed; vector path only:", err?.message);
        return [];
      }),
    ]);
    vectorRows.push(...pageVectorRows);
    keywordRows.push(...pageKeywordRows);
    const distinct = new Set(fuseByRrf(vectorRows, keywordRows, RRF_K).map(row => `${row.bookId}\u0000${row.content}`)).size;
    truncated = pageVectorRows.length === PAGE_SIZE || pageKeywordRows.length === PAGE_SIZE;
    // Stop early once the distinct budget is met, or both paths exhausted
    // their rankings (a short page means no further rows exist).
    if (distinct >= limit || (pageVectorRows.length < PAGE_SIZE && pageKeywordRows.length < PAGE_SIZE)) break;
  }

  // Paged rows are deduplicated by fusion, then trimmed to the limit.
  const fused = fuseByRrf(vectorRows, keywordRows, RRF_K).slice(0, limit);
  onStatus?.({ vectorFailed, keywordFailed, truncated });
  if (vectorFailed && keywordFailed) throw new Error("Both vector and keyword chunk searches failed");
  return fused;
}

async function getChunksByIds(chunkIds, bookIds) {
  if (!chunkIds.length || !bookIds.length) return [];
  return prisma.$queryRaw(Prisma.sql`
    SELECT bc.id, bc."bookId", bc.content, bc."sourceUrl",
      to_jsonb(bc)->'pageIdentity' AS "pageIdentity",
      b.title AS "bookTitle", b.isbn10 AS "bookIsbn10", b.isbn13 AS "bookIsbn13",
      b.description AS "bookDescription", b."sourceTags" AS "bookSourceTags", b."sourceUrls" AS "bookSourceUrls"
    FROM book_chunk bc JOIN book b ON b.id = bc."bookId"
    WHERE bc.id IN (${Prisma.join(chunkIds)}) AND b.id IN (${Prisma.join(bookIds)})
  `);
}

module.exports = {
  ingestIdentifiedPage,
  ingestBookContent,
  searchChunks,
  getChunksByIds,
  fuseByRrf,
};
