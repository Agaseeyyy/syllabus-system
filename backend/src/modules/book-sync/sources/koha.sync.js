const { SOURCE_TYPES, KOHA_MIN_YEAR } = require("../utils/constants");
const {
  cleanTitlePart,
  deduplicateBooks,
  isBlankText,
  mergeAuthors,
  mergeRawData,
  normalizeDescription,
} = require("../utils/book-sync.utils");
const { createAdaptiveConcurrencyGate } = require("../utils/koha-concurrency");
const { resolveOfficialLibrarySource } = require("../clients/koha.adapter");
const { refreshMissingKohaYears } = require("./koha-year-refresh");
const { upsertBook, findExistingBook } = require("../book.repository");
const { createSyncJob, updateSyncJobProgress, finishSyncJob, isCancelRequested } = require("../sync-job.repository");

const MAX_FAILED_PAGES_TO_RETRY_PER_RUN = 20;

function isKohaYearInRange(publishYear) {
  return !publishYear || publishYear >= KOHA_MIN_YEAR;
}

// Prefer MARC publication/copyright dates over the item-callnumber year fallback.
function mergeMarcDetail(raw, detail) {
  if (!detail) return;

  const currentDescription = normalizeDescription(raw.description);
  const detailDescription = normalizeDescription(detail.description);
  if (
    detailDescription &&
    (!currentDescription ||
      (currentDescription.length <= 50 && detailDescription.length > currentDescription.length))
  ) {
    raw.description = detailDescription;
  }

  if (detail.title && (isBlankText(raw.title) || cleanTitlePart(raw.title) !== raw.title.trim())) {
    raw.title = detail.title;
  }
  if (detail.subtitle) {
    if (isBlankText(raw.subtitle) || cleanTitlePart(raw.subtitle) !== raw.subtitle.trim()) {
      raw.subtitle = detail.subtitle;
    }
  } else if (isBlankText(raw.subtitle)) {
    raw.subtitle = null;
  }

  if (detail.isbn13 && !raw.isbn13) raw.isbn13 = detail.isbn13;
  if (detail.isbn10 && !raw.isbn10) raw.isbn10 = detail.isbn10;
  const currentYearPriority = raw.publishYearSource === "publication" ? 2 : raw.publishYearSource === "copyright" ? 1 : 0;
  const detailYearPriority = detail.publishYearSource === "publication" ? 2 : detail.publishYearSource === "copyright" ? 1 : 0;
  if (detail.publishYear && detailYearPriority >= currentYearPriority) {
    raw.publishYear = detail.publishYear;
    raw.publishYearSource = detail.publishYearSource;
  }
  if (detail.publisher && !raw.publisher) raw.publisher = detail.publisher;
  raw.authors = mergeAuthors(raw.authors, detail.authors);
  if (detail.rawData) raw.rawData = mergeRawData(raw.rawData, detail.rawData);
  if (raw.publishYearSource && raw.rawData) {
    raw.rawData.kohaPublishYearSource = raw.publishYearSource;
  }
}

/**
 * startPage/deadlineMs/onPageDone enable the resumable nightly sweep:
 * startPage resumes from the persisted cursor, deadlineMs stops the scan
 * cleanly when the time budget runs out, and onPageDone(page) is awaited
 * after each processed or recorded-skipped page so the caller can persist progress.
 * refreshMissingYearsFirst resolves stored null-year Koha books from saved item
 * metadata and MARC IDs before a manual full catalog walk.
 */
