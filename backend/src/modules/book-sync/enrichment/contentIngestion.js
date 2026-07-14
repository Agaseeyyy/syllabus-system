const { prisma } = require("../../../config/db");
const { ingestBookContent } = require("../../book-lookup/infrastructure/rag");

async function ingestContentForBooks({ batchSize = 50, concurrency = 3 } = {}) {
  const books = await prisma.book.findMany({
    where: {
      chunks: { none: {} },
      OR: [
        { description: { not: null } },
        { sourceUrls: { not: [] } },
      ],
    },
    take: batchSize,
  });

  if (books.length === 0) return { booksIngested: 0 };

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

  return { booksIngested: ingested };
}

async function rechunkBooksWithShortContent({ batchSize = 20, minChunkTokens = 100 } = {}) {
  const books = await prisma.book.findMany({
    where: {
      sourceTags: { equals: ["CSPC_LIBRARY"] },
    },
    include: { chunks: { select: { id: true, tokenCount: true } } },
    take: batchSize,
  });

  const toRechunk = books.filter((b) => {
    const totalTokens = b.chunks.reduce((a, c) => a + c.tokenCount, 0);
    return totalTokens < minChunkTokens;
  });

  if (toRechunk.length === 0) return { booksRechunked: 0 };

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

  return { booksRechunked: rechunked };
}

module.exports = { ingestContentForBooks, rechunkBooksWithShortContent };
