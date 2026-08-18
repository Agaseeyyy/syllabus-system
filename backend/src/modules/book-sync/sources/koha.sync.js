const { SOURCE_TYPES, MAX_BOOK_AGE_YEARS } = require("../utils/constants");
const { deduplicateBooks } = require("../utils/bookSync.utils");
const { resolveOfficialLibrarySource } = require("../utils/koha.adapter");
const { upsertBook } = require("../book.repository");
const { createSyncJob, finishSyncJob } = require("../syncJob.repository");

async function syncBooksFromKoha({ queries = [], limitPerQuery = 10 } = {}) {
  const source = resolveOfficialLibrarySource();
  const job = await createSyncJob(SOURCE_TYPES.CSPC_LIBRARY);

  if (!source) {
    await finishSyncJob(job.id, {
      status: "SKIPPED",
      errorMessage: "OFFICIAL_LIBRARY_URL is not set",
    });
    return { jobId: job.id, skipped: true };
  }

  let fetched = 0;
  let created = 0;
  let updated = 0;
  let failed = 0;
  const books = [];

  try {
    const rawBooks = [];
    for (const query of queries) {
      try {
        const results = await source.searchBooks(query, limitPerQuery);
        for (const raw of results || []) rawBooks.push(raw);
      } catch (err) {
        console.warn(
          `[bookSync] Koha search failed for "${query}":`,
          err?.message,
        );
      }
    }
    fetched = rawBooks.length;

    const deduped = deduplicateBooks(rawBooks);
    const currentYear = new Date().getFullYear();
    const filtered = deduped.filter((book) => {
      if (!book.publishYear) return true;
      return book.publishYear >= currentYear - MAX_BOOK_AGE_YEARS;
    });

    for (const raw of filtered) {
      try {
        if ((!raw.description || !raw.isbn13) && raw.sourceUrls?.length > 0) {
          try {
            const url = raw.sourceUrls[0];
            const bibMatch = url.match(/biblionumber=(\d+)/);
            if (bibMatch) {
              const detail = await source.getBook(bibMatch[1]);
              if (detail?.description) raw.description = detail.description;
              if (detail?.isbn13) raw.isbn13 = detail.isbn13;
              if (detail?.isbn10) raw.isbn10 = detail.isbn10;
            }
          } catch (_) {}
        }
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

module.exports = { syncBooksFromKoha };
