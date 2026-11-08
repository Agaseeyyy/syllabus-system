"use strict";

// Does rawData.biblioId actually point at the book the row describes?
//
// The old title-match upsert wrote whichever biblio id happened to be on the
// winning record, so a row's stored biblio can belong to a different book
// entirely (found: row "Soil investigation of the Rinconada health care
// center" points at biblio 33055, which Koha holds as "Handbook for health care
// ethics committees"). Every MARC-keyed repair inherits that error, so this
// measures how widespread it is before anything writes again.
//
// Read-only. Fetches MARC for each CSPC row and compares titles.
//
// Usage (from backend/):
//   node scripts/check-biblio-alignment.js [--limit=N] [--out=path.json]

const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const ALLOWED_DATABASE = "syllabus_catalog_prod_clone_20261103";

function parseArgs(argv) {
  const args = { limit: null, out: null };
  for (const token of argv.slice(2)) {
    if (token.startsWith("--limit=")) args.limit = Number(token.split("=")[1]) || null;
    else if (token.startsWith("--out=")) args.out = token.slice("--out=".length);
    else if (token === "--help" || token === "-h") {
      console.log("Usage: node scripts/check-biblio-alignment.js [--limit=N] [--out=path.json]");
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${token}`);
      process.exit(2);
    }
  }
  return args;
}

// Compare on content words: punctuation, case and trailing ISBD marks differ
// between stored and MARC copies of the same title.
function words(value) {
  return new Set(
    String(value ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2),
  );
}

// Fraction of stored title words present in the MARC title.
function coverage(stored, marc) {
  const a = words(stored);
  if (a.size === 0) return null;
  const b = words(marc);
  let hit = 0;
  for (const w of a) if (b.has(w)) hit += 1;
  return hit / a.size;
}

const MATCH_THRESHOLD = 0.7;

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
  const { createAdaptiveConcurrencyGate } = require("../src/modules/book-sync/utils/koha-concurrency");
  const source = resolveOfficialLibrarySource();
  if (!source) throw new Error("OFFICIAL_LIBRARY_URL is not set");

  const rows = await prisma.book.findMany({
    where: { sourceTags: { array_contains: "CSPC_LIBRARY" } },
    orderBy: { id: "asc" },
    select: { id: true, title: true, subtitle: true, rawData: true, sourceUrls: true },
  });
  const candidates = rows
    .filter((r) => r.rawData?.biblioId != null && r.rawData.biblioId !== "")
    .slice(0, args.limit ?? rows.length);

  console.log(`[align] database=${database} rows=${candidates.length} (read-only)`);

  const gate = createAdaptiveConcurrencyGate();
  const buckets = { match: [], partial: [], mismatch: [], noMarc: [] };

  await Promise.all(candidates.map(async (row) => {
    const biblioId = String(row.rawData.biblioId);
    await gate.acquire();
    let outcome = "ok";
    try {
      const marc = await source.getBiblioMarc(biblioId);
      if (!marc?.title) {
        buckets.noMarc.push({ bookId: row.id, biblioId, storedTitle: row.title });
        return;
      }
      const stored = `${row.title ?? ""} ${row.subtitle ?? ""}`.trim();
      const marcTitle = `${marc.title ?? ""} ${marc.subtitle ?? ""}`.trim();
      const score = coverage(stored, marcTitle);
      const entry = {
        bookId: row.id,
        biblioId,
        storedTitle: row.title,
        marcTitle: marc.title,
        marcSubtitle: marc.subtitle,
        score,
        urls: row.sourceUrls,
      };
      if (score == null) buckets.noMarc.push(entry);
      else if (score >= MATCH_THRESHOLD) buckets.match.push(entry);
      else if (score >= 0.3) buckets.partial.push(entry);
      else buckets.mismatch.push(entry);
    } catch (err) {
      outcome = "fail";
      buckets.noMarc.push({ bookId: row.id, biblioId, error: err?.message });
    } finally {
      gate.release(outcome);
    }
  }));

  const total = candidates.length;
  const summary = {
    database,
    checked: total,
    match: buckets.match.length,
    partial: buckets.partial.length,
    mismatch: buckets.mismatch.length,
    noMarc: buckets.noMarc.length,
    mismatchRate: total ? Number(((buckets.mismatch.length / total) * 100).toFixed(1)) : 0,
  };
  console.log(JSON.stringify(summary, null, 2));
  console.log("\n--- MISMATCH SAMPLES ---");
  for (const entry of buckets.mismatch.slice(0, 10)) {
    console.log(`biblio ${entry.biblioId} | stored: ${entry.storedTitle?.slice(0, 55)}`);
    console.log(`                    marc: ${entry.marcTitle?.slice(0, 55)} (score ${entry.score?.toFixed(2)})`);
  }

  if (args.out) {
    fs.writeFileSync(args.out, JSON.stringify({ summary, ...buckets }, null, 2));
    console.log(`\n[align] report written to ${args.out}`);
  }
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(`[align] failed: ${err?.message ?? err}`);
  process.exitCode = 1;
});
