"use strict";
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const { prisma } = require("../../backend/src/shared/lib/db");
const ID = "cmtyr3mfv01bx0g8kat1zmoo7";
(async () => {
  const [book] = await prisma.$queryRawUnsafe(
    `SELECT id, title, subtitle, description, isbn10, isbn13, "publishYear", publisher, language, "coverUrl", "openLibraryKey", "sourceTags", "sourceUrls", "rawData", "lastSyncedAt", "createdAt", "updatedAt", "embeddingModel", "embeddedAt", (embedding IS NOT NULL) AS has_embedding FROM book WHERE id = $1`, ID);
  const chunks = await prisma.$queryRawUnsafe(
    `SELECT id, "bookId", "chunkIndex", content, "tokenCount", "sourceUrl", "pageIdentity", "createdAt", "embeddingModel", "embeddedAt", (embedding IS NOT NULL) AS has_embedding FROM book_chunk WHERE "bookId" = $1 ORDER BY "chunkIndex"`, ID);
  console.log(JSON.stringify({ book, chunkCount: chunks.length, chunks: chunks.map(c => ({ ...c, content: String(c.content).slice(0, 200) })) }, null, 2));
})().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
