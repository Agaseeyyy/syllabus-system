const { SOURCE_TYPES, KOHA_MIN_YEAR } = require("../utils/constants");
const { deduplicateBooks } = require("../utils/bookSync.utils");
const { resolveOfficialLibrarySource } = require("../utils/koha.adapter");
const { upsertBook, findExistingBook } = require("../book.repository");
const { createSyncJob, finishSyncJob } = require("../syncJob.repository");

async function syncBooksFromKoha({ maxPages = 500, perPage = 100, earlyStopOnExisting = true } = {}) {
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
  let hadFetchError = null;
  let consecutiveEmptyPages = 0;
  const books = [];

  try {
    const currentYear = new Date().getFullYear();

    // Paginate through Koha REST API catalog batches
    for (let page = 1; page <= maxPages; page++) {
      let batch;
      try {
        batch = await source.fetchCatalogBatch({ page, perPage });
        if (!batch.books || batch.books.length === 0) break;
      } catch (err) {
        hadFetchError = err;
        console.error(`[bookSync] Koha catalog batch page ${page} failed:`, err?.message);
        break;
      }

      fetched += batch.books.length;
      const deduped = deduplicateBooks(batch.books);
      const filtered = deduped.filter((book) => {
        if (!book.publishYear) return true;
        return book.publishYear >= KOHA_MIN_YEAR;
      });

      let pageNewBooksCount = 0;
      const MARC_CONCURRENCY = 6;

      let _idx = 0;
      async function _processOne() {
        while (_idx < filtered.length) {
          const raw = filtered[_idx++];
          try {
            const biblioId = raw.rawData?.biblioId || (raw.sourceUrls?.[0] ? raw.sourceUrls[0].match(/biblionumber=(\d+)/)?.[1] : null);
            const existing = await findExistingBook(raw);
            const hasFullDescription = existing?.description && existing.description.length > 50;
            if (!hasFullDescription && biblioId) {
              try {
                const detail = await source.getBiblioMarc(biblioId);
                if (detail) {
                  if (detail.description && !raw.description) raw.description = detail.description;
                  if (detail.isbn13 && !raw.isbn13) raw.isbn13 = detail.isbn13;
                  if (detail.isbn10 && !raw.isbn10) raw.isbn10 = detail.isbn10;
                  if (detail.publishYear && !raw.publishYear) raw.publishYear = detail.publishYear;
                  if (detail.publisher && !raw.publisher) raw.publisher = detail.publisher;
                  if (detail.authors?.length > 0 && (!raw.authors || raw.authors.length === 0)) raw.authors = detail.authors;
                  if (detail.rawData) raw.rawData = { ...raw.rawData, ...detail.rawData };
                }
              } catch (_) {}
            }
            const { created: isNew } = await upsertBook(raw);
            if (isNew) {
              created += 1;
              pageNewBooksCount += 1;
            } else {
              updated += 1;
            }
            books.push({ title: raw.title, authors: raw.authors, sourceUrls: raw.sourceUrls });
          } catch {
            failed += 1;
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(MARC_CONCURRENCY, filtered.length) }, () => _processOne()));

      if (batch.books.length < perPage) break;

      // Early stop: require 3 consecutive empty pages to avoid false stop when the 2015-2020 tail is deeper than page 1.
      if (earlyStopOnExisting && pageNewBooksCount === 0 && filtered.length > 0) {
        consecutiveEmptyPages += 1;
        if (consecutiveEmptyPages >= 3) {
          console.log(`[bookSync] Koha catalog up-to-date (no new books for 3 pages, last page ${page}), stopping pagination early.`);
          break;
        }
      } else {
        consecutiveEmptyPages = 0;
      }
    }

    const finalStatus = hadFetchError && fetched === 0 ? "FAILED" : "COMPLETED";
    const finalError = hadFetchError && fetched === 0 ? hadFetchError.message : null;
    await finishSyncJob(job.id, {
      status: finalStatus,
      recordsFetched: fetched,
      recordsCreated: created,
      recordsUpdated: updated,
      recordsFailed: failed,
      ...(finalError ? { errorMessage: finalError } : {}),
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
