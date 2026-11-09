"use strict";

// Conservative MARC reconciliation for CSPC rows.
//
// After the conflated rows were split apart, the surviving rows still carry the
// metadata of whichever biblio won the merge. Titles agree with MARC (verified
// catalog-wide: 7,243/7,245), but ISBN, publisher, year and authors often
// belong to the other edition that was fused into the row.
//
// This script writes only what MARC can be trusted to say, under guards that
// stop it attaching another book's metadata:
//
//   ISBN       applied when the author sets are compatible
//   publisher  applied when the author sets are compatible
//   year       applied when the author sets are compatible and the delta is
//              <= MAX_YEAR_DELTA (a 1916 shorthand manual is not the 2020
//              holding, it is a different record)
//   authors    ADDITIVE ONLY — MARC's authors are unioned with the stored list.
//              Stored authors are never removed, because a stored author is
//              evidence the title page was seen; a missing MARC author usually
//              means only the 100 field was absent.
//
// A row is SKIPPED entirely when the stored and MARC author sets share no name
// (after normalisation). That pattern means the row is describing a different
// work than the biblio it points at — e.g. "Sylvatrop" stored with Marquez but
// biblio 32024 holding Natividad. Writing MARC there would attach the wrong
// author, which is the failure this whole round is fixing.
//
// Usage (from backend/):
//   node scripts/reconcile-koha-metadata.js --dry-run
//   node scripts/reconcile-koha-metadata.js --write
//   node scripts/reconcile-koha-metadata.js --dry-run --out=/tmp/plan.json

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const ALLOWED_DATABASE = "syllabus_catalog_prod_clone_20261103";
const MAX_YEAR_DELTA = 3;
const CSPC_TAG = "CSPC_LIBRARY";

