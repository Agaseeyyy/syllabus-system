const { prisma } = require("../../../shared/lib/db");
const { SOURCE_TYPES, KOHA_MIN_YEAR } = require("../utils/constants");
const {
  deduplicateBooks,
  mergeMarcDetail,
  needsMarcReenrichment,
} = require("../utils/koha-record-merge");
const { normalizeDescription } = require("../utils/book-sync.utils");
const { createAdaptiveConcurrencyGate } = require("../utils/koha-concurrency");
const { resolveOfficialLibrarySource } = require("../clients/koha.adapter");
const { refreshMissingKohaYears } = require("./koha-year-refresh");
const { upsertBook, findExistingBook } = require("../book.repository");
const { createSyncJob, updateSyncJobProgress, finishSyncJob, isCancelRequested } = require("../sync-job.repository");

const MAX_FAILED_PAGES_TO_RETRY_PER_RUN = 20;
// Row-level errors are logged per row but only the first few are echoed into
// the job metadata; a systemic break would otherwise store thousands of copies.
const MAX_ROW_ERRORS_LOGGED = 10;
// The repair query over-fetches this many rows per batch so the absent-TOC
// predicate (which Prisma cannot express as a where clause) still gets its
// share of the window. In the clone, 21% of CSPC rows qualified only through
// that predicate, so 4x leaves a wide margin.
const REPAIR_OVERFETCH = 4;

function isKohaYearInRange(publishYear) {
  return !publishYear || publishYear >= KOHA_MIN_YEAR;
}

// The prefilter drops pre-2020 items before the MARC enrichment loop, to keep
// a full sweep from re-reading tens of thousands of excluded books. But the
// item-level year is often a callnumber guess years off from the real date: a
// row already ingested as in-range must survive, because the loop re-reads the
// authoritative MARC year and heals a missing TOC/subjects. Dropping it there
// left such rows permanently thin, reported only as an innocuous "skip".
// Returns true only when the row can be skipped outright.
function isPrefilterYearSkip(book, inScopeStoredBiblioIds) {
  if (book.publishYear == null || isKohaYearInRange(book.publishYear)) return false;
  return !inScopeStoredBiblioIds.has(String(book.rawData?.biblioId ?? ""));
}

function isStoredKohaBookMatch(raw, book) {
  const biblioId = raw?.rawData?.biblioId;
  const storedBiblioId = book?.rawData?.biblioId;
  return Boolean(biblioId) && String(storedBiblioId) === String(biblioId);
}

// Stored rows can carry a biblioId left over from an earlier linkage while
// their sourceUrls point at different records (the legacy title-match/URL-union
// upsert). For those rows the URL record is the one the user clicked and the
// one citations resolve to, so prefer it.
function resolveRowBiblioId(row) {
  const urls = Array.isArray(row?.sourceUrls) ? row.sourceUrls : [];
  const fromUrl = urls
    .map((u) => (typeof u === "string" ? u.match(/biblionumber=(\d+)/)?.[1] : null))
    .find(Boolean);
  const stored = row?.rawData?.biblioId;
  if (fromUrl && stored && fromUrl !== String(stored)) return fromUrl;
  return fromUrl || (stored != null ? String(stored) : null);
}

/**
 * Bounded, resumable MARC re-enrichment for stored CSPC rows that a pre-fix
 * sync left thin (blank/whitespace/short description, no TOC, no chunks).
 * Only refreshes MARC-derived metadata on existing rows — never creates,
 * merges, or deletes rows, so a batch cannot lose catalog content. The cursor
 * (last processed book id) lets a capped run continue where it stopped.
 */
