const { prisma } = require("../../shared/lib/db");
const { SOURCE_TYPES, KOHA_SWEEP_TIME_BUDGET_MS, KOHA_CATALOG_MAX_PAGES } = require("./utils/constants");
const { buildSearchQueriesFromCourses } = require("./utils/book-sync.utils");
const { generateKeywords } = require("./integrations/keyword-generator");
const { purgeStaleBooks } = require("./book.repository");
const { syncBooksFromOpenAlex } = require("./sources/openalex.sync");
const { syncBooksFromOapen } = require("./sources/oapen.sync");
const { syncBooksFromKoha } = require("./sources/koha.sync");
const { backfillDescriptions } = require("./enrichment/description-backfill");
const { ingestContentForBooks, rechunkBooksWithShortContent, upgradeThinBooks } = require("./enrichment/content-ingestion");
const { backfillEmbeddings } = require("./enrichment/embedding-backfill");
const { runStage } = require("./utils/sync-stage");

// Backfill-only phases (no external fetching). Batch sizes mirror runBookSync.
const BACKFILL_PHASES = ["descriptions", "upgrade", "rechunk", "embeddings", "content"];

/**
 * Runs every requested phase even when an earlier one throws, then reports the
 * failures together. An aborted phase used to take the phases after it down
 * with it, which is how a description-backfill throw silently withheld
 * embeddings from the whole catalog for thirteen nights. The aggregate throw
 * keeps the admin manual run red; the nightly wraps this call in runStage, so
 * there its failure stays a log line.
 */
async function runBackfillPhases(phases, allowedTags, onPhase) {
  const results = {};
  const failures = [];

  async function runPhase(key, label, fn) {
    const outcome = await runStage(label, fn);
    if (outcome.ok) results[key] = outcome.value;
    else failures.push(`${label}: ${outcome.error}`);
  }

  if (phases.includes("descriptions")) {
    if (onPhase) await onPhase("descriptions");
    await runPhase("descriptions", "description backfill", () =>
      backfillDescriptions({ batchSize: 50, allowedTags }),
    );
  }
  if (phases.includes("upgrade")) {
    if (onPhase) await onPhase("upgrade");
    // The OAPEN URL remap phase is gone: it resolved handles through OAPEN's
    // /rest API, which now returns 403, and the CSV sync writes final URLs
    // directly, so there is nothing left to repair.
    await runPhase("upgrade", "thin-book upgrade", () =>
      upgradeThinBooks({ batchSize: 20, allowedTags }),
    );
  }
  if (phases.includes("rechunk")) {
    if (onPhase) await onPhase("rechunk");
    await runPhase("rechunk", "rechunk", () =>
      rechunkBooksWithShortContent({ batchSize: 20, allowedTags }),
    );
  }
  if (phases.includes("embeddings")) {
    if (onPhase) await onPhase("embeddings");
    await runPhase("embeddings", "embedding backfill", () =>
      backfillEmbeddings({ batchSize: 50, allowedTags }),
    );
  }
  if (phases.includes("content")) {
    if (onPhase) await onPhase("content-ingestion");
    await runPhase("content", "content ingestion", () =>
      ingestContentForBooks({ batchSize: 10, allowedTags }),
    );
  }
  if (onPhase) await onPhase(null);

  if (failures.length > 0) {
    const err = new Error(`${failures.length} backfill phase(s) failed — ${failures.join("; ")}`);
    // Let callers report how many phases broke without parsing this message.
    err.failedPhaseCount = failures.length;
    throw err;
  }
  return results;
}

