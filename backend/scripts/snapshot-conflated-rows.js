"use strict";

// Batch 3, step 1: snapshot every row that the conflated-row split will
// delete, so the pre-split state survives outside the database.
//
// Read-only against the DB. Writes one JSON file. Nothing is deleted here.
//
// Usage (from backend/):
//   node scripts/snapshot-conflated-rows.js --out=path.json
//   node scripts/snapshot-conflated-rows.js --out=path.json --from-audit=path.json

const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const ALLOWED_DATABASE = "syllabus_catalog_prod_clone_20261103";
const DEFAULT_AUDIT = "/tmp/opencode/book-catalog-investigation/conflated-all.json";

function parseArgs(argv) {
  const args = { out: null, fromAudit: DEFAULT_AUDIT };
  for (const token of argv.slice(2)) {
    if (token.startsWith("--out=")) args.out = token.slice("--out=".length);
    else if (token.startsWith("--from-audit=")) args.fromAudit = token.slice("--from-audit=".length);
    else if (token === "--help" || token === "-h") {
      console.log("Usage: node scripts/snapshot-conflated-rows.js --out=path.json [--from-audit=path.json]");
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${token}`);
      process.exit(2);
    }
  }
  if (!args.out) {
    console.error("--out is required");
    process.exit(2);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv);
  const { prisma } = require("../src/shared/lib/db");

  const [{ current_database: database }] = await prisma.$queryRawUnsafe(
    "SELECT current_database() AS current_database",
  );
  if (database !== ALLOWED_DATABASE) {
    await prisma.$disconnect();
    throw new Error(`Refusing to run: connected to "${database}", expected "${ALLOWED_DATABASE}"`);
  }

  const audit = JSON.parse(fs.readFileSync(args.fromAudit, "utf8"));
  const splitRows = [...audit.distinct_works, ...audit.same_work_multi_isbn];
  const ids = splitRows.map((r) => r.bookId);
  if (ids.length === 0) throw new Error("audit contains no rows to split");

  const rows = await prisma.book.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      title: true,
      subtitle: true,
      description: true,
      isbn10: true,
      isbn13: true,
      publishYear: true,
      publisher: true,
      language: true,
      coverUrl: true,
      openLibraryKey: true,
      sourceTags: true,
      sourceUrls: true,
      rawData: true,
      lastSyncedAt: true,
      createdAt: true,
      updatedAt: true,
      authors: { select: { name: true, openLibraryKey: true } },
    },
  });

  // pageIdentity is an Unsupported() column (jsonb evidence), so chunks are
  // read raw rather than through the Prisma select.
  const chunkRows = await prisma.$queryRawUnsafe(
    `SELECT "bookId", "chunkIndex", content, "tokenCount", "sourceUrl", "pageIdentity"
     FROM book_chunk WHERE "bookId" = ANY($1::text[]) ORDER BY "bookId", "chunkIndex" ASC`,
    ids,
  );
  const chunksByBook = new Map();
  for (const chunk of chunkRows) {
    if (!chunksByBook.has(chunk.bookId)) chunksByBook.set(chunk.bookId, []);
    chunksByBook.get(chunk.bookId).push({
      chunkIndex: chunk.chunkIndex,
      content: chunk.content,
      tokenCount: chunk.tokenCount,
      sourceUrl: chunk.sourceUrl,
      pageIdentity: chunk.pageIdentity ?? null,
    });
  }

  const plannedBiblios = new Map();
  for (const row of splitRows) {
    plannedBiblios.set(row.bookId, row.urls.map((u) => String(u.biblio)));
  }

  const snapshot = {
    takenAt: new Date().toISOString(),
    database,
    sourceAudit: args.fromAudit,
    counts: { requested: ids.length, found: rows.length },
    rows: rows.map((row) => ({
      ...row,
      chunks: chunksByBook.get(row.id) ?? [],
      plannedBiblios: plannedBiblios.get(row.id) ?? [],
    })),
  };

  fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
  fs.writeFileSync(args.out, JSON.stringify(snapshot, null, 2));

  const chunkTotal = rows.reduce((n, r) => n + (chunksByBook.get(r.id)?.length ?? 0), 0);
  console.log(JSON.stringify({
    out: args.out,
    rows: rows.length,
    chunks: chunkTotal,
    missing: ids.length - rows.length,
  }, null, 2));
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(`[snapshot] failed: ${err?.message ?? err}`);
  process.exitCode = 1;
});
