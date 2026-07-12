const { prisma } = require("../../../config/db");
const { Prisma } = require("../../../config/generated/prisma");
const { embedTexts } = require("./embedding.service");
const { extractTextFromUrl } = require("./contentExtractor.service");
const { chunkText } = require("./textChunker.service");
const crypto = require("crypto");

const EMBEDDING_MODEL = "Xenova/all-MiniLM-L6-v2";

async function ingestBookContent(bookId, sourceUrls = [], description = null) {
  let allText = "";

  for (const url of sourceUrls || []) {
    const result = await extractTextFromUrl(url);
    if (result?.text) {
      allText += result.text + "\n\n";
    }
  }

  if (allText.trim().length === 0 && description) {
    allText = description + "\n\n";
  }

  if (allText.trim().length === 0) return { chunksCreated: 0 };

  const chunks = chunkText(allText);
  if (chunks.length === 0) return { chunksCreated: 0 };

  const texts = chunks.map((c) => c.content);
  const vectors = await embedTexts(texts);

  let created = 0;
  for (let i = 0; i < chunks.length; i++) {
    const vecStr = `[${vectors[i].join(",")}]`;
    const chunkId = crypto.randomUUID();
    try {
      await prisma.$executeRaw(
        Prisma.sql`
          INSERT INTO book_chunk (id, "bookId", "chunkIndex", content, "tokenCount", "sourceUrl", embedding, "embeddingModel", "embeddedAt")
          VALUES (${chunkId}, ${bookId}, ${chunks[i].index}, ${chunks[i].content}, ${chunks[i].tokenCount}, ${sourceUrls[0] || null}, ${vecStr}::vector, ${EMBEDDING_MODEL}, NOW())
        `
      );
      created += 1;
    } catch (err) {
      console.warn(`[rag] Failed to insert chunk ${i} for book ${bookId}:`, err.message);
    }
  }

  return { chunksCreated: created };
}

async function searchChunks(query, { limit = 5, minSimilarity = 0.3 } = {}) {
  const { embedOne } = require("./embedding.service");
  const queryVector = await embedOne(query);
  const vecStr = `[${queryVector.join(",")}]`;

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
