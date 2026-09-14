#!/usr/bin/env node
// Exports CSPC_LIBRARY books (publishYear >= MIN_YEAR, default 2020) from the
// local DB to a single JSON file, so it can be scp'd to prod and imported
// there while the live Koha server is unreachable.
//
// Carries everything needed to make prod search-ready without re-fetching:
// book fields, authors, chunks, and existing pgvector embeddings (as text).
//
// Usage:
//   node scripts/export-koha-cspc.js [--out=path.json] [--min-year=2020]
//
// Output default: .files/koha-cspc-export-<YYYY-MM-DD>.json at repo root.

"use strict";

const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const { prisma, Prisma } = require("../src/shared/lib/db");

process.on("SIGINT", () => {
  console.log("\n[export-koha] interrupted (SIGINT), exiting.");
  process.exit(130);
});

function ts() {
  return new Date().toISOString().slice(11, 19);
}

function parseArgs(argv) {
  const args = { out: null, minYear: 2020 };
  for (const a of argv.slice(2)) {
    if (a.startsWith("--out=")) args.out = a.slice(6);
    else if (a.startsWith("--min-year=")) args.minYear = parseInt(a.slice(11), 10);
  }
  if (!Number.isInteger(args.minYear)) {
    console.error("--min-year must be an integer");
    process.exit(1);
  }
  return args;
}

// vector is an Unsupported column — select it as text via raw SQL.
// `column` is interpolated from a fixed set of literal strings only.
async function fetchVectors(table, ids) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 500) {
    const rows = await prisma.$queryRaw(
      Prisma.sql`SELECT id, embedding::text AS embedding, "embeddingModel"
        FROM ${Prisma.raw(`"${table}"`)}
        WHERE id IN (${Prisma.join(ids.slice(i, i + 500))})`,
    );
    for (const r of rows) if (r.embedding) out.set(r.id, r);
  }
  return out;
}

async function main() {
  const { out, minYear } = parseArgs(process.argv);
  const outPath =
    out ||
    path.resolve(
      __dirname,
      `../../.files/koha-cspc-export-${new Date().toISOString().slice(0, 10)}.json`,
    );

  const books = await prisma.book.findMany({
    where: {
      publishYear: { gte: minYear },
      sourceTags: { array_contains: ["CSPC_LIBRARY"] },
    },
    include: { authors: { select: { name: true, openLibraryKey: true } } },
    orderBy: { id: "asc" },
  });
  console.log(`[${ts()}] ${books.length} CSPC books >= ${minYear} in source DB`);

  const ids = books.map((b) => b.id);
  const bookEmb = await fetchVectors("book", ids);

  const chunks = [];
  for (let i = 0; i < ids.length; i += 200) {
    chunks.push(
      ...(await prisma.bookChunk.findMany({
        where: { bookId: { in: ids.slice(i, i + 200) } },
        orderBy: [{ bookId: "asc" }, { chunkIndex: "asc" }],
        select: {
          id: true,
          bookId: true,
          chunkIndex: true,
          content: true,
          tokenCount: true,
          sourceUrl: true,
        },
      })),
    );
    process.stdout.write(`\r[${ts()}] chunks read: ${chunks.length}`);
  }
  process.stdout.write("\n");
  const chunkEmb = await fetchVectors("book_chunk", chunks.map((c) => c.id));

  const byBook = new Map();
  for (const c of chunks) {
    const emb = chunkEmb.get(c.id);
    if (!byBook.has(c.bookId)) byBook.set(c.bookId, []);
    byBook.get(c.bookId).push({
      chunkIndex: c.chunkIndex,
      content: c.content,
      tokenCount: c.tokenCount,
      sourceUrl: c.sourceUrl,
      embedding: emb?.embedding || null,
      embeddingModel: emb?.embeddingModel || null,
    });
  }

  const payload = {
    exportedAt: new Date().toISOString(),
    source: "local-dev DB (export-koha-cspc.js)",
    minYear,
    books: books.map((b) => {
      const emb = bookEmb.get(b.id);
      return {
        title: b.title,
        subtitle: b.subtitle,
        description: b.description,
        isbn10: b.isbn10,
        isbn13: b.isbn13,
        publishYear: b.publishYear,
        publisher: b.publisher,
        language: b.language,
        coverUrl: b.coverUrl,
        openLibraryKey: b.openLibraryKey,
        sourceTags: b.sourceTags,
        sourceUrls: b.sourceUrls,
        rawData: b.rawData,
        authors: b.authors,
        embedding: emb?.embedding || null,
        embeddingModel: emb?.embeddingModel || null,
        chunks: byBook.get(b.id) || [],
      };
    }),
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(payload));
  const mb = (fs.statSync(outPath).size / 1024 / 1024).toFixed(1);
  console.log(
    `[${ts()}] wrote ${payload.books.length} books / ${chunks.length} chunks to ${outPath} (${mb} MB)`,
  );
}

main().catch((e) => {
  console.error("[export-koha] FAILED:", e?.message || e);
  process.exit(1);
});
