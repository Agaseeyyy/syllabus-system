const { prisma } = require("../../../shared/lib/db");
const { ingestBookContent } = require("../../book-lookup/infrastructure/rag");

async function ingestContentForBooks({ batchSize = 50, concurrency = 3, allowedTags = null } = {}) {
  let totalIngested = 0;
  let idleRounds = 0;

  while (true) {
    const books = await prisma.book.findMany({
      where: {
        chunks: { none: {} },
        OR: [
          { description: { not: null } },
          { sourceUrls: { not: [] } },
        ],
        ...(allowedTags?.length
          ? {
              AND: [
                {
                  OR: allowedTags.map((t) => ({
                    sourceTags: { array_contains: t },
                  })),
                },
              ],
            }
          : {}),
      },
      orderBy: { id: "asc" },
      take: batchSize,
    });

    if (books.length === 0) break;

    let ingested = 0;
    let idx = 0;

    async function processNext() {
      while (idx < books.length) {
        const book = books[idx++];
        try {
          const result = await ingestBookContent(
            book.id,
            book.sourceUrls || [],
            book.description,
          );
          if (result.chunksCreated > 0) {
            ingested += 1;
            console.log(`[bookSync] Ingested ${result.chunksCreated} chunks for "${book.title}"`);
          }
        } catch (err) {
          console.warn(`[bookSync] Content ingestion failed for "${book.title}":`, err.message);
        }
      }
    }

    const workers = Array.from({ length: Math.min(concurrency, books.length) }, () => processNext());
    await Promise.all(workers);
    if (ingested === 0) {
      idleRounds += 1;
      if (idleRounds >= 3) {
        console.warn(
          `[bookSync] Content ingestion made no progress for ${idleRounds} rounds, stopping (${books.length} books remain without chunks)`,
        );
        break;
      }
    } else {
      idleRounds = 0;
    }
    totalIngested += ingested;
  }

  return { booksIngested: totalIngested };
}

async function rechunkBooksWithShortContent({ batchSize = 20, minChunkTokens = 100, allowedTags = null } = {}) {
  let totalRechunked = 0;
  // Default scope preserves the legacy CSPC-only behavior; callers may widen it.
  const tagScope = allowedTags?.length ? allowedTags : ["CSPC_LIBRARY"];
  let skip = 0;

  while (true) {
    const books = await prisma.book.findMany({
      where: {
        OR: tagScope.map((t) => ({
          sourceTags: { array_contains: t },
        })),
      },
      include: { chunks: { select: { id: true, tokenCount: true } } },
      orderBy: { id: "asc" },
      take: batchSize,
      skip,
    });

    if (books.length === 0) break;

    const toRechunk = books.filter((b) => {
      const totalTokens = b.chunks.reduce((a, c) => a + c.tokenCount, 0);
      return totalTokens < minChunkTokens;
    });

    if (toRechunk.length === 0) {
      if (books.length < batchSize) break;
      skip += books.length;
      continue;
    }

    let rechunked = 0;
    for (const book of toRechunk) {
      try {
        await prisma.bookChunk.deleteMany({ where: { bookId: book.id } });
        const result = await ingestBookContent(book.id, [], book.description);
        if (result.chunksCreated > 0) {
          rechunked += 1;
          console.log(`[bookSync] Rechunked "${book.title}" → ${result.chunksCreated} chunks`);
        }
      } catch (err) {
        console.warn(`[bookSync] Rechunk failed for "${book.title}":`, err.message);
      }
    }
    totalRechunked += rechunked;
    skip += books.length;
  }

  return { booksRechunked: totalRechunked };
}

module.exports = { ingestContentForBooks, rechunkBooksWithShortContent };
