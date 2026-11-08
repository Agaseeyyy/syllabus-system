"use strict";

// Collapse duplicate CSPC rows that share a biblio id.
//
// The catalog holds pairs of rows for the same biblio id (two imports of one
// record, differing only in trailing punctuation or which pass filled the
// description). Patching those in place means choosing a "richer" row and
// losing the other's text — an arbitrary judgment. Instead the duplicates are
// deleted; the repair pass re-creates each from authoritative MARC afterwards,
// so every surviving row is a clean rebuild rather than a merge.
//
// Keeps the oldest row per biblio (the original import) and deletes the rest.
// The kept rows are then re-ingested from MARC by repair-koha-descriptions.js.
//
// Usage (from backend/):
//   node scripts/dedupe-koha-biblio-rows.js --dry-run
//   node scripts/dedupe-koha-biblio-rows.js
//   node scripts/dedupe-koha-biblio-rows.js --keep=oldest|newest

const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const ALLOWED_DATABASE = "syllabus_catalog_prod_clone_20261103";
const STATE_PATH = path.resolve(__dirname, ".dedupe-koha-biblio.state.json");

function parseArgs(argv) {
  const args = { dryRun: false, keep: "oldest", out: null };
  for (const token of argv.slice(2)) {
    if (token === "--dry-run") args.dryRun = true;
    else if (token.startsWith("--keep=")) args.keep = token.slice("--keep=".length);
    else if (token.startsWith("--out=")) args.out = token.slice("--out=".length);
    else if (token === "--help" || token === "-h") {
      console.log("Usage: node scripts/dedupe-koha-biblio-rows.js [--dry-run] [--keep=oldest|newest] [--out=path.json]");
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${token}`);
      process.exit(2);
    }
  }
  if (!["oldest", "newest"].includes(args.keep)) {
    console.error(`--keep must be oldest or newest, got "${args.keep}"`);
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

  const rows = await prisma.book.findMany({
    where: { sourceTags: { array_contains: "CSPC_LIBRARY" } },
    select: {
      id: true,
      title: true,
      isbn13: true,
      description: true,
      rawData: true,
      createdAt: true,
    },
    orderBy: { createdAt: "asc" },
  });

  const groups = new Map();
  for (const row of rows) {
    const biblioId = row.rawData?.biblioId;
    if (biblioId == null || biblioId === "") continue; // no identity to group on
    const key = String(biblioId);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  const plan = [];
  for (const [biblioId, twins] of groups) {
    if (twins.length < 2) continue;
    const ordered = twins
      .slice()
      .sort((a, b) => (args.keep === "oldest"
        ? a.createdAt - b.createdAt
        : b.createdAt - a.createdAt));
    const keep = ordered[0];
    const drop = ordered.slice(1);
    plan.push({
      biblioId,
      keepId: keep.id,
      keepCreatedAt: keep.createdAt.toISOString(),
      drop: drop.map((d) => ({
        id: d.id,
        createdAt: d.createdAt.toISOString(),
        title: d.title,
        isbn13: d.isbn13,
        descriptionLength: d.description?.length ?? 0,
      })),
    });
  }

  const summary = {
    database,
    keep: args.keep,
    mode: args.dryRun ? "dry-run" : "write",
    duplicateGroups: plan.length,
    rowsToDelete: plan.reduce((n, p) => n + p.drop.length, 0),
    rowsKept: plan.length,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (args.out) fs.writeFileSync(args.out, JSON.stringify({ summary, plan }, null, 2));

  if (args.dryRun) {
    console.log("[dedupe] dry run — nothing deleted");
    await prisma.$disconnect();
    return;
  }

  const dropIds = plan.flatMap((p) => p.drop.map((d) => d.id));
  fs.writeFileSync(STATE_PATH, JSON.stringify({ droppedAt: new Date().toISOString(), ...summary, dropIds }, null, 2));

  // Carry an ISBN forward before deleting: some duplicate rows are the only one
  // holding it. The kept row is re-ingested from MARC afterwards, so this is a
  // safety net, not the source of truth.
  let isbnsCarried = 0;
  for (const entry of plan) {
    const droppedIsbn = entry.drop.find((d) => d.isbn13)?.isbn13;
    if (!droppedIsbn) continue;
    const keep = await prisma.book.findUnique({ where: { id: entry.keepId }, select: { isbn13: true } });
    if (keep?.isbn13) continue;
    await prisma.book.update({ where: { id: entry.keepId }, data: { isbn13: droppedIsbn } });
    isbnsCarried += 1;
  }
  if (isbnsCarried > 0) console.log(`[dedupe] carried ${isbnsCarried} ISBN(s) from duplicate rows onto the kept row`);

  let deleted = 0;
  const BATCH = 200;
  for (let i = 0; i < dropIds.length; i += BATCH) {
    const batch = dropIds.slice(i, i + BATCH);
    // book_chunk cascades on delete.
    const result = await prisma.book.deleteMany({ where: { id: { in: batch } } });
    deleted += result.count;
    console.log(`[dedupe] deleted ${deleted}/${dropIds.length}`);
  }

  const [after] = await prisma.$queryRawUnsafe(`
    SELECT
      count(*)::int AS cspc_rows,
      (SELECT count(*)::int FROM (
        SELECT "rawData"->>'biblioId' FROM "book"
        WHERE "sourceTags" @> '["CSPC_LIBRARY"]'::jsonb
        GROUP BY 1 HAVING count(*) > 1
      ) d) AS remaining_dup_groups
    FROM "book" WHERE "sourceTags" @> '["CSPC_LIBRARY"]'::jsonb
  `);
  console.log(JSON.stringify({ deleted, ...after }, null, 2));
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(`[dedupe] failed: ${err?.message ?? err}`);
  process.exitCode = 1;
});
