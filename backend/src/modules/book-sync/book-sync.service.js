const { prisma } = require("../../shared/lib/db");
const { SOURCE_TYPES, KOHA_CATALOG_MAX_PAGES } = require("./utils/constants");
const { buildSearchQueriesFromCourses } = require("./utils/book-sync.utils");
const { generateKeywords } = require("./integrations/keyword-generator");
const { purgeStaleBooks } = require("./book.repository");
const { syncBooksFromOpenAlex } = require("./sources/openalex.sync");
const { syncBooksFromOapen, remapOapenSourceUrls } = require("./sources/oapen.sync");
const { syncBooksFromKoha } = require("./sources/koha.sync");
const { backfillDescriptions } = require("./enrichment/description-backfill");
const { ingestContentForBooks, rechunkBooksWithShortContent, upgradeThinBooks } = require("./enrichment/content-ingestion");
const { backfillEmbeddings } = require("./enrichment/embedding-backfill");

// Backfill-only phases (no external fetching). Batch sizes mirror runBookSync.
const BACKFILL_PHASES = ["descriptions", "upgrade", "rechunk", "embeddings", "content"];

async function runBackfillPhases(phases, allowedTags, onPhase) {
  const results = {};
  if (phases.includes("descriptions")) {
    if (onPhase) await onPhase("descriptions");
    results.descriptions = await backfillDescriptions({ batchSize: 50, allowedTags });
  }
  if (phases.includes("upgrade")) {
    if (onPhase) await onPhase("upgrade");
    if (!allowedTags || allowedTags.includes("OAPEN")) {
      results.oapenRemap = await remapOapenSourceUrls({ batchSize: 20 });
    }
    results.upgrade = await upgradeThinBooks({ batchSize: 20, allowedTags });
  }
  if (phases.includes("rechunk")) {
    if (onPhase) await onPhase("rechunk");
    results.rechunk = await rechunkBooksWithShortContent({ batchSize: 20, allowedTags });
  }
  if (phases.includes("embeddings")) {
    if (onPhase) await onPhase("embeddings");
    results.embeddings = await backfillEmbeddings({ batchSize: 50, allowedTags });
  }
  if (phases.includes("content")) {
    if (onPhase) await onPhase("content-ingestion");
    results.content = await ingestContentForBooks({ batchSize: 10, allowedTags });
  }
  if (onPhase) await onPhase(null);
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
      // others keep 10. A manual full scan is the resumable sweep: uncapped
      // (the race can't stop the worker anyway — it would orphan a RUNNING
      // scan), bounded by the Stop button and the stored page cursor.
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
          return await syncBooksFromOapen();
        } else if (sourceType === SOURCE_TYPES.CSPC_LIBRARY) {
          // Full scan = the resumable cursor sweep; a plain run is the cheap
          // head-of-catalog early-stop scan.
          return fullSync ? await sweepKohaCatalog() : await syncBooksFromKoha(kohaOptions);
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
 * Resumable manual Koha sweep: walks the catalog forward from the stored
 * cursor (no time budget — the admin Stop button ends a run, and the next one
 * resumes from the persisted page). Early-stop is deliberately off — with the
 * cursor mid-catalog, three already-known pages are the normal state, and
 * stopping there would livelock the sweep on the same pages every run. The
 * cursor replaces early-stop as the termination strategy; once a pass reaches
 * the catalog end the cursor rewinds and subsequent passes re-walk the whole
 * catalog warm (known books skip MARC fetches).
 */
async function sweepKohaCatalog() {
  const { getSyncConfig, setKohaSweepPage } = require("./sync-config.service");
  const cfg = await getSyncConfig();

  const startPage = cfg.kohaSweepPage ?? 1;
  console.log(`[bookSync] Koha sweep starting at page ${startPage} (manual, resumable)`);
  const result = await syncBooksFromKoha({
    maxPages: KOHA_CATALOG_MAX_PAGES,
    startPage,
    earlyStopOnExisting: false,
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
