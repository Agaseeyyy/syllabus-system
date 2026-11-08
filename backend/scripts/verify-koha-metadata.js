"use strict";

// Full MARC re-verification of CSPC scalar metadata.
//
// Nothing ever compared stored ISBN / publisher / year / authors against the
// library's own MARC record, so rows imported by the old title-union upsert
// still carry another book's ISBN (found: biblio 29678 stored 9786210403800,
// MARC says 9786214780204, publisher REX vs EDRIC).
//
// Fetches MARC for every CSPC row that has a biblio id, compares the scalar
// fields, and (unless --dry-run) corrects them from MARC. Descriptions are not
// touched here — the repair pass owns those.
//
// MARC wins whenever MARC has a value. Where MARC is silent the stored value is
// kept (never blanked).
//
// Usage (from backend/):
//   node scripts/verify-koha-metadata.js --dry-run
//   node scripts/verify-koha-metadata.js

const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const ALLOWED_DATABASE = "syllabus_catalog_prod_clone_20261103";
const STATE_PATH = path.resolve(__dirname, ".verify-koha-metadata.state.json");

function parseArgs(argv) {
  const args = { dryRun: false, batchSize: 400, limit: null, out: null };
  for (const token of argv.slice(2)) {
    if (token === "--dry-run") args.dryRun = true;
    else if (token.startsWith("--limit=")) args.limit = Number(token.split("=")[1]) || null;
    else if (token.startsWith("--out=")) args.out = token.slice("--out=".length);
    else if (token === "--help" || token === "-h") {
      console.log("Usage: node scripts/verify-koha-metadata.js [--dry-run] [--limit=N] [--out=path.json]");
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${token}`);
      process.exit(2);
    }
  }
  return args;
}

function normalize(value) {
  return String(value ?? "").replace(/\s+/g, " ").replace(/[.,;:]+$/, "").trim().toLowerCase();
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
  const { createAdaptiveConcurrencyGate } = require("../src/modules/book-sync/utils/koha-concurrency");
  const { normalizeAuthorName } = require("../src/modules/book-sync/utils/book-sync.utils");

  const source = resolveOfficialLibrarySource();
  if (!source) throw new Error("OFFICIAL_LIBRARY_URL is not set — cannot fetch MARC");

  const rows = await prisma.book.findMany({
    where: { sourceTags: { array_contains: "CSPC_LIBRARY" } },
    orderBy: { id: "asc" },
    select: {
      id: true,
      title: true,
      isbn13: true,
      isbn10: true,
      publisher: true,
      publishYear: true,
      rawData: true,
      authors: { select: { name: true } },
    },
  });

  const candidates = rows
    .filter((r) => r.rawData?.biblioId != null && r.rawData.biblioId !== "")
    .slice(0, args.limit ?? rows.length);

  console.log(`[verify] database=${database} mode=${args.dryRun ? "dry-run (no writes)" : "write"} rows=${candidates.length}`);

  const gate = createAdaptiveConcurrencyGate();
  const divergences = [];
  const updates = [];

  await Promise.all(candidates.map(async (row) => {
    const biblioId = String(row.rawData.biblioId);
    await gate.acquire();
    let outcome = "ok";
    try {
      const marc = await source.getBiblioMarc(biblioId);
      if (!marc) {
        outcome = "fail";
        return;
      }
      const changes = {};
      const notes = [];

      if (marc.isbn13 && marc.isbn13 !== row.isbn13) {
        changes.isbn13 = marc.isbn13;
        if (row.isbn13) notes.push(`isbn13 ${row.isbn13} -> ${marc.isbn13}`);
      }
      if (marc.isbn10 && marc.isbn10 !== row.isbn10) {
        changes.isbn10 = marc.isbn10;
        if (row.isbn10) notes.push(`isbn10 ${row.isbn10} -> ${marc.isbn10}`);
      }
      if (marc.publisher && normalize(marc.publisher) !== normalize(row.publisher)) {
        changes.publisher = marc.publisher;
        if (row.publisher) notes.push(`publisher "${row.publisher}" -> "${marc.publisher}"`);
      }
      // Only correct a stored year when MARC has a publication-derived one and
      // they disagree; an item-callnumber guess must not override MARC.
      if (marc.publishYear && marc.publishYearSource === "publication" && row.publishYear !== marc.publishYear) {
        changes.publishYear = marc.publishYear;
        if (row.publishYear) notes.push(`year ${row.publishYear} -> ${marc.publishYear}`);
      }

      const marcAuthors = (marc.authors || []).map((a) => normalizeAuthorName(a.name)).filter(Boolean);
      const storedAuthors = new Set(row.authors.map((a) => normalizeAuthorName(a.name)));
      const missingAuthors = (marc.authors || []).filter(
        (a) => normalizeAuthorName(a.name) && !storedAuthors.has(normalizeAuthorName(a.name)),
      );
      if (missingAuthors.length > 0 && row.authors.length > 0) {
        notes.push(`authors missing: ${missingAuthors.map((a) => a.name).join("; ")}`);
      }

      if (notes.length > 0) {
        divergences.push({ bookId: row.id, biblioId, title: row.title, notes });
      }
      if (Object.keys(changes).length > 0) {
        updates.push({ bookId: row.id, biblioId, title: row.title, changes, addAuthors: missingAuthors.length > 0 && row.authors.length > 0 ? missingAuthors : [] });
      }
    } catch (err) {
      outcome = "fail";
      console.warn(`[verify] MARC fetch failed for biblio ${biblioId}: ${err?.message}`);
    } finally {
      gate.release(outcome);
    }
  }));

  const summary = {
    database,
    mode: args.dryRun ? "dry-run" : "write",
    checked: candidates.length,
    rowsDiverging: divergences.length,
    isbn13Changes: updates.filter((u) => u.changes.isbn13).length,
    publisherChanges: updates.filter((u) => u.changes.publisher).length,
    yearChanges: updates.filter((u) => u.changes.publishYear).length,
    authorGaps: updates.filter((u) => u.addAuthors.length > 0).length,
  };
  console.log(JSON.stringify(summary, null, 2));

  if (args.out) {
    fs.writeFileSync(args.out, JSON.stringify({ summary, divergences, updates }, null, 2));
    console.log(`[verify] report written to ${args.out}`);
  }

  if (args.dryRun) {
    console.log("[verify] dry run — nothing changed");
    await prisma.$disconnect();
    return;
  }

  fs.writeFileSync(STATE_PATH, JSON.stringify({ ranAt: new Date().toISOString(), ...summary }, null, 2));
  let applied = 0;
  for (const entry of updates) {
    try {
      await prisma.book.update({
        where: { id: entry.bookId },
        data: entry.changes,
      });
      applied += 1;
    } catch (err) {
      console.warn(`[verify] update failed for ${entry.bookId}: ${err?.message}`);
    }
  }
  console.log(`[verify] applied ${applied}/${updates.length} corrections`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(`[verify] failed: ${err?.message ?? err}`);
  process.exitCode = 1;
});
