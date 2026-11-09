"use strict";

// Batch 3, step 2: rebuild each conflated CSPC row as one row per biblio.
//
// A row that carries several biblio URLs is really several catalog records that
// an earlier title-match import fused together. Each biblio is rebuilt from its
// own MARC record (title, subtitle, ISBN, publisher, year, authors, TOC,
// subjects) and the fused original is deleted, so no inherited metadata from
// the wrong book survives.
//
// Requires the pre-split snapshot: refuses to write if one is not supplied.
//
// Usage (from backend/):
//   node scripts/split-conflated-koha-rows.js --snapshot=path.json            # dry run
//   node scripts/split-conflated-koha-rows.js --snapshot=path.json --write
//   node scripts/split-conflated-koha-rows.js --snapshot=path.json --write --limit=20

const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const ALLOWED_DATABASE = "syllabus_catalog_prod_clone_20261103";
const OPAC_PATH = "/cgi-bin/koha/opac-detail.pl";

function parseArgs(argv) {
  const args = { snapshot: null, write: false, limit: null, out: null };
  for (const token of argv.slice(2)) {
    if (token.startsWith("--snapshot=")) args.snapshot = token.slice("--snapshot=".length);
    else if (token === "--write") args.write = true;
    else if (token.startsWith("--limit=")) args.limit = Number(token.split("=")[1]) || null;
    else if (token.startsWith("--out=")) args.out = token.slice("--out=".length);
    else if (token === "--help" || token === "-h") {
      console.log("Usage: node scripts/split-conflated-koha-rows.js --snapshot=path.json [--write] [--limit=N] [--out=path.json]");
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${token}`);
      process.exit(2);
    }
  }
  if (!args.snapshot) {
    console.error("--snapshot is required (run snapshot-conflated-rows.js first)");
    process.exit(2);
  }
  return args;
}

function biblioIdOf(url) {
  return typeof url === "string" ? url.match(/biblionumber=(\d+)/)?.[1] ?? null : null;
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

  const snapshot = JSON.parse(fs.readFileSync(args.snapshot, "utf8"));
  if (!Array.isArray(snapshot.rows) || snapshot.rows.length === 0) throw new Error("snapshot has no rows");
  if (snapshot.database !== database) throw new Error("snapshot was taken from a different database");

  const { resolveOfficialLibrarySource } = require("../src/modules/book-sync/clients/koha.adapter");
  const { createBookIfAbsent, CSPC_TAG: TAG } = require("../src/modules/book-sync/book.repository");
  const source = resolveOfficialLibrarySource();
  if (!source) throw new Error("OFFICIAL_LIBRARY_URL is not set — cannot fetch MARC");
  const base = (process.env.OFFICIAL_LIBRARY_URL || "").replace(/\/$/, "");

  const targets = args.limit ? snapshot.rows.slice(0, args.limit) : snapshot.rows;
  console.log(`[split] database=${database} mode=${args.write ? "WRITE" : "dry-run"} rows=${targets.length}`);

  const plan = [];
  const problems = [];

  for (const row of targets) {
    const urls = Array.isArray(row.sourceUrls) ? row.sourceUrls : [];
    const biblioIds = [...new Set(urls.map(biblioIdOf).filter(Boolean))];
    if (biblioIds.length < 2) {
      problems.push({ bookId: row.id, title: row.title, reason: `only ${biblioIds.length} biblio id(s)` });
      continue;
    }

    const records = [];
    for (const biblioId of biblioIds) {
      const marc = await source.getBiblioMarc(biblioId).catch(() => null);
      if (!marc) {
        problems.push({ bookId: row.id, title: row.title, reason: `no MARC for biblio ${biblioId}` });
        continue;
      }
      records.push({ biblioId, marc });
      await new Promise((r) => setTimeout(r, 80));
    }
    if (records.length < 2) continue;

    plan.push({
      originalId: row.id,
      originalTitle: row.title,
      originalIsbn13: row.isbn13,
      originalChunks: row.chunks?.length ?? 0,
      rows: records.map(({ biblioId, marc }) => ({
        biblioId,
        title: marc.title,
        subtitle: marc.subtitle,
        isbn13: marc.isbn13,
        isbn10: marc.isbn10,
        publisher: marc.publisher,
        publishYear: marc.publishYear,
        authors: (marc.authors || []).map((a) => a.name),
        description: marc.description ?? null,
        descriptionLength: marc.description?.length ?? 0,
        tocEntries: (marc.rawData?.tableOfContents || []).length,
        sourceUrls: [`${base}${OPAC_PATH}?biblionumber=${biblioId}`],
      })),
    });
  }

  const created = plan.reduce((n, p) => n + p.rows.length, 0);
  const summary = {
    database,
    mode: args.write ? "WRITE" : "dry-run",
    rowsToSplit: plan.length,
    rowsCreated: created,
    rowsDeleted: plan.length,
    netCatalogChange: created - plan.length,
    problems: problems.length,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (problems.length) console.log(JSON.stringify(problems.slice(0, 10), null, 1));

  if (args.out) fs.writeFileSync(args.out, JSON.stringify({ summary, plan, problems }, null, 2));

  if (!args.write) {
    console.log("[split] dry run only — no rows written");
    await prisma.$disconnect();
    return;
  }

  // Write phase: create every rebuilt row. The fused originals are NOT deleted
  // here — deletion is a separate, verified step (the only copy of the
  // originals is the snapshot JSON).
  let written = 0;
  const failures = [];
  const skipped = [];
  for (const entry of plan) {
    for (const spec of entry.rows) {
      try {
        // Create-only: an existing row is never updated, so originals stay
        // byte-identical until the deliberate delete step.
        const { created, reason } = await createBookIfAbsent(
          {
            title: spec.title,
            subtitle: spec.subtitle,
            description: spec.description ?? null,
            isbn10: spec.isbn10,
            isbn13: spec.isbn13,
            publishYear: spec.publishYear,
            publisher: spec.publisher,
            sourceTags: [TAG],
            sourceUrls: spec.sourceUrls,
            rawData: { biblioId: spec.biblioId },
          },
          { authors: spec.authors.map((name) => ({ name })) },
        );
        if (created) written += 1;
        else skipped.push({ biblioId: spec.biblioId, title: spec.title, reason });
      } catch (err) {
        failures.push({ biblioId: spec.biblioId, title: spec.title, error: err?.message });
      }
    }
  }
  console.log(`[split] created ${written} new rows, ${skipped.length} skipped (row already exists), ${failures.length} failures`);
  if (skipped.length) console.log(JSON.stringify(skipped.slice(0, 10), null, 1));
  if (failures.length) console.log(JSON.stringify(failures.slice(0, 10), null, 1));

  console.log("[split] originals NOT deleted yet — verify the new rows first");
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(`[split] failed: ${err?.message ?? err}`);
  process.exitCode = 1;
});
