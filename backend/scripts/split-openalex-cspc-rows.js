"use strict";

// Separate OpenAlex books that absorbed a CSPC library URL.
//
// Eight rows carry both tags (CSPC_LIBRARY + OPEN_ALEX), a set of DOI URLs and
// one or two OPAC URLs, but their title/description/authors are the OpenAlex
// work — the library half was never enriched. Example: "Physics" (Michael J.R.
// Hoch) also holds biblionumber=30922.
//
// For each such row:
//   * the OpenAlex part keeps the row: its title, description, authors, DOI
//     URLs, and the OPEN_ALEX tag; the CSPC tag and OPAC URLs are removed
//   * each CSPC biblio it referenced becomes its own row built from MARC,
//     tagged CSPC_LIBRARY with the OPAC URL
//
// The OpenAlex row's content is preserved untouched, so no abstract is lost.
//
// Usage (from backend/):
//   node scripts/split-openalex-cspc-rows.js --dry-run
//   node scripts/split-openalex-cspc-rows.js

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const ALLOWED_DATABASE = "syllabus_catalog_prod_clone_20261103";
const OPAC_PATH = "/cgi-bin/koha/opac-detail.pl";
const OPAC_RE = /biblionumber=(\d+)/;

function parseArgs(argv) {
  const args = { dryRun: false };
  for (const token of argv.slice(2)) {
    if (token === "--dry-run") args.dryRun = true;
    else if (token === "--help" || token === "-h") {
      console.log("Usage: node scripts/split-openalex-cspc-rows.js [--dry-run]");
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
  const { createBookIfAbsent } = require("../src/modules/book-sync/book.repository");
  const source = resolveOfficialLibrarySource();
  if (!source) throw new Error("OFFICIAL_LIBRARY_URL is not set — cannot fetch MARC");
  const base = (process.env.OFFICIAL_LIBRARY_URL || "").replace(/\/$/, "");

  // Fused rows: tagged CSPC but with no biblioId — their rawData is OpenAlex's.
  // Matched in raw SQL: Prisma's JSON `equals: null` does not match an absent
  // key, which is how these rows store it.
  const fusedIds = await prisma.$queryRawUnsafe(
    `SELECT id FROM "book"
     WHERE "sourceTags" @> '["CSPC_LIBRARY"]'::jsonb
       AND ("rawData"->>'biblioId') IS NULL
       AND jsonb_array_length(coalesce("sourceUrls", '[]'::jsonb)) > 0
     ORDER BY id`,
  );
  const rows = await prisma.book.findMany({
    where: { id: { in: fusedIds.map((r) => r.id) } },
    orderBy: { id: "asc" },
    select: {
      id: true,
      title: true,
      description: true,
      sourceTags: true,
      sourceUrls: true,
      rawData: true,
      authors: { select: { name: true } },
    },
  });

  console.log(`[oalex] database=${database} mode=${args.dryRun ? "dry-run (no writes)" : "write"} fusedRows=${rows.length}`);

  const report = [];

  for (const row of rows) {
    const urls = Array.isArray(row.sourceUrls) ? row.sourceUrls : [];
    const opacUrls = urls.filter((u) => OPAC_RE.test(u));
    const otherUrls = urls.filter((u) => !OPAC_RE.test(u));
    const biblioIds = [...new Set(opacUrls.map((u) => u.match(OPAC_RE)?.[1]).filter(Boolean))];

    if (biblioIds.length === 0) {
      report.push({ bookId: row.id, title: row.title, status: "no-opac-url" });
      continue;
    }

    const entry = {
      bookId: row.id,
      title: row.title,
      openAlexUrlsKept: otherUrls.length,
      cspcBiblios: biblioIds,
      created: [],
      skipped: [],
      status: args.dryRun ? "would-split" : "split",
    };

    for (const biblioId of biblioIds) {
      const marc = await source.getBiblioMarc(biblioId).catch(() => null);
      if (!marc) {
        entry.skipped.push({ biblioId, reason: "no-marc" });
        continue;
      }
      if (args.dryRun) {
        entry.created.push({ biblioId, title: marc.title, isbn13: marc.isbn13 });
        continue;
      }
      const { created, reason } = await createBookIfAbsent(
        {
          title: marc.title,
          subtitle: marc.subtitle,
          description: marc.description,
          isbn10: marc.isbn10,
          isbn13: marc.isbn13,
          publishYear: marc.publishYear,
          publisher: marc.publisher,
          sourceTags: ["CSPC_LIBRARY"],
          sourceUrls: [`${base}${OPAC_PATH}?biblionumber=${biblioId}`],
          rawData: marc.rawData,
        },
        { authors: marc.authors },
      );
      if (created) entry.created.push({ biblioId, title: marc.title, isbn13: marc.isbn13 });
      else entry.skipped.push({ biblioId, reason });
    }

    if (!args.dryRun && entry.created.length > 0) {
      // Now the OpenAlex row drops its library half: tag, OPAC URLs, and the
      // CSPC tag that made it look like a catalog holding.
      await prisma.book.update({
        where: { id: row.id },
        data: {
          sourceTags: (row.sourceTags || []).filter((t) => t !== "CSPC_LIBRARY"),
          sourceUrls: otherUrls,
        },
      });
    }

    report.push(entry);
  }

  console.log(JSON.stringify(report, null, 2));
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(`[oalex] failed: ${err?.message ?? err}`);
  process.exitCode = 1;
});
