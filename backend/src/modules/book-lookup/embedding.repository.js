const { Prisma } = require("../../shared/lib/db/generated/prisma");
const { prisma } = require("../../shared/lib/db");


function vectorToString(vec) {
  return `[${vec.join(",")}]`;
}


async function findBooksMissingEmbeddings(limit = 100, allowedTags = null) {
  const safeLimit = Math.max(1, Math.min(limit, 1000));
  const tagFilter =
    Array.isArray(allowedTags) && allowedTags.length > 0
      ? Prisma.sql`AND (${Prisma.join(
          allowedTags.map((t) => Prisma.sql`b."sourceTags"::jsonb ? ${t}`),
          " OR ",
        )})`
      : Prisma.empty;

  const rows = await prisma.$queryRaw(
    Prisma.sql`
      SELECT
        b.id,
        b.title,
        b.subtitle,
        b.description,
        b.publisher,
        b.isbn13,
        b."sourceTags"
      FROM book b
      WHERE b.embedding IS NULL
      ${tagFilter}
      LIMIT ${safeLimit}
    `
  );

  return rows;
}


async function updateBookEmbedding(bookId, vector, model) {
  const vecStr = vectorToString(vector);

  await prisma.$executeRaw(
    Prisma.sql`
      UPDATE book
      SET
        embedding        = ${vecStr}::vector,
        "embeddingModel"   = ${model},
        "embeddedAt"       = NOW()
      WHERE id = ${bookId}
    `
  );
}


async function updateAuthorEmbedding(authorId, vector, model) {
  const vecStr = vectorToString(vector);

  await prisma.$executeRaw(
    Prisma.sql`
      UPDATE author
      SET
        embedding        = ${vecStr}::vector,
        "embeddingModel"   = ${model},
        "embeddedAt"       = NOW()
      WHERE id = ${authorId}
    `
  );
}


async function findBooksByVectorSimilarity(queryVector, { limit = 10, minSimilarity, sourceTag, requireChunks = false } = {}) {
  const safeLimit = Math.max(1, Math.min(limit, 100));
  // Default similarity floor keeps lookupBook results relevant; override with
  // BOOK_MIN_SIMILARITY env var.
  const effectiveMin =
    minSimilarity ??
    (process.env.BOOK_MIN_SIMILARITY !== undefined && process.env.BOOK_MIN_SIMILARITY !== ""
      ? Number(process.env.BOOK_MIN_SIMILARITY)
      : 0.25);
  const vecStr = vectorToString(queryVector);
  // Optional jsonb tag filter (e.g. "CSPC_LIBRARY" to scope a search to the
  // campus library's holdings).
  const tagFilter = sourceTag ? Prisma.sql`AND b."sourceTags"::jsonb ? ${sourceTag}` : Prisma.empty;
  // Optional: only books whose CONTENT is in the vector store — guarantees
  // every returned candidate can be topic-verified (thin catalog records with
  // no chunks would otherwise occupy citation slots nothing can validate).
  const chunkFilter = requireChunks ? Prisma.sql`AND EXISTS (SELECT 1 FROM book_chunk bc WHERE bc."bookId" = b.id)` : Prisma.empty;

  const rows = await prisma.$queryRaw(
    Prisma.sql`
      SELECT
        b.id,
        b.title,
        b.isbn13,
        1 - (b.embedding <=> ${vecStr}::vector) AS similarity
      FROM book b
      WHERE
        b.embedding IS NOT NULL
        AND 1 - (b.embedding <=> ${vecStr}::vector) >= ${effectiveMin}
        ${tagFilter}
        ${chunkFilter}
      ORDER BY
        b.embedding <=> ${vecStr}::vector
      LIMIT ${safeLimit}
    `
  );

  return rows;
}


module.exports = {
  findBooksMissingEmbeddings,
  updateBookEmbedding,
  updateAuthorEmbedding,
  findBooksByVectorSimilarity,
  vectorToString,
};
