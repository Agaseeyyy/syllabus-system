const { Prisma } = require("../../../config/generated/prisma");
const { prisma } = require("../../../config/db");


function vectorToString(vec) {
  return `[${vec.join(",")}]`;
}


async function findBooksMissingEmbeddings(limit = 100) {
  const safeLimit = Math.max(1, Math.min(limit, 1000));

  const rows = await prisma.$queryRaw(
    Prisma.sql`
      SELECT
        b.id,
        b.title,
        b.subtitle,
        b.description,
        b.publisher,
        b.isbn13
      FROM book b
      WHERE b.embedding IS NULL
      LIMIT ${safeLimit}
    `
  );

  return rows;
}


async function findAuthorsMissingEmbeddings(limit = 100) {
  const safeLimit = Math.max(1, Math.min(limit, 1000));

  const rows = await prisma.$queryRaw(
    Prisma.sql`
      SELECT
        a.id,
        a.name,
        a."normalizedName"
      FROM author a
      WHERE a.embedding IS NULL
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


async function findBooksByVectorSimilarity(queryVector, { limit = 10, minSimilarity = 0 } = {}) {
  const safeLimit = Math.max(1, Math.min(limit, 100));
  const vecStr = vectorToString(queryVector);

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
        AND 1 - (b.embedding <=> ${vecStr}::vector) >= ${minSimilarity}
      ORDER BY
        b.embedding <=> ${vecStr}::vector
      LIMIT ${safeLimit}
    `
  );

  return rows;
}


module.exports = {
  findBooksMissingEmbeddings,
  findAuthorsMissingEmbeddings,
  updateBookEmbedding,
  updateAuthorEmbedding,
  findBooksByVectorSimilarity,
  vectorToString,
};
