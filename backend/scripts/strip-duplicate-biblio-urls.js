"use strict";

// Drop OPAC urls from a CSPC row that point at a different biblio than the one
// the row describes.
//
// When a row fused two holdings, it collected both OPAC urls. The split gave the
// second biblio its own row, but the original kept both urls — so the same
// biblionumber was referenced twice. The row's own rawData.biblioId has always
// been correct (verified: every one of the 296 matched its MARC title), so the
// fix is to keep that url and drop the rest.
//
// Non-OPAC urls (DOIs, OpenAlex landing pages) are preserved untouched.
//
// Usage (from backend/):
//   node scripts/strip-duplicate-biblio-urls.js --dry-run
//   node scripts/strip-duplicate-biblio-urls.js --write

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const ALLOWED_DATABASE = "syllabus_catalog_prod_clone_20261103";
const CSPC_TAG = "CSPC_LIBRARY";
const OPAC_RE = /biblionumber=(\d+)/;

function parseArgs(argv) {
  const args = { write: false, out: null };
  for (const token of argv.slice(2)) {
    if (token === "--write") args.write = true;
    else if (token === "--dry-run") args.write = false;
    else if (token.startsWith("--out=")) args.out = token.slice(6);
    else if (token === "--help" || token === "-h") {
      console.log("Usage: node scripts/strip-duplicate-biblio-urls.js [--dry-run|--write] [--out=path]");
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

  console.log(`[urls] database=${database} mode=${args.write ? "WRITE" : "dry-run"}`);

  // Only rows that still reference more than one biblio.
  const candidates = await prisma.$queryRawUnsafe(`
    SELECT id, title, "rawData"->>'biblioId' AS biblio, "sourceUrls"::text AS urls
    FROM "book"
    WHERE "sourceTags" @> '["${CSPC_TAG}"]'::jsonb
      AND ("rawData"->>'biblioId') IS NOT NULL
      AND (
        SELECT count(DISTINCT (m.m)[1])
        FROM jsonb_array_elements_text("sourceUrls") AS u(url),
             regexp_matches(u.url, 'biblionumber=(\\d+)') AS m
      ) > 1
  `);

  console.log(`[urls] rows with >1 biblio url: ${candidates.length}`);

  const changes = [];
  const anomalies = [];

  for (const row of candidates) {
    const urls = JSON.parse(row.urls);
    const own = String(row.biblio);
    const kept = [];
    const dropped = [];

    for (const url of urls) {
      const m = url.match(OPAC_RE);
      if (!m) {
        kept.push(url);
        continue;
      }
      if (m[1] === own) kept.push(url);
      else dropped.push(url);
    }

    if (!kept.some((url) => OPAC_RE.test(url) && url.match(OPAC_RE)[1] === own)) {
      // The row references several biblios but none is its own — do not guess.
      anomalies.push({ id: row.id, title: row.title, own, urls });
      continue;
    }
    if (dropped.length === 0) continue;
    changes.push({ id: row.id, title: row.title, biblio: own, dropped, kept });
  }

  if (args.write) {
    for (const change of changes) {
      await prisma.book.update({ where: { id: change.id }, data: { sourceUrls: change.kept } });
    }
  }

  const summary = {
    database,
    mode: args.write ? "WRITE" : "dry-run",
    rowsConsidered: candidates.length,
    rowsChanged: changes.length,
    urlsRemoved: changes.reduce((n, c) => n + c.dropped.length, 0),
    anomalies: anomalies.length,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (anomalies.length > 0) {
    console.log("--- ANOMALIES (row does not list its own biblio) ---");
    for (const a of anomalies) console.log(JSON.stringify(a));
  }

  if (args.out) {
    require("fs").writeFileSync(args.out, JSON.stringify({ summary, changes, anomalies }, null, 1));
    console.log(`[urls] plan written to ${args.out}`);
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(`[urls] failed: ${err?.message ?? err}`);
  process.exitCode = 1;
});
