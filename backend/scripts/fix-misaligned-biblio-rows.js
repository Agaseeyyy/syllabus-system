"use strict";

// Correct CSPC rows whose rawData.biblioId points at a different book.
//
// check-biblio-alignment.js found 10 such rows out of 6,787 (0.15%). They are a
// chain shift: each row took the next record's biblio id, so the stored title
// and the MARC title disagree completely.
//
//   re-point  the book exists in Koha under another biblio -> move the row onto
//             that biblio and refresh its metadata from MARC
//   delete    the book does not exist in Koha at all -> the row is an orphan
//             pretending to be another record; delete it (none are cited by a
//             saved syllabus — verified before this script was written)
//
// The mapping below is the result of a title search against the live Koha API,
// not a guess. Anything not listed is left untouched.
//
// Usage (from backend/):
//   node scripts/fix-misaligned-biblio-rows.js --dry-run
//   node scripts/fix-misaligned-biblio-rows.js

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const ALLOWED_DATABASE = "syllabus_catalog_prod_clone_20261103";
const OPAC_PATH = "/cgi-bin/koha/opac-detail.pl";

// Confirmed by title search against library.cspc.edu.ph on 2026-11-09.
const REPOINT = [
  { bookId: "cmtj8e8bt000g5v8ksjodw2tu", fromBiblio: "33063", toBiblio: "33066", expect: "publication manual of the american psychological" },
  { bookId: "cmuye0qnn000l4k8kw3h04r1f", fromBiblio: "33066", toBiblio: "33493", expect: "theory, practice, and trends in human services" },
  { bookId: "cmuye0pib000f4k8k9uk0nuqh", fromBiblio: "33067", toBiblio: "33490", expect: "behavior modification" },
  { bookId: "cmuye0oxu000b4k8k7yi9wbfy", fromBiblio: "33068", toBiblio: "33488", expect: "understanding psychological disorders" },
];

// Theses absent from Koha: no MARC record exists, so the row cannot be
// verified or repaired. Verified as uncited by any saved syllabus.
const DELETE = [
  { bookId: "cmtj8eg1f000r5v8ksn1w77gw", biblio: "33055", expect: "soil investigation" },
  { bookId: "cmtj8eezt000h5v8kkpw45qbf", biblio: "33056", expect: "emergency operations center" },
  { bookId: "cmtj8ef1l000l5v8kz9ib8l4n", biblio: "33057", expect: "reconstruction of roadway" },
  { bookId: "cmtj8eezx000j5v8ktl7lbyzv", biblio: "33058", expect: "briquette" },
  { bookId: "cmtj8e8bh000e5v8kkgcayim1", biblio: "33059", expect: "pavement design" },
  { bookId: "cmtj8e7y3000b5v8kkwwd0z48", biblio: "33060", expect: "slope protection" },
];

function parseArgs(argv) {
  const args = { dryRun: false };
  for (const token of argv.slice(2)) {
    if (token === "--dry-run") args.dryRun = true;
    else if (token === "--help" || token === "-h") {
      console.log("Usage: node scripts/fix-misaligned-biblio-rows.js [--dry-run]");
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
  const { mergeMarcDetail } = require("../src/modules/book-sync/utils/koha-record-merge");
  const source = resolveOfficialLibrarySource();
  if (!source) throw new Error("OFFICIAL_LIBRARY_URL is not set — cannot fetch MARC");
  const base = (process.env.OFFICIAL_LIBRARY_URL || "").replace(/\/$/, "");

  console.log(`[fix] database=${database} mode=${args.dryRun ? "dry-run (no writes)" : "write"}`);

  const results = [];

  for (const entry of REPOINT) {
    const row = await prisma.book.findUnique({
      where: { id: entry.bookId },
      select: { id: true, title: true, rawData: true, sourceUrls: true, authors: { select: { name: true } } },
    });
    if (!row) {
      results.push({ ...entry, action: "repoint", status: "row-missing" });
      continue;
    }
    if (String(row.rawData?.biblioId) !== entry.fromBiblio) {
      results.push({ ...entry, action: "repoint", status: `biblio-changed (now ${row.rawData?.biblioId})` });
      continue;
    }
    // Guard: the row must actually be the book we think it is.
    if (!row.title.toLowerCase().includes(entry.expect)) {
      results.push({ ...entry, action: "repoint", status: `title-guard-failed ("${row.title}")` });
      continue;
    }

    const marc = await source.getBiblioMarc(entry.toBiblio);
    if (!marc) {
      results.push({ ...entry, action: "repoint", status: "no-marc" });
      continue;
    }
    if (!String(marc.title ?? "").toLowerCase().includes(entry.expect)) {
      results.push({ ...entry, action: "repoint", status: `marc-title-mismatch ("${marc.title}")` });
      continue;
    }

    const raw = {
      title: row.title,
      subtitle: null,
      description: null,
      authors: row.authors,
      isbn13: null,
      isbn10: null,
      publisher: null,
      publishYear: null,
      rawData: { biblioId: entry.toBiblio },
      sourceUrls: [],
    };
    mergeMarcDetail(raw, marc);

    if (!args.dryRun) {
      await prisma.book.update({
        where: { id: row.id },
        data: {
          title: raw.title,
          subtitle: raw.subtitle,
          isbn13: raw.isbn13,
          isbn10: raw.isbn10,
          publisher: raw.publisher,
          publishYear: raw.publishYear ?? null,
          rawData: raw.rawData,
          sourceUrls: [`${base}${OPAC_PATH}?biblionumber=${entry.toBiblio}`],
        },
      });
    }
    results.push({ ...entry, action: "repoint", status: args.dryRun ? "would-fix" : "fixed", newTitle: raw.title });
  }

  for (const entry of DELETE) {
    const row = await prisma.book.findUnique({
      where: { id: entry.bookId },
      select: { id: true, title: true, rawData: true, _count: { select: { chunks: true } } },
    });
    if (!row) {
      results.push({ ...entry, action: "delete", status: "row-missing" });
      continue;
    }
    if (!row.title.toLowerCase().includes(entry.expect)) {
      results.push({ ...entry, action: "delete", status: `title-guard-failed ("${row.title}")` });
      continue;
    }
    if (!args.dryRun) await prisma.book.delete({ where: { id: row.id } });
    results.push({ ...entry, action: "delete", status: args.dryRun ? "would-delete" : "deleted", chunks: row._count.chunks });
  }

  console.log(JSON.stringify(results, null, 2));
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(`[fix] failed: ${err?.message ?? err}`);
  process.exitCode = 1;
});