async function syncBooksFromKoha({
  maxPages = 500,
  perPage = 100,
  earlyStopOnExisting = true,
  startPage = 1,
  deadlineMs = null,
  onPageDone = null,
  retryPages = [],
  persistRetryState = false,
  refreshMissingYearsFirst = false,
} = {}) {
  const pendingFailedPages = new Set(
    [...new Set(retryPages.filter((page) => Number.isInteger(page) && page >= 1 && page <= maxPages))],
  );
  const dateEnrichment = {
    missingYearRecordsSeen: 0,
    marcFetchAttempts: 0,
    marcYearResolved: 0,
    marcYearUnresolved: 0,
  };
  const jobMetadata = () => ({
    ...(persistRetryState
      ? { kohaSweep: { pendingFailedPages: [...pendingFailedPages] } }
      : {}),
    dateEnrichment: { ...dateEnrichment },
  });
  const source = resolveOfficialLibrarySource();
  const job = await createSyncJob(
    SOURCE_TYPES.CSPC_LIBRARY,
    persistRetryState ? jobMetadata() : undefined,
  );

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
  let reachedCatalogEnd = false;
  let cancelled = false;
  let consecutiveEmptyPages = 0;
  let consecutiveFetchFailures = 0;
  // One gate per run so degradation carries across pages (the server degrades
  // under a sustained scan, not per page).
  const marcGate = createAdaptiveConcurrencyGate();
  const marcFailures = [];
  const books = [];

  try {
    if (refreshMissingYearsFirst) {
      // Resolve existing records by biblio ID before the slower item-page walk.
      console.log("[bookSync] Refreshing stored Koha books with missing publication years before catalog pagination.");
      const yearRefresh = await refreshMissingKohaYears(source, async (stats) => {
        dateEnrichment.missingYearRecordsSeen = stats.recordsSeen;
        dateEnrichment.marcFetchAttempts = stats.marcFetchAttempts;
        dateEnrichment.marcYearResolved = stats.marcYearResolved;
        dateEnrichment.marcYearUnresolved = stats.marcYearUnresolved;
        await updateSyncJobProgress(job.id, {
          recordsFetched: stats.marcFetchAttempts,
          recordsUpdated: stats.marcYearResolved,
          recordsFailed: stats.marcYearUnresolved,
          metadata: jobMetadata(),
        });
      }, () => isCancelRequested(job.id));
      fetched += yearRefresh.marcFetchAttempts;
      updated += yearRefresh.marcYearResolved;
      failed += yearRefresh.marcYearUnresolved;
    }

    const deadline = deadlineMs ? Date.now() + deadlineMs : null;
    // Retry previously skipped pages first, then continue the main cursor.
    // A bounded retry list leaves time for forward progress during a prolonged outage.
    const retryPagesThisRun = new Set(
      [...pendingFailedPages].slice(0, MAX_FAILED_PAGES_TO_RETRY_PER_RUN),
    );
    const pages = [
      ...[...retryPagesThisRun].map((page) => ({ page, retry: true })),
      ...Array.from({ length: Math.max(0, maxPages - startPage + 1) }, (_, index) => ({
        page: startPage + index,
        retry: false,
      })),
    ];
    for (const { page, retry } of pages) {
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
      if (!retry && retryPagesThisRun.has(page)) {
        if (onPageDone) await onPageDone(page + 1);
        continue;
      }
      let batch;
      try {
        batch = await source.fetchCatalogBatch({ page, perPage });
        if (!batch.books || batch.books.length === 0) {
          if (!retry) {
            reachedCatalogEnd = true;
            pendingFailedPages.delete(page);
            if (persistRetryState) {
              await updateSyncJobProgress(job.id, { metadata: jobMetadata() });
            }
            break;
          }
          pendingFailedPages.delete(page);
          if (persistRetryState) {
            await updateSyncJobProgress(job.id, { metadata: jobMetadata() });
          }
          continue;
        }
      } catch (err) {
        // Record the failed page and continue so a localized Koha error does
        // not pin the catalog cursor. Stop this pass after repeated failures.
        if (!retry) consecutiveFetchFailures += 1;
        if (retry) pendingFailedPages.delete(page);
        pendingFailedPages.add(page);
        if (persistRetryState) {
          await updateSyncJobProgress(job.id, { metadata: jobMetadata() });
        }
        // Persist the skip and advance before trying another page. If the run
        // stops after consecutive failures, the next sweep starts past them.
        if (!retry && onPageDone) await onPageDone(page + 1);
        console.error(retry
          ? `[bookSync] Koha retry page ${page} failed; keeping it queued: ${err?.message}`
          : `[bookSync] Koha catalog batch page ${page} failed (${consecutiveFetchFailures}/5 consecutive): ${err?.message}`);
        if (!retry && consecutiveFetchFailures >= 5) {
          console.error(`[bookSync] 5 consecutive page failures, aborting Koha pagination.`);
          break;
        }
        continue;
      }
      if (!retry) consecutiveFetchFailures = 0;
      fetched += batch.books.length;
      const deduped = deduplicateBooks(batch.books);
      const filtered = deduped.filter((book) => isKohaYearInRange(book.publishYear));

      let pageNewBooksCount = 0;
      const pageMarcFailures = [];

      await Promise.all(filtered.map(async (raw) => {
        await marcGate.acquire();
        // Complete descriptions and known publication years avoid MARC calls;
        // the first real fetch failure halves the gate again.
        let marcOutcome = "ok";
        try {
          const biblioId = raw.rawData?.biblioId || (raw.sourceUrls?.[0] ? raw.sourceUrls[0].match(/biblionumber=(\d+)/)?.[1] : null);
          const existing = await findExistingBook(raw);
          const existingDescription = normalizeDescription(existing?.description);
          const hasFullDescription = existingDescription && existingDescription.length > 50;
          const missingYear = raw.publishYear == null && existing?.publishYear == null;
          const needsDateEnrichment = existing?.publishYear == null && raw.publishYearSource !== "publication";
          if (missingYear) dateEnrichment.missingYearRecordsSeen += 1;
          if ((!hasFullDescription || needsDateEnrichment) && biblioId) {
            if (needsDateEnrichment) dateEnrichment.marcFetchAttempts += 1;
            const detail = await source.getBiblioMarc(biblioId);
            marcOutcome = detail ? "ok" : "fail";
            if (detail) {
              mergeMarcDetail(raw, detail);
              if (missingYear) {
                if (raw.publishYear == null) {
                  dateEnrichment.marcYearUnresolved += 1;
                  failed += 1;
                } else {
                  dateEnrichment.marcYearResolved += 1;
                }
              }
            } else {
              pageMarcFailures.push({ raw, biblioId, missingYear });
            }
          } else if (missingYear) {
            dateEnrichment.marcYearUnresolved += 1;
            failed += 1;
          }
          const rawDescription = normalizeDescription(raw.description);
          if (existingDescription && existingDescription.length > (rawDescription?.length ?? 0)) {
            raw.description = existingDescription;
          }
          if (!isKohaYearInRange(raw.publishYear)) return;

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
      pendingFailedPages.delete(page);
      await updateSyncJobProgress(job.id, {
        recordsFetched: fetched,
        recordsCreated: created,
        recordsUpdated: updated,
        recordsFailed: failed,
        ...(persistRetryState ? { metadata: jobMetadata() } : {}),
      });

      if (!retry && onPageDone) await onPageDone(page + 1);

      if (!retry && batch.books.length < perPage) {
        reachedCatalogEnd = true;
        break;
      }

      // Early stop: require 3 consecutive empty pages to avoid false stop when the 2015-2020 tail is deeper than page 1.
      if (!retry && earlyStopOnExisting && pageNewBooksCount === 0 && filtered.length > 0) {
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
      for (const { raw, biblioId, missingYear } of marcFailures) {
        if (missingYear) dateEnrichment.marcFetchAttempts += 1;
        const detail = await source.getBiblioMarc(biblioId);
        if (!detail) {
          if (missingYear) dateEnrichment.marcYearUnresolved += 1;
          failed += 1;
          continue;
        }
        mergeMarcDetail(raw, detail);
        await upsertBook(raw);
        repaired += 1;
        if (missingYear) {
          if (raw.publishYear == null) {
            dateEnrichment.marcYearUnresolved += 1;
            failed += 1;
          } else {
            dateEnrichment.marcYearResolved += 1;
          }
        }
      }
      await updateSyncJobProgress(job.id, {
        recordsFetched: fetched,
        recordsCreated: created,
        recordsUpdated: updated,
        recordsFailed: failed,
        ...(persistRetryState ? { metadata: jobMetadata() } : {}),
      });
      console.log(`[bookSync] MARC repair pass: ${repaired}/${marcFailures.length} recovered.`);
    }

    const unresolvedPages = [...pendingFailedPages].sort((a, b) => a - b);
    const finalStatus = cancelled
      ? "CANCELLED"
      : unresolvedPages.length > 0 || failed > 0
        ? "FAILED"
        : "COMPLETED";
    const errorMessages = [];
    if (unresolvedPages.length > 0) {
      errorMessages.push(`Catalog pages unresolved: ${unresolvedPages.join(", ")}`);
    }
    if (failed > 0) errorMessages.push(`${failed} record or MARC enrichment failure(s)`);
    const finalError = errorMessages.length > 0 ? errorMessages.join("; ") : null;
    await finishSyncJob(job.id, {
      status: finalStatus,
      recordsFetched: fetched,
      recordsCreated: created,
      recordsUpdated: updated,
      recordsFailed: failed,
      metadata: {
        ...jobMetadata(),
        ...(unresolvedPages.length > 0
          ? { skippedPages: unresolvedPages, skippedPagesNote: `Koha pages skipped after persistent errors: ${unresolvedPages.join(", ")}` }
          : {}),
      },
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

module.exports = { isKohaYearInRange, mergeMarcDetail, syncBooksFromKoha };
