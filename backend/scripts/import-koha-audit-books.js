/**
 * One-time importer for the KOHA audit datasets (Slovin-sampled 2020-2026
 * catalog extracts) captured while the live Koha API is unavailable.
 *
 * Sources (.files/book-sync--audit/):
 *   - KOHA_CCS_BOOKS_2020_2026.json  (CCS scope; wins on overlap)
 *   - KOHA_BOOKS_2020_2026.json     (all-campus scope)
 *
 * What it does:
 *   1. Upserts audit records as CSPC_LIBRARY books (same Book shape that
 *      koha.client.getBiblioMarc returns, so the live sync reconciles cleanly
 *      by biblio_id / title once the API returns).
 *   2. For records that match an existing DB book, keeps the richer
 *      description (audit combined TOC/summaries/subjects vs current).
 *   3. Re-chunks matched/new books via ingestBookContent — description-first
 *      path, so chunking+embedding is local (no publisher fetches).
 *
 * Usage:
 *   node scripts/import-koha-audit-books.js            # dry run (no writes)
 *   node scripts/import-koha-audit-books.js --write   # real import
 */
"use strict";

const { config } = require("dotenv");
config({ path: require("path").resolve(__dirname, "../.env") });

const fs = require("fs");
const path = require("path");

const { prisma } = require("../src/shared/lib/db");
const { upsertBook } = require("../src/modules/book-sync/book.repository");
const { ingestBookContent } = require("../src/modules/book-lookup");
const { DESCRIPTION_FIRST_MIN_CHARS } = require("../src/modules/book-lookup/utils/constants");

const AUDIT_FILES = [
  // CCS scope first — records win dedupe here (college-relevant).
  path.join(__dirname, "../../.files/book-sync--audit/KOHA_CCS_BOOKS_2020_2026.json"),
  path.join(__dirname, "../../.files/book-sync--audit/KOHA_BOOKS_2020_2026.json"),
];

// Koha OPAC detail URL base — matches koha.client's KOHA_DETAIL_PATH target.
const LIBRARY_BASE = (process.env.OFFICIAL_LIBRARY_URL || "https://library.cspc.edu.ph").replace(/\/$/, "");

function ts() {
  return new Date().toISOString().slice(11, 19);
}

// Audit author strings look like "Chan, Cecilia Ka Yuk," — trim trailing
// commas exactly like koha.client's parseAuthors does.
function parseAuthor(raw) {
  if (!raw || typeof raw !== "string") return [];
  const name = raw.replace(/[.,;:]+$/, "").trim();
  return name ? [{ name, openLibraryKey: null }] : [];
}

// Same composition koha.client.getBiblioMarc uses for description.
function buildDescription(rec) {
  const blocks = [];
  if ((rec.summaries || []).length > 0) blocks.push(rec.summaries.join("\n\n"));
  if ((rec.table_of_contents || []).length > 0) blocks.push(`Table of Contents:\n${rec.table_of_contents.join("\n")}`);
  if ((rec.subjects || []).length > 0) blocks.push(`Subjects: ${rec.subjects.join(", ")}`);
  if ((rec.notes || []).length > 0) blocks.push(rec.notes.join("\n"));
  return blocks.length > 0 ? blocks.join("\n\n") : null;
}

function toRawBook(rec) {
  return {
    title: String(rec.title || "").replace(/\s*\/\s*$/, "").trim() || rec.title,
    subtitle: null,
    description: buildDescription(rec),
    authors: parseAuthor(rec.author),
    isbn10: null,
    isbn13: null,
    publishYear: rec.year ?? null,
    publisher: rec.publisher ? rec.publisher.replace(/[.,;:]+$/, "").trim() : null,
    language: null,
    coverUrl: null,
    openLibraryKey: null,
    sourceTags: ["CSPC_LIBRARY"],
    sourceUrls: [`${LIBRARY_BASE}/cgi-bin/koha/opac-detail.pl?biblionumber=${rec.biblio_id}`],
    rawData: {
      biblioId: rec.biblio_id,
      edition: rec.edition || null,
      publicationPlace: rec.publication_place || null,
      subjects: rec.subjects || [],
      tableOfContents: rec.table_of_contents || [],
    },
  };
}

async function main() {
  const WRITE = process.argv.includes("--write");

  // Load + dedupe audit records (CCS file wins).
  const byBiblio = new Map();
  let loaded = 0;
  for (const file of AUDIT_FILES) {
    const j = JSON.parse(fs.readFileSync(file, "utf8"));
    for (const rec of j.sample_records || []) {
      loaded++;
      if (!rec?.biblio_id || !rec?.title) continue;
      if (!byBiblio.has(String(rec.biblio_id))) byBiblio.set(String(rec.biblio_id), rec);
    }
  }
  console.log(`[${ts()}] loaded ${loaded} audit records -> ${byBiblio.size} unique biblios`);

  // Existing DB KOHA books by biblio id and normalized title.
  const dbBooks = await prisma.book.findMany({
    where: { sourceTags: { array_contains: "CSPC_LIBRARY" } },
    select: { id: true, title: true, description: true, sourceUrls: true, rawData: true },
  });
  const byBiblioId = new Map();
  const byTitle = new Map();
  const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
  for (const b of dbBooks) {
    const rid = b.rawData?.biblioId;
    const m = (b.sourceUrls?.[0] || "").match(/biblionumber=(\d+)/);
    if (rid) byBiblioId.set(String(rid), b);
    if (m && !byBiblioId.has(m[1])) byBiblioId.set(m[1], b);
    const t = norm(b.title);
    if (t && !byTitle.has(t)) byTitle.set(t, b);
  }

  let created = 0;
  let enriched = 0;
  let keptExisting = 0;
  const toChunk = [];

  for (const [biblioId, rec] of byBiblio) {
    const raw = toRawBook(rec);
    const descLen = (raw.description || "").length;
    const existing = byBiblioId.get(biblioId) || byTitle.get(norm(raw.title));

    if (existing) {
      // Keep the richer description; audit TOC/summaries usually beat thin DB text.
      if (descLen > (existing.description || "").length) {
        if (WRITE) {
          const { book } = await upsertBook(raw);
          if (book) toChunk.push({ id: book.id, title: book.title, description: raw.description });
        }
        enriched++;
      } else {
        keptExisting++;
        if (WRITE) toChunk.push({ id: existing.id, title: existing.title, description: existing.description });
      }
      continue;
    }

    if (WRITE) {
      const { book } = await upsertBook(raw);
      if (book) toChunk.push({ id: book.id, title: book.title, description: raw.description });
    }
    created++;
  }

  // Chunk + embed (local description-first path — chunks only when there is
  // enough description text, exactly like the live sync's ingestion).
  let chunked = 0;
  if (WRITE) {
    for (const b of toChunk) {
      if (!b.description || b.description.length < DESCRIPTION_FIRST_MIN_CHARS) continue;
      try {
        const res = await ingestBookContent(b.id, [], b.description);
        if (res.chunksCreated > 0) chunked++;
      } catch (err) {
        console.warn(`[import] chunking failed for "${b.title}": ${err.message}`);
      }
    }
  }

  console.log(`\n[${ts()}] === ${WRITE ? "IMPORT" : "DRY RUN"} ===`);
  console.log(`records: ${byBiblio.size} | new: ${created} | enriched: ${enriched} | kept existing: ${keptExisting}${WRITE ? ` | re-chunked: ${chunked}` : " (use --write to apply)"}`);

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(`[${ts()}] FAILED:`, err?.message || err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
