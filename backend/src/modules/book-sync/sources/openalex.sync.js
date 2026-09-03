const { SOURCE_TYPES, MAX_BOOK_AGE_YEARS, SUPPLEMENTARY_MAX_PER_COURSE } = require("../utils/constants");
const { deduplicateBooks } = require("../utils/book-sync.utils");
const { searchOpenAlex } = require("../clients/openalex.client");
const { upsertBook } = require("../book.repository");
const { createSyncJob, finishSyncJob } = require("../sync-job.repository");

async function syncBooksFromOpenAlex({ queries = [], limitPerQuery = SUPPLEMENTARY_MAX_PER_COURSE } = {}) {
  const job = await createSyncJob(SOURCE_TYPES.OPEN_ALEX);
  let fetched = 0;
  let created = 0;
  let updated = 0;
  let failed = 0;
  const books = [];

  try {
    const rawBooks = [];
    const currentYear = new Date().getFullYear();
    const yearFilter = `${currentYear - MAX_BOOK_AGE_YEARS}-${currentYear}`;

    for (const query of queries) {
      try {
        const result = await searchOpenAlex(query, {
          limit: limitPerQuery,
          publicationYear: yearFilter,
        });
        for (const book of result.works || []) {
          rawBooks.push(book);
        }
      } catch (err) {
        console.warn(
          `[bookSync] OpenAlex search failed for "${query}":`,
          err?.message,
        );
      }
    }
    fetched = rawBooks.length;
    let deduped = deduplicateBooks(rawBooks);
    // Supplementary cap: 5-8 per course (KOHA primary)
    const maxSupplementary = queries.length > 0 ? queries.length * SUPPLEMENTARY_MAX_PER_COURSE : deduped.length;
    if (deduped.length > maxSupplementary) {
      console.log(`[bookSync] OpenAlex cap reached per-course (5-8/course, ${queries.length} queries) — trimming ${deduped.length} -> ${maxSupplementary}`);
      deduped = deduped.slice(0, maxSupplementary);
    }

    for (const raw of deduped) {
      try {
        raw.sourceTags = ["OPEN_ALEX"];
        const { created: isNew } = await upsertBook(raw);
        if (isNew) created += 1;
        else updated += 1;
        books.push({ title: raw.title, authors: raw.authors, sourceUrls: raw.sourceUrls });
      } catch (err) {
        failed += 1;
        console.warn(
          `[bookSync] upsert failed for "${raw?.title}":`,
          err?.message,
        );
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

module.exports = { syncBooksFromOpenAlex };
