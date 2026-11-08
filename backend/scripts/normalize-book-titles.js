"use strict";

// One-shot cleanup of trailing ISBD punctuation left in stored titles and
// subtitles ("Title :", "Title /", "Title ,"). Import-time normalization
// already prevents new ones; this fixes the rows imported before it.
//
// Only touches title/subtitle. Never creates, merges, or deletes rows.
// Idempotent: a second run finds nothing left to change.
//
// Usage (from backend/):
//   node scripts/normalize-book-titles.js --dry-run
//   node scripts/normalize-book-titles.js

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const ALLOWED_DATABASE = "syllabus_catalog_prod_clone_20261103";

function parseArgs(argv) {
  const args = { dryRun: false, batchSize: 500 };
  for (const token of argv.slice(2)) {
    if (token === "--dry-run") args.dryRun = true;
    else if (token.startsWith("--batch=")) args.batchSize = Number(token.split("=")[1]) || args.batchSize;
    else if (token === "--help" || token === "-h") {
      console.log("Usage: node scripts/normalize-book-titles.js [--dry-run] [--batch=N]");
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${token}`);
      process.exit(2);
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv);
  const { prisma } = require("../src/shared/lib/db");
  const { stripTitlePunctuation } = require("../src/modules/book-sync/utils/book-sync.utils");

  const [{ current_database: database }] = await prisma.$queryRawUnsafe(
    "SELECT current_database() AS current_database",
  );
  if (database !== ALLOWED_DATABASE) {
    await prisma.$disconnect();
    throw new Error(`Refusing to run: connected to "${database}", expected "${ALLOWED_DATABASE}"`);
  }

  console.log(`[titles] mode=${args.dryRun ? "dry-run (no writes)" : "write"}`);

  let cursor = null;
  let scanned = 0;
  let updated = 0;
  const samples = [];

  while (true) {
    const rows = await prisma.book.findMany({
      where: {
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      orderBy: { id: "asc" },
      take: args.batchSize,
      select: { id: true, title: true, subtitle: true },
    });
    if (rows.length === 0) break;

    for (const row of rows) {
      scanned += 1;
      const title = stripTitlePunctuation(row.title);
      const subtitle = row.subtitle == null ? null : stripTitlePunctuation(row.subtitle);
      if (!title) continue;
      const unchanged = title === row.title && subtitle === (row.subtitle ?? null);
      if (unchanged) continue;

      if (samples.length < 10) samples.push({ before: row.title, after: title, subtitleBefore: row.subtitle, subtitleAfter: subtitle });
      if (args.dryRun) {
        updated += 1;
        continue;
      }
      // Guard the update so a concurrent sync cannot have us rewrite a row
      // whose title changed since it was read.
      const result = await prisma.book.updateMany({
        where: { id: row.id, title: row.title },
        data: { title, ...(subtitle !== row.subtitle ? { subtitle } : {}) },
      });
      if (result.count > 0) updated += 1;
    }

    cursor = rows[rows.length - 1].id;
  }

  console.log(JSON.stringify({ scanned, updated, samples }, null, 2));
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(`[titles] failed: ${err?.message ?? err}`);
  process.exitCode = 1;
});
