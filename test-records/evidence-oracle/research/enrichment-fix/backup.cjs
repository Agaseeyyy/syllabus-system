"use strict";
// BACKUP-FIRST: dump the ONE target book row + all its book_chunk rows at full
// fidelity (vector columns included as their exact Postgres text literals) and
// emit a verbatim-writable restore SQL file. Read-only against the DB.
// Usage: node test-records/evidence-enrichment-fix/backup.cjs
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { prisma } = require("../../backend/src/shared/lib/db");

const ROOT = __dirname;
const BOOK_ID = "cmtyr3mfv01bx0g8kat1zmoo7";
const sqlLit = value => value === null || value === undefined ? "NULL" : `'${String(value).replace(/'/g, "''")}'`;
const jsonbLit = value => value === null || value === undefined ? "NULL" : `${sqlLit(JSON.stringify(value))}::jsonb`;
const vectorLit = value => value === null || value === undefined ? "NULL" : `${sqlLit(value)}::vector`;
const tsLit = value => value === null || value === undefined ? "NULL" : `${sqlLit(value)}::timestamp`;

(async () => {
  const [book] = await prisma.$queryRawUnsafe(`
    SELECT id, title, subtitle, description, isbn10, isbn13, "publishYear", publisher, language,
           "coverUrl", "openLibraryKey", "sourceTags", "sourceUrls", "rawData",
           "lastSyncedAt"::text AS "lastSyncedAt", "createdAt"::text AS "createdAt",
           "updatedAt"::text AS "updatedAt", "embeddingModel", "embeddedAt"::text AS "embeddedAt",
           embedding::text AS embedding
    FROM book WHERE id = $1`, BOOK_ID);
  if (!book) throw new Error(`book ${BOOK_ID} not found`);
  const chunks = await prisma.$queryRawUnsafe(`
    SELECT id, "bookId", "chunkIndex", content, "tokenCount", "sourceUrl", "pageIdentity",
           "createdAt"::text AS "createdAt", embedding::text AS embedding, "searchVector"::text AS search_vector,
           "embeddingModel", "embeddedAt"::text AS "embeddedAt"
    FROM book_chunk WHERE "bookId" = $1 ORDER BY "chunkIndex"`, BOOK_ID);

  // IMPORTANT: book_chunk.search_vector is a GENERATED column; Postgres
  // recomputes it from the restored content. It is recorded for hash fidelity
  // only and never written in the restore statement.
  const restoreSql = [
    "BEGIN;",
    `UPDATE book SET title = ${sqlLit(book.title)}, subtitle = ${sqlLit(book.subtitle)},`,
    `  description = ${sqlLit(book.description)}, isbn10 = ${sqlLit(book.isbn10)}, isbn13 = ${sqlLit(book.isbn13)},`,
    `  "publishYear" = ${book.publishYear === null ? "NULL" : Number(book.publishYear)}, publisher = ${sqlLit(book.publisher)},`,
    `  language = ${sqlLit(book.language)}, "coverUrl" = ${sqlLit(book.coverUrl)}, "openLibraryKey" = ${sqlLit(book.openLibraryKey)},`,
    `  "sourceTags" = ${jsonbLit(book.sourceTags)}, "sourceUrls" = ${jsonbLit(book.sourceUrls)}, "rawData" = ${jsonbLit(book.rawData)},`,
    `  "lastSyncedAt" = ${tsLit(book.lastSyncedAt)}, "createdAt" = ${tsLit(book.createdAt)}, "updatedAt" = ${tsLit(book.updatedAt)},`,
    `  "embeddingModel" = ${sqlLit(book.embeddingModel)}, "embeddedAt" = ${tsLit(book.embeddedAt)},`,
    `  embedding = ${vectorLit(book.embedding)}`,
    `WHERE id = ${sqlLit(book.id)};`,
    "",
    `DELETE FROM book_chunk WHERE "bookId" = ${sqlLit(book.id)};`,
  ];
  if (chunks.length) {
    restoreSql.push(`INSERT INTO book_chunk (id, "bookId", "chunkIndex", content, "tokenCount", "sourceUrl", "pageIdentity", "createdAt", embedding, "embeddingModel", "embeddedAt") VALUES`);
    restoreSql.push(chunks.map(c => [
      `  (${sqlLit(c.id)}, ${sqlLit(c.bookId)}, ${Number(c.chunkIndex)}, ${sqlLit(c.content)},`,
      `   ${c.tokenCount === null ? "NULL" : Number(c.tokenCount)}, ${sqlLit(c.sourceUrl)}, ${jsonbLit(c.pageIdentity)}, ${tsLit(c.createdAt)},`,
      `   ${vectorLit(c.embedding)}, ${sqlLit(c.embeddingModel)}, ${tsLit(c.embeddedAt)})`,
    ].join("\n")).join(",\n"));
    restoreSql.push(";");
  }
  restoreSql.push("COMMIT;");
  restoreSql.push("");

  const payload = {
    kind: "full-fidelity book + book_chunk backup",
    database: "syllabus_catalog_prod_clone_20261103",
    bookId: BOOK_ID,
    capturedAt: new Date().toISOString(),
    head: "62f8496c (concurrent §115 work on top of a0b54025)",
    sha256: null,
    book,
    chunks,
    restoreSql: restoreSql.join("\n"),
  };
  payload.sha256 = crypto.createHash("sha256").update(JSON.stringify({ book, chunks })).digest("hex");

  const jsonPath = path.join(ROOT, `BACKUP-book-${BOOK_ID}.json`);
  const sqlPath = path.join(ROOT, `restore-book-${BOOK_ID}.sql`);
  fs.writeFileSync(jsonPath, JSON.stringify(payload, null, 2));
  fs.writeFileSync(sqlPath, payload.restoreSql);
  console.log(JSON.stringify({ jsonPath, sqlPath, sha256: payload.sha256, chunkCount: chunks.length,
    embeddingLen: String(book.embedding).length, rawData: book.rawData }, null, 2));
})().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
