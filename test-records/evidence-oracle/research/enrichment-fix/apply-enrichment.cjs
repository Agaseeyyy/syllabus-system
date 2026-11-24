"use strict";
// DATA-ONLY enrichment of the ONE target book. No schema change, no code change,
// no chunk writes, no draft writes. Refuses to run if the live row has drifted
// from the backup's rawData. Writes a receipt with before/after + hashes.
// Usage (once): node test-records/evidence-enrichment-fix/apply-enrichment.cjs
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { prisma } = require("../../backend/src/shared/lib/db");

const ROOT = __dirname;
const BOOK_ID = "cmtyr3mfv01bx0g8kat1zmoo7";
// Canonicalize key order: Postgres jsonb reorders object keys on storage, so a
// plain JSON.stringify hash would report a false mismatch on readback.
const canon = obj => Array.isArray(obj) ? obj.map(canon)
  : (obj && typeof obj === "object" ? Object.fromEntries(Object.keys(obj).sort().map(k => [k, canon(obj[k])])) : obj);
const hash = obj => crypto.createHash("sha256").update(JSON.stringify(canon(obj))).digest("hex");

(async () => {
  const backup = JSON.parse(fs.readFileSync(path.join(ROOT, `BACKUP-book-${BOOK_ID}.json`), "utf8"));
  const toc = JSON.parse(fs.readFileSync(path.join(ROOT, "toc-lines.json"), "utf8"));
  const payload = JSON.parse(fs.readFileSync(path.join(ROOT, "enrichment-payload.json"), "utf8"));
  payload.extractedAt = new Date().toISOString();
  payload.tableOfContents = toc.tableOfContents;
  fs.writeFileSync(path.join(ROOT, "enrichment-payload.json"), JSON.stringify(payload, null, 2));

  const [live] = await prisma.$queryRawUnsafe(`SELECT "rawData"::text AS "rawData" FROM book WHERE id = $1`, BOOK_ID);
  if (!live) throw new Error(`book ${BOOK_ID} not found`);
  const beforeRawData = JSON.parse(live.rawData);
  if (hash(beforeRawData) !== hash(backup.book.rawData)) throw new Error("live rawData drifted from BACKUP — refusing to write");

  const provenance = {
    sourceUrl: payload.sourceUrl,
    fetchedRecordUrl: payload.fetchedRecordUrl,
    license: payload.license,
    licenseId: payload.licenseId,
    licenseUrl: payload.licenseUrl,
    extractedAt: payload.extractedAt,
    method: payload.method,
    checksum: payload.checksum,
    fields: payload.fields,
    note: payload.note,
  };
  const afterRawData = {
    ...beforeRawData,
    tableOfContents: payload.tableOfContents,
    enrichment: provenance,
    tocProvenance: {
      sourceUrl: payload.sourceUrl, license: payload.license, fetchedAt: payload.extractedAt,
      checksum: payload.checksum, method: payload.method, fields: payload.fields,
    },
  };
  const chunksBefore = await prisma.$queryRawUnsafe(`SELECT id, "chunkIndex", content, "sourceUrl", "pageIdentity"::text AS pi FROM book_chunk WHERE "bookId" = $1 ORDER BY "chunkIndex"`, BOOK_ID);
  const chunkHashBefore = hash(chunksBefore);

  const count = await prisma.$executeRawUnsafe(`UPDATE book SET "rawData" = $1::jsonb WHERE id = $2`, JSON.stringify(afterRawData), BOOK_ID);
  if (count !== 1) throw new Error(`expected 1 row updated, got ${count}`);

  const [readback] = await prisma.$queryRawUnsafe(`SELECT "rawData"::text AS "rawData" FROM book WHERE id = $1`, BOOK_ID);
  const chunksAfter = await prisma.$queryRawUnsafe(`SELECT id, "chunkIndex", content, "sourceUrl", "pageIdentity"::text AS pi FROM book_chunk WHERE "bookId" = $1 ORDER BY "chunkIndex"`, BOOK_ID);
  const receipt = {
    appliedAt: new Date().toISOString(), bookId: BOOK_ID, database: "syllabus_catalog_prod_clone_20261103",
    rowsUpdated: count,
    beforeRawData, afterRawData,
    readbackMatchesPayload: hash(JSON.parse(readback.rawData)) === hash(afterRawData),
    chunksUnchanged: chunkHashBefore === hash(chunksAfter),
    chunkCount: chunksAfter.length,
    noCodeChanged: true, noSchemaChanged: true, noDraftTouched: true,
  };
  fs.writeFileSync(path.join(ROOT, "enrichment-receipt.json"), JSON.stringify(receipt, null, 2));
  console.log(JSON.stringify({ rowsUpdated: count, readbackMatchesPayload: receipt.readbackMatchesPayload,
    chunksUnchanged: receipt.chunksUnchanged, tocEntries: payload.tableOfContents.length,
    extractedAt: payload.extractedAt }, null, 2));
  if (!receipt.readbackMatchesPayload || !receipt.chunksUnchanged) process.exitCode = 2;
})().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
