"use strict";

// Batch 3 dry run: classify every multi-URL CSPC row by what its URLs really
// are, and report what a split WOULD do. Writes nothing — no book or chunk row
// is created, updated, or deleted.
//
// Categories per row, decided from live Koha MARC for each URL:
//   single_source      every URL resolves to the same biblio -> nothing to do
//   same_work_multi_isbn  different ISBNs, same title+subtitle (editions/printing)
//   distinct_works     different title or subtitle -> genuinely separate books
//   unresolvable       one or more URLs have no MARC record
//
// Also reports rows whose stored isbn13/publisher/authors disagree with the
// biblio their own rawData.biblioId points at.
//
// Usage (from backend/):
//   node scripts/audit-conflated-koha-rows.js [--limit=N] [--json=path]

const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const ALLOWED_DATABASE = "syllabus_catalog_prod_clone_20261103";

function parseArgs(argv) {
  const args = { limit: null, json: null, withChunks: false };
  for (const token of argv.slice(2)) {
    if (token.startsWith("--limit=")) args.limit = Number(token.split("=")[1]) || null;
    else if (token.startsWith("--json=")) args.json = token.slice("--json=".length);
    else if (token === "--with-chunks") args.withChunks = true;
    else if (token === "--help" || token === "-h") {
      console.log("Usage: node scripts/audit-conflated-koha-rows.js [--limit=N] [--json=path] [--with-chunks]");
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${token}`);
      process.exit(2);
    }
  }
  return args;
}

function biblioIdOf(url) {
  return typeof url === "string" ? url.match(/biblionumber=(\d+)/)?.[1] ?? null : null;
}

function normalize(value) {
  return String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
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
  const source = resolveOfficialLibrarySource();
  if (!source) throw new Error("OFFICIAL_LIBRARY_URL is not set — cannot fetch MARC");

  const rows = await prisma.book.findMany({
    where: { sourceTags: { array_contains: "CSPC_LIBRARY" } },
    orderBy: { id: "asc" },
    select: {
      id: true,
      title: true,
      subtitle: true,
      isbn13: true,
      isbn10: true,
      publisher: true,
      publishYear: true,
      rawData: true,
      sourceUrls: true,
      authors: { select: { name: true } },
      _count: { select: { chunks: true } },
    },
  });

  const multi = rows.filter((r) => Array.isArray(r.sourceUrls) && r.sourceUrls.length > 1);
  const target = args.limit ? multi.slice(0, args.limit) : multi;

  const marcCache = new Map();
  async function marc(id) {
    if (marcCache.has(id)) return marcCache.get(id);
    const detail = await source.getBiblioMarc(id).catch(() => null);
    marcCache.set(id, detail);
    await new Promise((r) => setTimeout(r, 80));
    return detail;
  }

  const byCategory = { single_source: [], same_work_multi_isbn: [], distinct_works: [], unresolvable: [] };
  const inconsistent = [];

  for (const row of target) {
    const ids = [...new Set(row.sourceUrls.map(biblioIdOf).filter(Boolean))];
    const details = [];
    for (const id of ids) details.push({ id, detail: await marc(id) });

    const missing = details.filter((d) => !d.detail);
    if (missing.length > 0) {
      byCategory.unresolvable.push({ row: row.title, ids, missing: missing.map((m) => m.id) });
      continue;
    }

    const uniqueBiblio = [...new Set(details.map((d) => String(d.detail.rawData?.biblioId ?? d.id)))];
    const entry = {
      bookId: row.id,
      title: row.title,
      subtitle: row.subtitle,
      storedIsbn13: row.isbn13,
      storedPublisher: row.publisher,
      storedAuthors: row.authors.map((a) => a.name),
      chunks: row._count.chunks,
      urls: details.map((d) => ({
        biblio: String(d.detail.rawData?.biblioId ?? d.id),
        title: d.detail.title,
        subtitle: d.detail.subtitle,
        isbn13: d.detail.isbn13,
        publisher: d.detail.publisher,
        year: d.detail.publishYear,
        authors: (d.detail.authors || []).map((a) => a.name),
        tocEntries: (d.detail.rawData?.tableOfContents || []).length,
      })),
    };

    if (uniqueBiblio.length === 1) {
      byCategory.single_source.push(entry);
      continue;
    }

    const works = new Set(
      details.map((d) => `${normalize(d.detail.title)}|${normalize(d.detail.subtitle)}`),
    );
    if (works.size > 1) byCategory.distinct_works.push(entry);
    else byCategory.same_work_multi_isbn.push(entry);

    // Does the stored scalar metadata match the biblio the row is anchored to?
    const ownId = row.rawData?.biblioId != null ? String(row.rawData.biblioId) : null;
    const own = ownId ? details.find((d) => String(d.detail.rawData?.biblioId) === ownId)?.detail : null;
    if (own) {
      const problems = [];
      if (row.isbn13 && own.isbn13 && row.isbn13 !== own.isbn13) problems.push(`isbn13 ${row.isbn13} != ${own.isbn13}`);
      if (row.publisher && own.publisher && normalize(row.publisher) !== normalize(own.publisher)) {
        problems.push(`publisher "${row.publisher}" != "${own.publisher}"`);
      }
      const storedAuthors = new Set(row.authors.map((a) => normalize(a.name)));
      const ownAuthors = new Set((own.authors || []).map((a) => normalize(a.name)));
      const authorDiff = [...ownAuthors].filter((a) => !storedAuthors.has(a));
      if (ownAuthors.size > 0 && authorDiff.length > 0) problems.push(`missing authors: ${authorDiff.join("; ")}`);
      if (problems.length > 0) {
        inconsistent.push({ bookId: row.id, title: row.title, anchoredTo: ownId, problems });
      }
    }
  }

  const summary = {
    database,
    multiUrlRows: multi.length,
    sampled: target.length,
    distinct_works: byCategory.distinct_works.length,
    same_work_multi_isbn: byCategory.same_work_multi_isbn.length,
    single_source: byCategory.single_source.length,
    unresolvable: byCategory.unresolvable.length,
    rowsWithStoredMetadataMismatch: inconsistent.length,
    projectedRowsAfterSplit:
      rows.length + byCategory.distinct_works.reduce((n, r) => n + r.urls.length, 0),
  };

  console.log(JSON.stringify({ summary }, null, 2));
  console.log("\n--- DISTINCT WORKS (would split) ---");
  for (const entry of byCategory.distinct_works.slice(0, 25)) {
    console.log(`${entry.bookId} | stored isbn13=${entry.storedIsbn13} publisher=${entry.storedPublisher}`);
    console.log(`  row title: ${entry.title} :: ${entry.subtitle ?? ""}`);
    for (const u of entry.urls) {
      console.log(`  biblio ${u.biblio}: ${u.title} :: ${u.subtitle ?? ""} | isbn=${u.isbn13} | ${u.publisher} | ${u.year} | toc=${u.tocEntries}`);
    }
  }
  console.log("\n--- STORED METADATA MISMATCH ---");
  for (const entry of inconsistent.slice(0, 15)) console.log(`${entry.bookId} | ${entry.title} | ${entry.problems.join("; ")}`);

  if (args.json) {
    fs.writeFileSync(args.json, JSON.stringify({ summary, ...byCategory, inconsistent }, null, 2));
    console.log(`\n[audit] full report written to ${args.json}`);
  }
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(`[audit] failed: ${err?.message ?? err}`);
  process.exitCode = 1;
});
