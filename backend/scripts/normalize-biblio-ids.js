"use strict";

// One-time: store rawData.biblioId as text on every CSPC row.
//
// Two ingestion paths disagreed on the type — the Koha items API returns an
// integer, while the MARC path and OPAC URL regexes produce strings — so 4,675
// rows held a JSON number. Prisma JSON `equals` cannot match a number against
// a string, which silently disabled biblioId-based matching for those rows.
//
// Idempotent: rows already holding text are untouched.
//
// Usage (from backend/):
//   node scripts/normalize-biblio-ids.js --dry-run
//   node scripts/normalize-biblio-ids.js

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const ALLOWED_DATABASE = "syllabus_catalog_prod_clone_20261103";

function parseArgs(argv) {
  const args = { dryRun: false };
  for (const token of argv.slice(2)) {
    if (token === "--dry-run") args.dryRun = true;
    else if (token === "--help" || token === "-h") {
      console.log("Usage: node scripts/normalize-biblio-ids.js [--dry-run]");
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

  const [{ current_database: database }] = await prisma.$queryRawUnsafe(
    "SELECT current_database() AS current_database",
  );
  if (database !== ALLOWED_DATABASE) {
    await prisma.$disconnect();
    throw new Error(`Refusing to run: connected to "${database}", expected "${ALLOWED_DATABASE}"`);
  }

  const [before] = await prisma.$queryRawUnsafe(`
    SELECT
      count(*) FILTER (WHERE jsonb_typeof("rawData"->'biblioId') = 'number')::int AS numeric_ids,
      count(*) FILTER (WHERE jsonb_typeof("rawData"->'biblioId') = 'string')::int AS text_ids
    FROM "book" WHERE "sourceTags" @> '["CSPC_LIBRARY"]'::jsonb
  `);
  console.log(`[biblioId] before: ${before.numeric_ids} numeric, ${before.text_ids} text`);
  console.log(`[biblioId] mode=${args.dryRun ? "dry-run (no writes)" : "write"}`);

  if (!args.dryRun) {
    await prisma.$executeRawUnsafe(`
      UPDATE "book"
      SET "rawData" = jsonb_set("rawData", '{biblioId}', to_jsonb("rawData"->>'biblioId'), true),
          "updatedAt" = NOW()
      WHERE "sourceTags" @> '["CSPC_LIBRARY"]'::jsonb
        AND jsonb_typeof("rawData"->'biblioId') = 'number'
    `);
  }

  const [after] = await prisma.$queryRawUnsafe(`
    SELECT
      count(*) FILTER (WHERE jsonb_typeof("rawData"->'biblioId') = 'number')::int AS numeric_ids,
      count(*) FILTER (WHERE jsonb_typeof("rawData"->'biblioId') = 'string')::int AS text_ids
    FROM "book" WHERE "sourceTags" @> '["CSPC_LIBRARY"]'::jsonb
  `);
  console.log(JSON.stringify({ before, after, mode: args.dryRun ? "dry-run" : "write" }, null, 2));
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(`[biblioId] failed: ${err?.message ?? err}`);
  process.exitCode = 1;
});
