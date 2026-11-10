const { SOURCE_TYPES, MAX_BOOK_AGE_YEARS, SUPPLEMENTARY_MAX_PER_COURSE } = require("../utils/constants");
const { deduplicateBooks } = require("../utils/book-sync.utils");
const {
  fetchOapenCsv,
  selectOapenBooksFromFile,
} = require("../clients/oapen-csv.client");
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
    // Discovery: the open CSV feed is the corpus, the AI course keywords pick
    // from it. Without keywords there is nothing to rank, so skip rather than
    // ingest an arbitrary slice of the catalogue (the old behaviour).
    const currentYear = new Date().getFullYear();
    const minYear = currentYear - MAX_BOOK_AGE_YEARS;
    const keywords = (queries || []).filter((q) => typeof q === "string" && q.trim());
    if (keywords.length === 0) {
      console.warn("[bookSync] OAPEN skipped: no course keywords to rank the catalogue against");
      await finishSyncJob(job.id, {
        status: "COMPLETED",
        recordsFetched: 0, recordsCreated: 0, recordsUpdated: 0, recordsFailed: 0,
        errorMessage: "No course keywords available; OAPEN selection needs them",
      });
      return { jobId: job.id, fetched: 0, created: 0, updated: 0, failed: 0, books };
    }

    const csvPath = await fetchOapenCsv();
    const maxResults = keywords.length * SUPPLEMENTARY_MAX_PER_COURSE;
    const { books: rawBooks, scanned } = await selectOapenBooksFromFile(csvPath, {
      keywords, minYear, maxResults, booksOnly: true,
    });
    console.log(`[bookSync] OAPEN CSV: ${scanned} rows scanned, ${rawBooks.length} selected for ${keywords.length} keyword(s), min year ${minYear}`);
    if (rawBooks.length === 0) {
      console.log(`[bookSync] OAPEN keyword sample: ${JSON.stringify(keywords.slice(0, 8))}`);
    }

    fetched = rawBooks.length;
    // selectOapenBooks already applied the per-keyword cap.
    const deduped = deduplicateBooks(rawBooks);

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