async function repairStoredKohaDescriptions({
  source,
  marcGate,
  deadline = null,
  limit = 1000,
  batchSize = 50,
  afterId = null,
  rechunk = false,
  dryRun = false,
}) {
  const { ingestBookContent } = require("../../book-lookup");
  const summary = { scanned: 0, inspected: 0, repaired: 0, fetchFailures: 0, rechunked: 0 };
  const results = [];
  let cursor = afterId;
  let stopReason = "limit";

  while (summary.scanned < limit) {
    const rows = await prisma.book.findMany({
      where: {
        sourceTags: { array_contains: SOURCE_TYPES.CSPC_LIBRARY },
        ...(cursor ? { id: { gt: cursor } } : {}),
        OR: [
          { description: null },
          { description: { not: { contains: "Table of Contents" } } },
          { chunks: { none: {} } },
          // Prisma JSON path filters only match keys that are present, so the
          // "TOC key was never written" case (the one the old upsert wipe
          // produced) cannot be expressed as a where clause. This predicate
          // matches every row and keeps a SQL-only count from being needed;
          // the real filter is needsMarcReenrichment on the fetched rows.
          { NOT: { rawData: { path: ["tableOfContents"], array_starts_with: [] } } },
        ],
      },
      orderBy: { id: "asc" },
      // Fetch wider than the batch so absent-TOC rows are not starved by rows
      // the predicate below rejects; the loop advances on the last fetched id.
      take: Math.min(batchSize * REPAIR_OVERFETCH, limit - summary.scanned),
      select: {
        id: true,
        title: true,
        subtitle: true,
        description: true,
        authors: { select: { name: true, openLibraryKey: true } },
        publishYear: true,
        rawData: true,
        sourceUrls: true,
        _count: { select: { chunks: true } },
      },
    });
    if (rows.length === 0) {
      stopReason = "end";
      break;
    }

    // A missing TOC key survives a description that never needed repair, so the
    // predicate has to run over the wider window, not only over the candidates
    // the where clause picked.
    const thin = rows.filter((row) => needsMarcReenrichment(row));
    summary.scanned += rows.length;
    summary.inspected += thin.length;

    await Promise.all(thin.map(async (row) => {
      const biblioId = resolveRowBiblioId(row);
      if (!biblioId) return;
      await marcGate.acquire();
      let outcome = "ok";
      try {
        const detail = await source.getBiblioMarc(biblioId);
        if (!detail) {
          summary.fetchFailures += 1;
          outcome = "fail";
          return;
        }
        const raw = {
          title: row.title,
          subtitle: row.subtitle,
          description: row.description,
          authors: row.authors || [],
          publishYear: row.publishYear,
          rawData: row.rawData,
          sourceUrls: row.sourceUrls || [],
        };
        mergeMarcDetail(raw, detail);
        // The detail's rawData carries the biblioId that was just fetched, so
        // this also re-anchors a row whose stored biblioId had drifted.
        if (!isStoredKohaBookMatch(raw, { ...row, rawData: { biblioId } })) return;

        if (dryRun) {
          summary.repaired += 1;
          results.push({ title: raw.title, before: row.title, description: raw.description });
          return;
        }

        await prisma.book.update({
          where: { id: row.id },
          data: {
            title: raw.title,
            subtitle: raw.subtitle,
            description: raw.description,
            rawData: raw.rawData,
            ...(raw.publishYear != null ? { publishYear: raw.publishYear } : {}),
          },
        });
        summary.repaired += 1;
        results.push({ title: raw.title, authors: raw.authors, sourceUrls: raw.sourceUrls });

        if (rechunk) {
          const { chunksCreated } = await ingestBookContent(row.id, [], raw.description);
          if (chunksCreated > 0) summary.rechunked += 1;
        }
      } catch (err) {
        summary.fetchFailures += 1;
        outcome = "fail";
        console.warn(`[bookSync] MARC repair failed for "${row.title}":`, err?.message);
      } finally {
        marcGate.release(outcome);
      }
    }));

    cursor = rows[rows.length - 1].id;
    // The window is now batchSize * REPAIR_OVERFETCH wide; stop once the
    // requested number of rows has been examined, not one batch in.
    if (summary.scanned >= limit) {
      stopReason = "limit";
      break;
    }
    if (deadline && Date.now() >= deadline) {
      stopReason = "deadline";
      break;
    }
  }

  summary.failed = summary.fetchFailures;
  return {
    ...summary,
    summary: { ...summary, stopReason },
    // A run stopped by "limit" can be resumed from the last fetched id; "end"
    // means there is nothing left, so the next pass starts over.
    nextAfterId: stopReason === "end" ? null : cursor,
    results,
  };
}