async function runBookSync({ sourceTypes = [SOURCE_TYPES.OPEN_ALEX], queries, skipEnrichment = false, kohaOptions = {}, fullSync = false, onPhase } = {}) {
  await purgeStaleBooks();

  let finalQueries = queries;
  if (!finalQueries || finalQueries.length === 0) {
    let courses = [];
    const ccRows = await prisma.curriculumCourse.findMany({
      select: {
        course: { select: { id: true, title: true, courseCode: true } },
        courseDescription: true,
      },
    });
    if (ccRows.length > 0) {
      const seen = new Set();
      for (const r of ccRows) {
        if (seen.has(r.course.id)) continue;
        seen.add(r.course.id);
        courses.push({
          title: r.course.title,
          courseCode: r.course.courseCode,
          courseDescription: r.courseDescription,
        });
      }
    } else {
      courses = await prisma.courses.findMany({
        select: { title: true, courseCode: true },
      });
    }

    try {
      finalQueries = await generateKeywords(courses);
      if (finalQueries.length > 0) {
        console.log(`[bookSync] Generated ${finalQueries.length} search keywords from ${courses.length} courses`);
      }
    } catch (err) {
      console.warn(`[bookSync] AI keyword generation failed, falling back to course titles:`, err?.message);
      finalQueries = [];
    }
    // generateKeywords returns [] on unparsable/truncated output without
    // throwing — fall back so OpenAlex never syncs with zero queries.
    if (finalQueries.length === 0) {
      finalQueries = buildSearchQueriesFromCourses(courses);
      console.log(`[bookSync] Using ${finalQueries.length} course-title fallback queries`);
    }
  }

  const results = [];
  for (const sourceType of sourceTypes) {
    try {
      // Koha's catalog is large (45k+ items) and each new book may need an
      // extra MARC detail fetch — 15 min for a manual incremental scan; the
      // others keep 10. A manual full scan runs uncapped to the catalog end:
      // the race can't stop the worker anyway (it would orphan a RUNNING scan),
      // and the admin Stop button finalizes it as CANCELLED at a page boundary.
      const timeoutMs =
        sourceType === SOURCE_TYPES.CSPC_LIBRARY
          ? fullSync
            ? null
            : 900_000
          : 600_000;
      const runSource = async () => {
        if (sourceType === SOURCE_TYPES.OPEN_ALEX) {
          return await syncBooksFromOpenAlex({ queries: finalQueries });
        } else if (sourceType === SOURCE_TYPES.OAPEN) {
          // Same course keywords that drive OpenAlex. OAPEN has no server-side
          // search (its /rest API is 403 and OAI-PMH is harvest-only), so the
          // CSV feed supplies the corpus and these keywords pick from it.
          return await syncBooksFromOapen({ queries: finalQueries });
        } else if (sourceType === SOURCE_TYPES.CSPC_LIBRARY) {
          return await syncBooksFromKoha(kohaOptions);
        }
      };
      const result = timeoutMs
        ? await Promise.race([
            runSource(),
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error(`${sourceType} timed out after ${timeoutMs / 1000}s`)), timeoutMs),
            ),
          ])
        : await runSource();
      results.push(result);
    } catch (err) {
      console.error(`[bookSync] ${sourceType} failed:`, err?.message);
      results.push({ error: err.message });
    }
  }

  // An admin cancelled a source run — stop before enrichment so the manual
  // run releases its in-flight flag instead of grinding through backfills.
  if (results.some((r) => r?.cancelled)) {
    return { syncResults: results, cancelled: true };
  }

  if (skipEnrichment) {
    return { syncResults: results, skippedEnrichment: true };
  }

  // selective enrichment: only enrich books for the sources that were synced
  const enrichFilter = sourceTypes;
  if (onPhase) await onPhase("descriptions");
  const descResult = await backfillDescriptions({ batchSize: 50 });
  if (onPhase) await onPhase("rechunk");
  const rechunkResult = await rechunkBooksWithShortContent({ batchSize: 20, allowedTags: enrichFilter });
  if (onPhase) await onPhase("embeddings");
  const embeddingResult = await backfillEmbeddings({ batchSize: 50, allowedTags: enrichFilter });
  if (onPhase) await onPhase("content-ingestion");
  const contentResult = await ingestContentForBooks({ batchSize: 10, allowedTags: enrichFilter });
  if (onPhase) await onPhase(null);

  return { syncResults: results, descResult, rechunkResult, embeddingResult, contentResult };
}

/**
 * Resumable nightly Koha sweep: walks the catalog forward from the stored
 * cursor under a time budget instead of scanning all ~450 pages in one run.
 * Early-stop is deliberately off — with the cursor mid-catalog, three
 * already-known pages are the normal state, and stopping there would
 * livelock the sweep on the same pages every night. The cursor + deadline
 * replace early-stop as the termination strategy; once a pass reaches the
 * catalog end the cursor rewinds and subsequent passes re-walk the whole
 * catalog warm (books with a year and full description skip MARC fetches).
 */
async function sweepKohaCatalog({ timeBudgetMs = KOHA_SWEEP_TIME_BUDGET_MS } = {}) {
  const { getSyncConfig, setKohaSweepPage } = require("./sync-config.service");
  const cfg = await getSyncConfig();
  const recentKohaJobs = await prisma.bookSyncJob.findMany({
    where: { sourceType: SOURCE_TYPES.CSPC_LIBRARY },
    orderBy: { startedAt: "desc" },
    take: 100,
    select: { metadata: true },
  });
  const priorSweepIndex = recentKohaJobs.findIndex(({ metadata }) =>
    Array.isArray(metadata?.kohaSweep?.pendingFailedPages),
  );
  const retryPages = new Set(
    priorSweepIndex >= 0
      ? recentKohaJobs[priorSweepIndex].metadata.kohaSweep.pendingFailedPages
      : [],
  );
  const newerJobs = priorSweepIndex >= 0 ? recentKohaJobs.slice(0, priorSweepIndex) : recentKohaJobs;
  for (const { metadata } of newerJobs) {
    if (!Array.isArray(metadata?.skippedPages)) continue;
    for (const page of metadata.skippedPages) retryPages.add(page);
  }
  const retryPageList = [...retryPages];
  const validRetryPages = retryPageList.filter(
    (page) => Number.isInteger(page) && page >= 1 && page <= KOHA_CATALOG_MAX_PAGES,
  );

  const configuredStartPage = cfg.kohaSweepPage ?? 1;
  const startPage = configuredStartPage > KOHA_CATALOG_MAX_PAGES ? 1 : configuredStartPage;
  if (startPage !== configuredStartPage) await setKohaSweepPage(startPage);
  console.log(`[bookSync] Koha sweep starting at page ${startPage}, retrying ${validRetryPages.length} skipped page(s), budget ${Math.round(timeBudgetMs / 60000)}min`);
  const result = await syncBooksFromKoha({
    maxPages: KOHA_CATALOG_MAX_PAGES,
    startPage,
    deadlineMs: timeBudgetMs,
    earlyStopOnExisting: false,
    retryPages: validRetryPages,
    persistRetryState: true,
    onPageDone: (nextPage) => setKohaSweepPage(nextPage),
  });

  if (result.endReached) {
    await setKohaSweepPage(1);
    console.log(`[bookSync] Koha sweep reached catalog end; cursor reset to page 1.`);
  }
  return result;
}

module.exports = {
  runBookSync,
  runBackfillPhases,
  sweepKohaCatalog,
  BACKFILL_PHASES,
  backfillEmbeddings,
  backfillDescriptions,
  ingestContentForBooks,
  rechunkBooksWithShortContent,
  upgradeThinBooks,
};
