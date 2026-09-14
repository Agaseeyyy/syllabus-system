#!/usr/bin/env node
// Imports a JSON file produced by export-koha-cspc.js into the DB this script
// points at — run it on the PROD server with prod's DATABASE_URL to seed the
// CSPC Koha catalog (>= 2020) while the live Koha server is unreachable.
//
// Per book: upserts via the same book.repository.upsertBook the live sync uses
// (reconciles by isbn/title, merges sourceTags + authors), then writes the
// carried book embedding and (re)creates chunks with their embeddings. Any
// records without vectors are left for prod's normal backfill
// (scripts/run-book-sync.js --embeddings / admin backfill phases).
//
// Usage (on prod):
//   DATABASE_URL=<prod-conn> node scripts/import-koha-export.js --in=koha-cspc-export-<date>.json [--dry]
//
// Default DB is whatever .env / process DATABASE_URL points at — --dry first.

"use strict";

const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const { prisma, Prisma } = require("../src/shared/lib/db");
const { upsertBook } = require("../src/modules/book-sync");

process.on("SIGINT", () => {
  console.log("\n[import-koha-export] interrupted (SIGINT) — progress up to the last book is committed per-book.");
  process.exit(130);
});

function ts() {
  return new Date().toISOString().slice(11, 19);
}

function parseArgs(argv) {
  const args = { in: null, dry: false };
  for (const a of argv.slice(2)) {
    if (a.startsWith("--in=")) args.in = a.slice(5);
    else if (a === "--dry") args.dry = true;
  }
  if (!args.in) {
    console.error("usage: node scripts/import-koha-export.js --in=<export.json> [--dry]");
    process.exit(1);
  }
  return args;
}

// pgvector text format is `[x,y,...]` — the export stores exactly that.
function isVectorText(s) {
  return typeof s === "string" && s.startsWith("[") && s.endsWith("]");
}

async function setVector(table, id, vecText, model) {
  if (!id || !isVectorText(vecText)) return;
  await prisma.$executeRaw(
    Prisma.sql`UPDATE ${Prisma.raw(`"${table}"`)}
      SET embedding = ${vecText}::vector, "embeddingModel" = ${model || "legacy"}, "embeddedAt" = NOW()
      WHERE id = ${id}`,
  );
}

async function main() {
  const { in: inPath, dry } = parseArgs(process.argv);
  const payload = JSON.parse(fs.readFileSync(path.resolve(inPath), "utf8"));
  console.log(
    `[${ts()}] import ${payload.books.length} books (exported ${payload.exportedAt}, minYear ${payload.minYear}) into DB ${process.env.DATABASE_URL?.slice(0, process.env.DATABASE_URL.indexOf("@") + 2) ?? "?"}...${dry ? " [DRY]" : ""}`,
  );

  if (dry) {
    const sample = payload.books[0];
    console.log(`sample book: "${sample.title}" (${sample.publishYear}), ${sample.chunks?.length ?? 0} chunks, embedding ${sample.embedding ? "present" : "absent"}`);
    const noDesc = payload.books.filter((b) => !b.description || b.description.length <= 50).length;
    const noEmb = payload.books.filter((b) => !b.embedding).length;
    const chunksTotal = payload.books.reduce((n, b) => n + (b.chunks?.length || 0), 0);
    const noChunkEmb = payload.books.reduce((n, b) => n + (b.chunks?.filter((c) => !c.embedding).length || 0), 0);
    console.log(`dry-run summary: ${noDesc} thin-desc, ${noEmb} no-book-embedding, ${chunksTotal} chunks (${noChunkEmb} missing chunk embedding) → backfill covers the gaps`);
    return;
  }

  let created = 0;
  let updated = 0;
  let chunkCount = 0;
  let t0 = Date.now();
  for (let i = 0; i < payload.books.length; i += 1) {
    const b = payload.books[i];
    try {
      const res = await upsertBook({ ...b, authors: b.authors || [] });
      if (res.created) created += 1;
      else updated += 1;

      // upsertBook returns the live row; its id may differ from the export id.
      const row = res.book;
      if (!row) throw new Error("upsert returned no book");

      await setVector("book", row.id, b.embedding, b.embeddingModel);

      const incoming = b.chunks || [];
      if (incoming.length > 0) {
        await prisma.bookChunk.deleteMany({ where: { bookId: row.id } });
        for (const c of incoming) {
          const chunk = await prisma.bookChunk.create({
            data: {
              bookId: row.id,
              chunkIndex: c.chunkIndex,
              content: c.content,
              tokenCount: c.tokenCount,
              sourceUrl: c.sourceUrl,
            },
            select: { id: true },
          });
          await setVector("book_chunk", chunk.id, c.embedding, c.embeddingModel);
          chunkCount += 1;
        }
      }
    } catch (err) {
      console.error(`[${ts()}] book ${i} "${b.title}" FAILED:`, err?.message || err);
    }
    if ((i + 1) % 100 === 0 || i + 1 === payload.books.length) {
      const rate = ((Date.now() - t0) / 1000 / (i + 1)).toFixed(2);
      console.log(`[${ts()}] ${i + 1}/${payload.books.length} books (+${created} new / ${updated} existing), ${chunkCount} chunks — ${rate}s/book`);
    }
  }
  console.log(`[${ts()}] done: ${created} created, ${updated} updated, ${chunkCount} chunks written.`);
}

main().catch((e) => {
  console.error("[import-koha-export] FAILED:", e?.message || e);
  process.exit(1);
});