/**
 * startPage/deadlineMs/onPageDone enable the resumable nightly sweep:
 * startPage resumes from the persisted cursor, deadlineMs stops the scan
 * cleanly when the time budget runs out, and onPageDone(page) is awaited
 * after each processed or recorded-skipped page so the caller can persist progress.
 * refreshMissingYearsFirst resolves stored null-year Koha books from saved item
 * metadata and MARC IDs before a manual full catalog walk.
 * repairStoredDescriptions runs a bounded, resumable MARC re-enrichment pass
 * over stored CSPC rows whose description/TOC/chunks are still thin — the rows
 * a pre-fix sync left behind. It never deletes rows; it only refreshes MARC
 * metadata (and chunks with rechunkAfterRepair).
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
  repairStoredDescriptions = false,
  repairBatchSize = 50,
  repairMaxRows = 1000,
  repairAfterId = null,
  rechunkAfterRepair = false,
} = {}) {
  const pendingFailedPages = new Set(
    [...new Set(retryPages.filter((page) => Number.isInteger(page) && page >= 1 && page <= maxPages))],
  );
  const dateEnrichment = {
    missingYearRecordsSeen: 0,
    marcFetchAttempts: 0,
    marcYearResolved: 0,
    marcYearUnresolved: 0,
    // Rows re-read because the stored row had no tableOfContents key. Visible
    // so a sweep that keeps re-reading damaged rows is not silent.
    tocRepairAttempts: 0,
    // Pre-2020 items whose stored row is still in scope, kept in the walk so
    // their metadata heals instead of being stranded by the year cutoff.
    storedRowYearPreserved: 0,
  };
  // A persistent-500 page recovered by the client's aligned sub-page fallback:
  // some item ranks can still be unreadable (500 even at perPage=1). Keep them
  // visible in job metadata rather than silently dropping them with the page.
  const unreadableItems = [];
  let catalogPageFallbacks = 0;
  const jobMetadata = () => ({
    ...(persistRetryState
      ? { kohaSweep: { pendingFailedPages: [...pendingFailedPages] } }
      : {}),
    dateEnrichment: { ...dateEnrichment },
    ...(degradedEnrichment > 0 ? { degradedEnrichment } : {}),
    ...(catalogPageFallbacks > 0
      ? { catalogPageFallbacks, unreadableItems: [...unreadableItems] }
      : {}),
    ...(skippedNoYear > 0 || skippedTooOld > 0 ? { skippedByYearPolicy: { noYear: skippedNoYear, beforeMinYear: skippedTooOld } } : {}),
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
  // MARC reads that timed out on the provider side. The row was still ingested
  // from item data; this is degraded enrichment, not a failed import. Keeping
  // it out of `failed` stops a fully completed sweep from being labelled FAILED.
  let degradedEnrichment = 0;
  // Books the catalog cannot date at all, or dates before KOHA_MIN_YEAR, are
  // skipped by policy rather than broken. Counting them as failures marked a
  // clean page FAILED whenever the shelf held an old or undated title.
  let skippedNoYear = 0;
  let skippedTooOld = 0;
  let reachedCatalogEnd = false;
  let cancelled = false;
  let consecutiveEmptyPages = 0;
  // One gate per run so degradation carries across pages (the server degrades
  // under a sustained scan, not per page).
  const marcGate = createAdaptiveConcurrencyGate();
  const marcFailures = [];
  const rowErrors = [];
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
          recordsFailed: 0,
          metadata: jobMetadata(),
        });
      }, () => isCancelRequested(job.id));
      fetched += yearRefresh.marcFetchAttempts;
      updated += yearRefresh.marcYearResolved;
      degradedEnrichment += yearRefresh.marcYearUnresolved;
    }

    if (repairStoredDescriptions) {
      const repair = await repairStoredKohaDescriptions({
        source,
        marcGate,
        deadline: deadlineMs ? Date.now() + deadlineMs : null,
        limit: repairMaxRows,
        batchSize: repairBatchSize,
        afterId: repairAfterId,
        rechunk: rechunkAfterRepair,
      });
      fetched += repair.scanned;
      updated += repair.repaired;
      degradedEnrichment += repair.failed;
      books.push(...repair.results);
      console.log(
        `[bookSync] MARC repair: ${repair.repaired}/${repair.scanned} stored rows refreshed (${repair.failed} fetch failures)`,
      );
      await updateSyncJobProgress(job.id, {
        recordsFetched: fetched,
        recordsUpdated: updated,
        recordsFailed: failed,
      });
      await finishSyncJob(job.id, {
        status: repair.failed > 0 ? "FAILED" : "COMPLETED",
        recordsFetched: fetched,
        recordsCreated: 0,
        recordsUpdated: updated,
        recordsFailed: failed,
        metadata: { repair: { ...repair.summary, nextAfterId: repair.nextAfterId } },
      });
      return {
        jobId: job.id,
        fetched,
        created: 0,
        updated,
        failed,
        books,
        endReached: repair.nextAfterId == null,
        cancelled: false,
        repair: repair.summary,
        nextAfterId: repair.nextAfterId,
      };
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
    // One snapshot, not a lookup per pre-2020 item (which added ~15s per page).
    // These are the biblio ids we have already decided to keep in the catalog;
    // the prefilter must let their items through so the MARC loop can heal a
    // thin row or correct a callnumber-guessed year with the authoritative one.
    const inScopeRows = await prisma.book.findMany({
      where: {
        sourceTags: { array_contains: SOURCE_TYPES.CSPC_LIBRARY },
        OR: [{ publishYear: null }, { publishYear: { gte: KOHA_MIN_YEAR } }],
      },
      select: { rawData: true },
    });
    const inScopeStoredBiblioIds = new Set(
      inScopeRows
        .map((row) => row.rawData?.biblioId)
        .filter((id) => id != null && id !== "")
        .map(String),
    );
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
        // not pin the catalog cursor. A page that fails is queued for a retry
        // pass; the walk itself never stops on consecutive failures, because
        // stopping here silently left the rest of the catalog unscanned.
        if (retry) pendingFailedPages.delete(page);
        pendingFailedPages.add(page);
        if (persistRetryState) {
          await updateSyncJobProgress(job.id, { metadata: jobMetadata() });
        }
        // Persist the skip and advance before trying another page, so a run
        // that ends early still resumes past the failures.
        if (!retry && onPageDone) await onPageDone(page + 1);
        console.error(retry
          ? `[bookSync] Koha retry page ${page} failed; keeping it queued: ${err?.message}`
          : `[bookSync] Koha catalog batch page ${page} failed; queued for retry: ${err?.message}`);
        continue;
      }
      if (batch.catalogPageFallback) {
        catalogPageFallbacks += 1;
        if (batch.unreadableItems?.length) unreadableItems.push(...batch.unreadableItems);
      }
      fetched += batch.books.length;
      const deduped = deduplicateBooks(batch.books);
      // Undated books still need a MARC lookup, so they continue through the
      // loop below. Books already dated before the floor (by the item record,
      // or by an earlier MARC pass) are dropped here, counted as skips.
      const filtered = [];
      for (const book of deduped) {
        if (isPrefilterYearSkip(book, inScopeStoredBiblioIds)) skippedTooOld += 1;
        else filtered.push(book);
      }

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
          // The stored row has no TOC key at all: no MARC read has recorded a
          // 505 for it, or an old write dropped it. Re-read so a damaged row
          // heals on its next sweep instead of staying thin forever.
          const needsTocEnrichment =
            existing != null &&
            !Object.hasOwn(existing.rawData && typeof existing.rawData === "object" ? existing.rawData : {}, "tableOfContents");
          if (missingYear) dateEnrichment.missingYearRecordsSeen += 1;
          if ((!hasFullDescription || needsDateEnrichment || needsTocEnrichment) && biblioId) {
            if (needsDateEnrichment) dateEnrichment.marcFetchAttempts += 1;
            if (needsTocEnrichment) dateEnrichment.tocRepairAttempts += 1;
            const detail = await source.getBiblioMarc(biblioId);
            marcOutcome = detail ? "ok" : "fail";
            if (detail) {
              mergeMarcDetail(raw, detail);
              if (missingYear) {
                if (raw.publishYear == null) dateEnrichment.marcYearUnresolved += 1;
                else dateEnrichment.marcYearResolved += 1;
              }
            } else {
              pageMarcFailures.push({ raw, biblioId, missingYear });
            }
          } else if (missingYear) {
            dateEnrichment.marcYearUnresolved += 1;
          }
          const rawDescription = normalizeDescription(raw.description);
          if (existingDescription && existingDescription.length > (rawDescription?.length ?? 0)) {
            raw.description = existingDescription;
          }
          // The catalog's item year and even the MARC year can both be older
          // than the floor while the stored row was correctly ingested as
          // in-range by an earlier pass. Keep that authoritative membership so
          // the row heals (TOC/subjects) instead of being re-excluded — and so
          // a stale MARC date never downgrades a good stored year.
          if (
            existing != null &&
            existing.publishYear != null &&
            isKohaYearInRange(existing.publishYear) &&
            (raw.publishYear == null || !isKohaYearInRange(raw.publishYear))
          ) {
            // Covers two ways a fresh read undercuts a good stored year: the
            // item/MARC year is below the floor, or the MARC has no year at
            // all (but a 505). Both would otherwise hit a skip guard below and
            // strand an in-scope row, thin forever.
            raw.publishYear = existing.publishYear;
            raw.publishYearSource = "publication";
            dateEnrichment.storedRowYearPreserved += 1;
          }
          if (raw.publishYear == null) {
            // The item and the MARC both lack a date. Treated as a skip, not a
            // failure: nothing was written, so nothing broke.
            skippedNoYear += 1;
            return;
          }
          if (!isKohaYearInRange(raw.publishYear)) {
            // Policy skip: dated, but older than the catalog floor.
            skippedTooOld += 1;
            return;
          }

          const { created: isNew } = await upsertBook(raw);
          if (isNew) {
            created += 1;
            pageNewBooksCount += 1;
          } else {
            updated += 1;
          }
          books.push({ title: raw.title, authors: raw.authors, sourceUrls: raw.sourceUrls });
        } catch (err) {
          // A silent counter hid a broken import for days: every row threw and
          // the run still reported "ran". Keep the count, but always say why.
          failed += 1;
          if (rowErrors.length < MAX_ROW_ERRORS_LOGGED) {
            rowErrors.push(`${raw.rawData?.biblioId ?? "?"}: ${err?.message ?? err}`);
          }
          console.error(
            `[bookSync] row failed (biblio ${raw.rawData?.biblioId ?? "?"}): ${err?.message ?? err}`,
          );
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

      // A fallback page can legitimately return fewer than perPage books: the
      // unreadable ranks were dropped, not the end of the catalog. Only a full
      // primary fetch that comes back short signals the tail of the catalog.
      if (!retry && !batch.catalogPageFallback && batch.books.length < perPage) {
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
          // No MARC at all. The item was already upserted from its own data in
          // the first pass; this is only a provider-side MARC timeout. Count it
          // as degraded enrichment, not a failed import, and name the biblio so
          // the reason is visible in the logs instead of a silent counter.
          degradedEnrichment += 1;
          console.warn(`[bookSync] MARC enrichment timed out for biblio ${biblioId} (row already ingested)`);
          continue;
        }
        mergeMarcDetail(raw, detail);
        if (raw.publishYear != null && !isKohaYearInRange(raw.publishYear)) {
          // The retry resolved a date below the floor: policy skip.
          skippedTooOld += 1;
          continue;
        }
        await upsertBook(raw);
        repaired += 1;
        if (missingYear) {
          if (raw.publishYear == null) dateEnrichment.marcYearUnresolved += 1;
          else dateEnrichment.marcYearResolved += 1;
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
    // FAILED means the sync did not do its job: an unresolved catalog page or a
    // row that threw on write. Provider-side MARC timeouts are degraded
    // enrichment, not a failed import — the row was already ingested from item
    // data — so they must not flip a completed sweep to FAILED.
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
    if (degradedEnrichment > 0) {
      errorMessages.push(
        `${degradedEnrichment} MARC enrichment read(s) timed out on the provider (rows ingested from item data)`,
      );
    }
    if (catalogPageFallbacks > 0) {
      errorMessages.push(
        `${catalogPageFallbacks} Koha page(s) recovered by aligned sub-page fallback` +
        (unreadableItems.length > 0
          ? `; ${unreadableItems.length} item rank(s) still unreadable: ${unreadableItems.join(", ")}`
          : ""),
      );
    }
    const skipped = skippedNoYear + skippedTooOld;
    if (skipped > 0) {
      const parts = [];
      if (skippedNoYear > 0) parts.push(`${skippedNoYear} with no date in the catalog`);
      if (skippedTooOld > 0) parts.push(`${skippedTooOld} older than ${KOHA_MIN_YEAR}`);
      errorMessages.push(`${skipped} book(s) skipped by year policy (${parts.join(", ")})`);
    }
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
        ...(rowErrors.length > 0 ? { rowErrors } : {}),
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

  return { jobId: job.id, fetched, created, updated, failed, skippedNoYear, skippedTooOld, books, endReached: reachedCatalogEnd, cancelled };
}

module.exports = { isKohaYearInRange, isPrefilterYearSkip, mergeMarcDetail, repairStoredKohaDescriptions, syncBooksFromKoha };
