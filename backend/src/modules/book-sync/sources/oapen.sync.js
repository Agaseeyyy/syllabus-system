const { SOURCE_TYPES, MAX_BOOK_AGE_YEARS, SUPPLEMENTARY_MAX_PER_COURSE } = require("../utils/constants");
const { deduplicateBooks } = require("../utils/book-sync.utils");
const {
  findItemsBySubject,
  getItemMetadata,
  getItemBitstreams,
  mapOapenMetadata,
} = require("../clients/oapen.client");
const { upsertBook } = require("../book.repository");
const { createSyncJob, finishSyncJob } = require("../sync-job.repository");

async function syncBooksFromOapen({ queries = [] } = {}) {
  const job = await createSyncJob(SOURCE_TYPES.OAPEN);
  let fetched = 0;
  let created = 0;
  let updated = 0;
  let failed = 0;
  const books = [];

  try {
    const items = await findItemsBySubject("Computer Science", { limit: 100 });
    const rawBooks = [];

    for (const item of items) {
      try {
        const meta = await getItemMetadata(item.uuid);
        const bits = await getItemBitstreams(item.uuid);
        const book = mapOapenMetadata(meta, bits);
        if (book) rawBooks.push(book);
      } catch (_) {}
    }

    fetched = rawBooks.length;
    let deduped = deduplicateBooks(rawBooks);
    // Supplementary cap: 5-8 per course (KOHA primary)
    const queryCountForCap = queries.length > 0 ? queries.length : 1;
    const maxSupplementary = queryCountForCap * SUPPLEMENTARY_MAX_PER_COURSE;
    if (deduped.length > maxSupplementary) {
      console.log(`[bookSync] OAPEN cap reached per-course (5-8/course, ${queryCountForCap} queries) — trimming ${deduped.length} -> ${maxSupplementary}`);
      deduped = deduped.slice(0, maxSupplementary);
    }
    const currentYear = new Date().getFullYear();

    for (const raw of deduped) {
      if (raw.publishYear && raw.publishYear < currentYear - MAX_BOOK_AGE_YEARS) continue;
      try {
        raw.sourceTags = ["OAPEN"];
        const { created: isNew } = await upsertBook(raw);
        if (isNew) created += 1;
        else updated += 1;
        books.push({ title: raw.title, authors: raw.authors, sourceUrls: raw.sourceUrls });
      } catch {
        failed += 1;
      }
    }

    await finishSyncJob(job.id, {
      status: "COMPLETED",
      recordsFetched: fetched,
      recordsCreated: created,
      recordsUpdated: updated,
      recordsFailed: failed,
    });
  } catch (err) {
    await finishSyncJob(job.id, {
      status: "FAILED",
      recordsFetched: fetched,
      recordsCreated: created,
      recordsUpdated: updated,
      recordsFailed: failed,
      errorMessage: err?.message ?? "Unknown error",
    });
    throw err;
  }

  return { jobId: job.id, fetched, created, updated, failed, books };
}

module.exports = { syncBooksFromOapen };
