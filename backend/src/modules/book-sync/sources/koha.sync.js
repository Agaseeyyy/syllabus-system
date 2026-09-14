const { SOURCE_TYPES, KOHA_MIN_YEAR } = require("../utils/constants");
const { deduplicateBooks } = require("../utils/book-sync.utils");
const { createAdaptiveConcurrencyGate } = require("../utils/koha-concurrency");
const { resolveOfficialLibrarySource } = require("../clients/koha.adapter");
const { upsertBook, findExistingBook } = require("../book.repository");
const { createSyncJob, updateSyncJobProgress, finishSyncJob, isCancelRequested } = require("../sync-job.repository");

// Fold MARC detail into a catalog-page record without overwriting what the
// biblio embed already provided. Detail is null when the fetch exhausted
// retries; callers must check before merging.
function mergeMarcDetail(raw, detail) {
  if (!detail) return;
  if (detail.description && !raw.description) raw.description = detail.description;
  if (detail.isbn13 && !raw.isbn13) raw.isbn13 = detail.isbn13;
  if (detail.isbn10 && !raw.isbn10) raw.isbn10 = detail.isbn10;
  if (detail.publishYear && !raw.publishYear) raw.publishYear = detail.publishYear;
  if (detail.publisher && !raw.publisher) raw.publisher = detail.publisher;
  if (detail.authors?.length > 0 && (!raw.authors || raw.authors.length === 0)) raw.authors = detail.authors;
  if (detail.rawData) raw.rawData = { ...raw.rawData, ...detail.rawData };
}

/**
 * startPage/deadlineMs/onPageDone enable the resumable nightly sweep:
 * startPage resumes from the persisted cursor, deadlineMs stops the scan
 * cleanly when the time budget runs out, and onPageDone(page) is awaited
 * after each fully processed page so the caller can persist page+1.
 */
async function syncBooksFromKoha({ maxPages = 500, perPage = 100, earlyStopOnExisting = true, startPage = 1, deadlineMs = null, onPageDone = null } = {}) {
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
  let consecutiveFetchFailures = 0;
  // One gate per run so degradation carries across pages (the server degrades
  // under a sustained scan, not per page).
  const marcGate = createAdaptiveConcurrencyGate();
  const skippedPages = [];
  const marcFailures = [];
  const books = [];

  try {
    const deadline = deadlineMs ? Date.now() + deadlineMs : null;
    let reachedCatalogEnd = false;
    let cancelled = false;
    // Paginate through Koha REST API catalog batches
    for (let page = startPage; page <= maxPages; page++) {
      // Cooperative cancel: an admin flipped this job to CANCEL_REQUESTED.
      // Stop at the page boundary — the sweep cursor was already persisted
      // for the next page, so restarting after a cancel resumes here.
      if (await isCancelRequested(job.id)) {
        console.log(`[bookSync] Koha scan cancelled at page ${page} by admin request.`);
        cancelled = true;
        break;
      }
      if (deadline && Date.now() >= deadline) {
        console.log(`[bookSync] Koha sweep time budget reached at page ${page}, resuming next run.`);
        break;
      }
      let batch;
      try {
        batch = await source.fetchCatalogBatch({ page, perPage });
        if (!batch.books || batch.books.length === 0) {
          reachedCatalogEnd = true;
          break;
        }
      } catch (err) {
        // A page whose MARC data trips Koha's API returns a persistent 500
        // (confirmed live: pages 7 and 30). Skip it and keep paginating so one
        // bad record can't abort the remaining catalog; abort only after 5
        // consecutive failures, which means the server is genuinely down.
        hadFetchError = err;
        consecutiveFetchFailures += 1;
        skippedPages.push(page);
        console.error(
          `[bookSync] Koha catalog batch page ${page} failed (${consecutiveFetchFailures}/5 consecutive):`,
          err?.message,
        );
        if (consecutiveFetchFailures >= 5) {
          console.error(`[bookSync] 5 consecutive page failures, aborting Koha pagination.`);
          break;
        }
        continue;
      }
      consecutiveFetchFailures = 0;
      fetched += batch.books.length;
      const deduped = deduplicateBooks(batch.books);
      const filtered = deduped.filter((book) => {
        if (!book.publishYear) return true;
        return book.publishYear >= KOHA_MIN_YEAR;
      });

      let pageNewBooksCount = 0;
      const pageMarcFailures = [];

      await Promise.all(filtered.map(async (raw) => {
        await marcGate.acquire();
        // A page of books that all have stored descriptions releases "ok"
        // without touching Koha; the gate can only over-ramp, and the first
        // real fetch failure halves it again.
        let marcOutcome = "ok";
        try {
          const biblioId = raw.rawData?.biblioId || (raw.sourceUrls?.[0] ? raw.sourceUrls[0].match(/biblionumber=(\d+)/)?.[1] : null);
          const existing = await findExistingBook(raw);
          const hasFullDescription = existing?.description && existing.description.length > 50;
          if (!hasFullDescription && biblioId) {
            const detail = await source.getBiblioMarc(biblioId);
            marcOutcome = detail ? "ok" : "fail";
            if (detail) {
              mergeMarcDetail(raw, detail);
            } else {
              pageMarcFailures.push({ raw, biblioId });
            }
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
        } finally {
          marcGate.release(marcOutcome);
        }
      }));
      marcFailures.push(...pageMarcFailures);

      console.log(
        `[bookSync] Koha page ${page}: ${batch.books.length} items, ${filtered.length} in-range, +${pageNewBooksCount} new (fetched ${fetched}, created ${created}, updated ${updated})`,
      );
      await updateSyncJobProgress(job.id, {
        recordsFetched: fetched,
        recordsCreated: created,
        recordsUpdated: updated,
        recordsFailed: failed,
      });

      if (onPageDone) await onPageDone(page + 1);

      if (batch.books.length < perPage) {
        reachedCatalogEnd = true;
        break;
      }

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

    // Repair pass: MARC fetches that exhausted all retries were upserted
    // thin. Now that catalog paging is done, the server is no longer under
    // sustained load — retry them serially before reporting completion.
    // Skipped on cancel so an aborted run does no further Koha work.
    if (marcFailures.length > 0 && !cancelled) {
      console.log(`[bookSync] Retrying ${marcFailures.length} failed MARC enrichments...`);
      let repaired = 0;
      for (const { raw, biblioId } of marcFailures) {
        const detail = await source.getBiblioMarc(biblioId);
        if (!detail) continue;
        mergeMarcDetail(raw, detail);
        await upsertBook(raw);
        repaired += 1;
      }
      console.log(`[bookSync] MARC repair pass: ${repaired}/${marcFailures.length} recovered.`);
    }

    const finalStatus = cancelled ? "CANCELLED" : hadFetchError && fetched === 0 ? "FAILED" : "COMPLETED";
    const finalError = hadFetchError && fetched === 0 ? hadFetchError.message : null;
    await finishSyncJob(job.id, {
      status: finalStatus,
      recordsFetched: fetched,
      recordsCreated: created,
      recordsUpdated: updated,
      recordsFailed: failed,
      ...(skippedPages.length > 0
        ? { metadata: { skippedPages, skippedPagesNote: `Koha pages skipped after persistent errors: ${skippedPages.join(", ")}` } }
        : {}),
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

  return { jobId: job.id, fetched, created, updated, failed, books, endReached: reachedCatalogEnd, cancelled };
}

module.exports = { syncBooksFromKoha };
