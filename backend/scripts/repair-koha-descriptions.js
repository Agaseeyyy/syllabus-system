"use strict";

// One-shot repair of thin CSPC catalog rows from authoritative Koha MARC.
//
// Pre-fix syncs stored whitespace/abstract-less descriptions for many rows,
// dropped MARC 520/505/650, and skipped chunking books whose description was
// blank. This script walks every stored CSPC row, re-fetches MARC for the ones
// that are still thin, refreshes title/description/TOC/authors, and re-chunks.
//
// It only ever UPDATES existing rows — it never creates, merges, or deletes
// books or chunks.
//
// Usage (from backend/):
//   node scripts/repair-koha-descriptions.js --dry-run   # preview, no writes
//   node scripts/repair-koha-descriptions.js             # full run
//   node scripts/repair-koha-descriptions.js --resume    # continue after Ctrl+C
//
// It walks the whole catalog in one invocation by looping the bounded, cursor-
// based repair pass. Progress is checkpointed to
// ./scripts/.repair-koha-descriptions.state.json after every batch, so a
// cancelled or failed run resumes with --resume instead of starting over.

const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const ALLOWED_DATABASE = "syllabus_catalog_prod_clone_20261103";
const STATE_PATH = path.resolve(__dirname, ".repair-koha-descriptions.state.json");

function parseArgs(argv) {
  const args = { dryRun: false, resume: false, batchSize: 25, maxRows: 5000 };
  for (const token of argv.slice(2)) {
    if (token === "--dry-run") args.dryRun = true;
    else if (token === "--resume") args.resume = true;
    else if (token.startsWith("--batch=")) args.batchSize = Number(token.split("=")[1]) || args.batchSize;
    else if (token.startsWith("--max=")) args.maxRows = Number(token.split("=")[1]) || args.maxRows;
    else if (token === "--help" || token === "-h") {
      console.log("Usage: node scripts/repair-koha-descriptions.js [--dry-run] [--resume] [--batch=N] [--max=N]");
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${token}`);
      process.exit(2);
    }
  }
  return args;
}

function readState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_PATH, "utf8"));
  } catch {
    return null;
  }
}

function writeState(state) {
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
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

  const [candidates] = await prisma.$queryRawUnsafe(`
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
  console.log(`[repair] database=${database}`);
  console.log(`[repair] ${candidates.candidates} CSPC rows are MARC-repair candidates`);
  console.log(`[repair] mode=${args.dryRun ? "dry-run (no writes)" : "write"} batch=${args.batchSize}`);

  const previous = readState();
  let afterId = null;
  const totals = { scanned: 0, inspected: 0, repaired: 0, fetchFailures: 0, rechunked: 0 };
  if (args.resume && previous?.nextAfterId) {
    afterId = previous.nextAfterId;
    Object.assign(totals, previous.totals ?? {});
    console.log(`[repair] resuming after book id ${afterId}`);
  } else if (previous && !args.dryRun) {
    console.log("[repair] previous unfinished state found; starting over (use --resume to continue)");
  }

  const marcGate = createAdaptiveConcurrencyGate();
  let batches = 0;
  let finished = false;

  while (totals.scanned < args.maxRows) {
    const remaining = args.maxRows - totals.scanned;
    const result = await repairStoredKohaDescriptions({
      source,
      marcGate,
      limit: Math.min(args.batchSize * 2, remaining),
      batchSize: args.batchSize,
      afterId,
      rechunk: !args.dryRun,
      dryRun: args.dryRun,
    });

    for (const key of Object.keys(totals)) totals[key] += result[key] ?? 0;
    batches += 1;
    afterId = result.nextAfterId;
    finished = afterId == null;

    writeState({ nextAfterId: afterId, totals, updatedAt: new Date().toISOString() });
    console.log(
      `[repair] batch ${batches}: ${result.repaired} repaired / ${result.inspected} inspected ` +
      `(total ${totals.repaired} repaired, ${totals.fetchFailures} fetch failures, ${totals.rechunked} rechunked)`,
    );

    if (finished) break;
    if (result.inspected === 0 && result.scanned === 0) break;
  }

  if (finished) fs.rmSync(STATE_PATH, { force: true });

  const [after] = await prisma.$queryRawUnsafe(`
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
  console.log(`[repair] candidates before=${candidates.candidates} after=${after.candidates}`);
  console.log(JSON.stringify({ finished, totals, nextAfterId: afterId }, null, 2));
  if (!finished) {
    console.log("[repair] did not reach the end; rerun with --resume to continue");
  }
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(`[repair] failed: ${err?.message ?? err}`);
  process.exitCode = 1;
});
