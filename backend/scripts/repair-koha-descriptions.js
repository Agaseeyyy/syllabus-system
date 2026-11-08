"use strict";

// Batch 2: repopulate thin CSPC catalog rows from authoritative Koha MARC.
//
// Pre-fix syncs stored a whitespace/abstract-less description for many rows,
// dropped MARC 520/505/650, and skipped chunking books whose description was
// blank. This script re-fetches MARC per stored biblioId and refreshes the
// row's title/description/TOC/authors, then optionally re-chunks.
//
// It only ever UPDATES existing rows — it never creates, merges, or deletes
// books or chunks — so a partial run can never lose catalog content.
//
// Usage (from backend/):
//   node scripts/repair-koha-descriptions.js --dry-run
//   node scripts/repair-koha-descriptions.js --limit=50 --rechunk --dry-run
//   node scripts/repair-koha-descriptions.js --limit=50 --rechunk
//   node scripts/repair-koha-descriptions.js --after-id=<bookId> --limit=500
//
// Safety: refuses to run against any database other than the prod clone. This
// is a one-off migration helper; wire the nightly equivalent into the sync
// job if the repair needs to keep running.

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const ALLOWED_DATABASE = "syllabus_catalog_prod_clone_20261103";

function parseArgs(argv) {
  const args = {
    dryRun: false,
    limit: 200,
    batchSize: 50,
    afterId: null,
    rechunk: false,
  };
  for (const token of argv.slice(2)) {
    if (token === "--dry-run") args.dryRun = true;
    else if (token === "--rechunk") args.rechunk = true;
    else if (token.startsWith("--limit=")) args.limit = Number(token.split("=")[1]) || args.limit;
    else if (token.startsWith("--batch=")) args.batchSize = Number(token.split("=")[1]) || args.batchSize;
    else if (token.startsWith("--after-id=")) args.afterId = token.slice("--after-id=".length) || null;
    else if (token === "--help" || token === "-h") {
      console.log("Usage: node scripts/repair-koha-descriptions.js [--dry-run] [--limit=N] [--batch=N] [--after-id=ID] [--rechunk]");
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

  const { resolveOfficialLibrarySource } = require("../src/modules/book-sync/clients/koha.adapter");
  const { repairStoredKohaDescriptions } = require("../src/modules/book-sync/sources/koha.sync");
  const { createAdaptiveConcurrencyGate } = require("../src/modules/book-sync/utils/koha-concurrency");

  const source = resolveOfficialLibrarySource();
  if (!source) throw new Error("OFFICIAL_LIBRARY_URL is not set — cannot fetch MARC");

  const thin = await prisma.$queryRawUnsafe(`
    WITH cspc AS (
      SELECT b.*, (SELECT count(*) FROM "book_chunk" c WHERE c."bookId" = b.id) AS chunk_count
      FROM "book" b
      WHERE b."sourceTags" @> '["CSPC_LIBRARY"]'::jsonb
    )
    SELECT count(*)::int AS candidates
    FROM cspc
    WHERE description IS NULL
       OR btrim(description) = ''
       OR length(btrim(description)) <= 50
       OR (coalesce(jsonb_array_length(
             CASE WHEN jsonb_typeof("rawData"->'tableOfContents') = 'array' THEN "rawData"->'tableOfContents' END
           ), 0) = 0 AND length(btrim(description)) <= 200)
       OR chunk_count = 0
  `);
  console.log(`[repair] ${thin[0].candidates} CSPC rows are MARC-repair candidates (blank/stub description, weak description without TOC, or no chunks)`);
  console.log(`[repair] mode=${args.dryRun ? "dry-run" : "write"} limit=${args.limit} batch=${args.batchSize} rechunk=${args.rechunk}`);

  const result = await repairStoredKohaDescriptions({
    source,
    marcGate: createAdaptiveConcurrencyGate(),
    limit: args.limit,
    batchSize: args.batchSize,
    afterId: args.afterId,
    rechunk: args.rechunk,
    dryRun: args.dryRun,
  });

  const samples = result.results.slice(0, 5).map((r) => (r.before !== undefined ? r.before : r.title));
  console.log(JSON.stringify({ summary: result.summary, nextAfterId: result.nextAfterId, samples }, null, 2));
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(`[repair] failed: ${err?.message ?? err}`);
  process.exitCode = 1;
});
