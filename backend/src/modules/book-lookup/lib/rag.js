const { prisma } = require("../../../shared/lib/db");
const { Prisma } = require("../../../shared/lib/db/generated/prisma");
const { embedTexts } = require("./embedding.model");
const { fetchWithTimeout, extractTextFromHtml, isBotChallenge } = require("./content-scraper");
const { chunkText } = require("../utils/text-chunker");
const { DEFAULT_EMBEDDING_MODEL, DESCRIPTION_FIRST_MIN_CHARS, KOHA_DESCRIPTION_MIN_CHARS } = require("../utils/constants");
const crypto = require("crypto");

async function extractTextFast(url) {
  if (!url || url.includes("handle.net")) return null;

  try {
    const response = await fetchWithTimeout(url, { timeout: 15000 });
    const contentType = response.headers.get("content-type") || "";

    if (contentType.includes("text/html") || contentType.includes("text/plain")) {
      const html = await response.text();
      if (html.length > 10 * 1024 * 1024) return null;
      // Never ingest challenge pages (e.g. 200-with-challenge like JSTOR).
      if (isBotChallenge(html, "")) return null;
      return await extractTextFromHtml(html, url);
    }

    if (contentType.includes("application/pdf") || contentType.includes("octet-stream")) {
      const pdfParse = require("pdf-parse");
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length > 50 * 1024 * 1024) return null;
      const result = await pdfParse(buffer, { max: 200 });
      return { text: result.text || "", type: "pdf" };
    }
  } catch (_) {}

  return null;
}

async function ingestBookContent(bookId, sourceUrls = [], description = null, { forceFetch = false } = {}) {
  await prisma.bookChunk.deleteMany({ where: { bookId } });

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
    return ingestText(bookId, sourceUrls, `${descText}\n\n`);
  }

  let allText = "";

  // KOHA detail URLs are the OPAC page itself — no scrapeable extra content,
  // and the live API is rate-limited; skip the fetch loop for them entirely.
  const fetchableUrls = isKoha ? [] : sourceUrls || [];
  for (const url of fetchableUrls) {
    const result = await extractTextFast(url);
    if (result?.text) {
      allText += result.text + "\n\n";
    }
  }

  if (allText.trim().length === 0 && descText) {
    allText = `${descText}\n\n`;
  }

  return ingestText(bookId, sourceUrls, allText);
}

async function ingestText(bookId, sourceUrls, allText) {

  if (allText.trim().length === 0) return { chunksCreated: 0 };

  const chunks = chunkText(allText);
  if (chunks.length === 0) return { chunksCreated: 0 };

  const texts = chunks.map((c) => c.content);
  const vectors = await embedTexts(texts);

  let created = 0;
  const BATCH_SIZE = 50;
  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);
    const values = batch.map((chunk, j) => {
      const vecStr = `[${vectors[i + j].join(",")}]`;
      const chunkId = crypto.randomUUID();
      return Prisma.sql`(${chunkId}, ${bookId}, ${chunk.index}, ${chunk.content}, ${chunk.tokenCount}, ${sourceUrls[0] || null}, ${vecStr}::vector, ${DEFAULT_EMBEDDING_MODEL}, NOW())`;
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

async function searchChunks(query, { limit = 5, minSimilarity = 0.3, sourceTag } = {}) {
  const { embedOne } = require("./embedding.model");
  const queryVector = await embedOne(query);
  const vecStr = `[${queryVector.join(",")}]`;
  // Optional jsonb tag filter — scope content search to one source pool
  // (e.g. "CSPC_LIBRARY" so topic coverage checks campus holdings first).
  const tagFilter = sourceTag ? Prisma.sql`AND b."sourceTags"::jsonb ? ${sourceTag}` : Prisma.empty;

  const rows = await prisma.$queryRaw(
    Prisma.sql`
      SELECT
        bc.id,
        bc.content,
        bc."chunkIndex",
        bc."tokenCount",
        bc."sourceUrl",
        b.title as "bookTitle",
        b.isbn13 as "bookIsbn13",
        b.publisher as "bookPublisher",
        1 - (bc.embedding <=> ${vecStr}::vector) AS similarity
      FROM book_chunk bc
      JOIN book b ON b.id = bc."bookId"
      WHERE
        bc.embedding IS NOT NULL
        AND 1 - (bc.embedding <=> ${vecStr}::vector) >= ${minSimilarity}
        ${tagFilter}
      ORDER BY
        bc.embedding <=> ${vecStr}::vector
      LIMIT ${limit}
    `
  );

  return rows;
}

async function getBookChunks(bookId) {
  return prisma.bookChunk.findMany({
    where: { bookId },
    orderBy: { chunkIndex: "asc" },
  });
}

async function deleteBookChunks(bookId) {
  return prisma.bookChunk.deleteMany({ where: { bookId } });
}

module.exports = {
  ingestBookContent,
  searchChunks,
  getBookChunks,
  deleteBookChunks,
};