function parseArgs(argv) {
  const args = { write: false, out: null, limit: null };
  for (const token of argv.slice(2)) {
    if (token === "--write") args.write = true;
    else if (token === "--dry-run") args.write = false;
    else if (token.startsWith("--out=")) args.out = token.slice(6);
    else if (token.startsWith("--limit=")) args.limit = Number(token.slice(8));
    else if (token === "--help" || token === "-h") {
      console.log("Usage: node scripts/reconcile-koha-metadata.js [--dry-run|--write] [--out=path] [--limit=n]");
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${token}`);
      process.exit(2);
    }
  }
  return args;
}

const normalise = (value) =>
  String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Surname-ish token used to decide whether two author names refer to the same
// person. "Cruz, Richie O" and "Richie O. Cruz" both reduce to {cruz, richie}.
const nameTokens = (value) => new Set(normalise(value).split(" ").filter((t) => t.length > 2));

const sharesAnAuthor = (stored, marc) => {
  const storedTokens = stored.map(nameTokens);
  const marcTokens = marc.map(nameTokens);
  return storedTokens.some((s) => marcTokens.some((m) => [...s].some((t) => m.has(t))));
};

const digitsOnly = (value) => String(value ?? "").replace(/[^0-9X]/gi, "").toUpperCase();

const authorName = (author) => (typeof author === "string" ? author : author?.name ?? "");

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
  const { normalizeAuthorName } = require("../src/modules/book-sync/utils/book-sync.utils");
  const { createAdaptiveConcurrencyGate } = require("../src/modules/book-sync/utils/koha-concurrency");
  const source = resolveOfficialLibrarySource();
  if (!source) throw new Error("OFFICIAL_LIBRARY_URL is not set — cannot fetch MARC");

  const where = `"sourceTags" @> '["${CSPC_TAG}"]'::jsonb AND ("rawData"->>'biblioId') IS NOT NULL`;
  const total = await prisma.$queryRawUnsafe(`SELECT count(*)::int AS n FROM "book" WHERE ${where}`);

  console.log(
    `[reconcile] database=${database} mode=${args.write ? "WRITE" : "dry-run"} rows=${total[0].n}`,
  );
  const rowCap = args.limit ?? total[0].n;

  // One gate per run: MARC fetches dominate the runtime (~400ms sequential vs
  // ~67ms concurrent) and Koha degrades under sustained load, so the gate backs
  // off on failures instead of a fixed pool.
  const gate = createAdaptiveConcurrencyGate();

  let cursor = null;
  let scanned = 0;
  let fetchFailures = 0;
  const applied = [];
  const skipped = [];

  for (;;) {
    if (scanned >= rowCap) break;
    const batch = await prisma.book.findMany({
      where: {
        sourceTags: { array_contains: CSPC_TAG },
        rawData: { path: ["biblioId"], not: null },
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      orderBy: { id: "asc" },
      take: Math.min(50, rowCap - scanned),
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
    if (batch.length === 0) break;
    cursor = batch[batch.length - 1].id;

    // Fetches run concurrently; DB writes stay sequential per row.
    const marcs = await Promise.all(
      batch.map(async (row) => {
        const biblioId = String(row.rawData?.biblioId ?? "");
        await gate.acquire();
        try {
          const marc = await source.getBiblioMarc(biblioId);
          gate.release(marc ? "ok" : "fail");
          return marc;
        } catch {
          gate.release("fail");
          return null;
        }
      }),
    );

    for (let i = 0; i < batch.length; i += 1) {
      const row = batch[i];
      const marc = marcs[i];
      scanned += 1;
      const biblioId = String(row.rawData?.biblioId ?? "");
      if (!marc) {
        fetchFailures += 1;
        skipped.push({ id: row.id, biblioId, title: row.title, reason: "no-marc" });
        continue;
      }

      const storedAuthors = (row.authors ?? []).map((a) => a.name);
      const marcAuthors = (marc.authors ?? []).map(authorName).filter(Boolean);

      if (storedAuthors.length > 0 && marcAuthors.length > 0 && !sharesAnAuthor(storedAuthors, marcAuthors)) {
        skipped.push({
          id: row.id,
          biblioId,
          title: row.title,
          reason: "author-disjoint",
          storedAuthors,
          marcAuthors,
        });
        continue;
      }

      const data = {};
      const changes = {};

      // ISBN: MARC is authoritative, but only when the records are the same work.
      const marcIsbn = digitsOnly(marc.isbn13) || digitsOnly(marc.isbn10);
      const storedIsbn = digitsOnly(row.isbn13) || digitsOnly(row.isbn10);
      if (marc.isbn13 && marcIsbn !== storedIsbn) {
        changes.isbn13 = { from: row.isbn13, to: marc.isbn13 };
        data.isbn13 = marc.isbn13;
      }
      if (marc.isbn10 && digitsOnly(marc.isbn10) !== storedIsbn) {
        changes.isbn10 = { from: row.isbn10, to: marc.isbn10 };
        data.isbn10 = marc.isbn10;
      }

      if (marc.publisher && normalise(marc.publisher) !== normalise(row.publisher)) {
        changes.publisher = { from: row.publisher, to: marc.publisher };
        data.publisher = marc.publisher;
      }

      if (marc.publishYear && marc.publishYear !== row.publishYear) {
        const delta = row.publishYear ? Math.abs(marc.publishYear - row.publishYear) : 0;
        if (delta <= MAX_YEAR_DELTA) {
          changes.publishYear = { from: row.publishYear, to: marc.publishYear };
          data.publishYear = marc.publishYear;
        } else {
          changes.publishYearRejected = {
            from: row.publishYear,
            to: marc.publishYear,
            reason: `delta ${delta} > ${MAX_YEAR_DELTA}`,
          };
        }
      }

      // Authors: additive only.
      const storedNorm = new Set(storedAuthors.map(normalise));
      const missingAuthors = marcAuthors.filter((name) => !storedNorm.has(normalise(name)));
      if (missingAuthors.length > 0) changes.authorsAdded = missingAuthors;
      if (storedAuthors.length === 0 && marcAuthors.length > 0) changes.authorsBackfilled = marcAuthors;

      if (Object.keys(data).length === 0 && missingAuthors.length === 0) continue;

      if (args.write) {
        await prisma.book.update({ where: { id: row.id }, data });
        // Additive: connect the existing authors plus MARC's missing ones.
        const connects = [];
        for (const name of [...storedAuthors, ...missingAuthors]) {
          const normalizedName = normalizeAuthorName(name);
          if (!normalizedName) continue;
          const author = await prisma.author.upsert({
            where: { normalizedName },
            update: { name },
            create: { name, normalizedName },
          });
          connects.push({ id: author.id });
        }
        if (connects.length > 0) {
          await prisma.book.update({
            where: { id: row.id },
            data: { authors: { set: connects } },
          });
        }
      }
      applied.push({ id: row.id, biblioId, title: row.title, changes });
    }

    console.log(`[reconcile] scanned ${scanned}/${total[0].n} applied=${applied.length} skipped=${skipped.length}`);
  }

  const summary = {
    database,
    mode: args.write ? "WRITE" : "dry-run",
    scanned,
    applied: applied.length,
    skipped: skipped.length,
    fetchFailures,
    reasonCounts: skipped.reduce((acc, s) => ({ ...acc, [s.reason]: (acc[s.reason] ?? 0) + 1 }), {}),
    fieldCounts: applied.reduce((acc, a) => {
      for (const key of Object.keys(a.changes)) acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {}),
  };
  console.log(JSON.stringify(summary, null, 2));

  if (args.out) {
    require("fs").writeFileSync(args.out, JSON.stringify({ summary, applied, skipped }, null, 1));
    console.log(`[reconcile] plan written to ${args.out}`);
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(`[reconcile] failed: ${err?.message ?? err}`);
  process.exitCode = 1;
});
