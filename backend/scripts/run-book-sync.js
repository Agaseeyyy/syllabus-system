#!/usr/bin/env node
// Manually triggers book sync and enrichment without waiting for the nightly cron.
//
// Usage:
//   node scripts/run-book-sync.js [--sources=openalex,oapen,cspc] [--all]
//                                [--koha-pages=10] [--course="web system"]
//                                [--queries="q1,q2"] [--no-enrich]
//                                [--embeddings] [--descriptions] [--ingest] [--help]
//
// Examples:
//   node scripts/run-book-sync.js --sources=cspc                        # only CSPC (Koha) catalog
//   node scripts/run-book-sync.js --sources=koha --koha-pages=20        # sync 20 pages (2,000 items) from Koha
//   node scripts/run-book-sync.js --sources=openalex,oapen              # openalex + oapen
//   node scripts/run-book-sync.js --all                                 # all sources (openalex, oapen, cspc)
//   node scripts/run-book-sync.js --course="web system"                 # course-specific keywords
//   node scripts/run-book-sync.js --embeddings                         # only backfill missing vector embeddings
//   node scripts/run-book-sync.js --descriptions                       # only backfill missing descriptions
//   node scripts/run-book-sync.js --ingest                             # only run RAG content chunk ingestion
//
// Notes:
//   - CSPC_LIBRARY (Koha) requires OFFICIAL_LIBRARY_URL in .env (e.g. https://library.cspc.edu.ph).
//   - Ingests all library materials (Books, Theses, Serials) with Table of Contents & MARC metadata.

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const { SOURCE_TYPES } = require("../src/modules/book-sync/utils/constants");
const bookSync = require("../src/modules/book-sync/bookSync.service");

// Clean exit on Ctrl+C.
process.on("SIGINT", () => {
  console.log("\n[run-book-sync] interrupted (SIGINT), exiting.");
  process.exit(130);
});

function parseArgs(argv) {
  const args = {
    sources: [],
    all: false,
    queries: null,
    course: null,
    kohaPages: 10,
    kohaPerPage: 100,
    embeddings: false,
    descriptions: false,
    searchEnrich: false,
    rechunk: false,
    ingest: false,
    noEnrich: false,
    help: false,
  };

  for (let i = 2; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--help" || token === "-h") {
      args.help = true;
    } else if (token === "--all") {
      args.all = true;
    } else if (token === "--embeddings") {
      args.embeddings = true;
    } else if (token === "--descriptions") {
      args.descriptions = true;
    } else if (token === "--search-enrich") {
      args.searchEnrich = true;
    } else if (token === "--rechunk") {
      args.rechunk = true;
    } else if (token === "--ingest") {
      args.ingest = true;
    } else if (token === "--no-enrich") {
      args.noEnrich = true;
    } else if (token.startsWith("--sources=")) {
      args.sources = token.slice("--sources=".length).split(",").map((s) => s.trim()).filter(Boolean);
    } else if (token.startsWith("--queries=")) {
      args.queries = token.slice("--queries=".length).split(",").map((s) => s.trim()).filter(Boolean);
    } else if (token.startsWith("--course=")) {
      args.course = token.slice("--course=".length).trim();
    } else if (token.startsWith("--koha-pages=") || token.startsWith("--pages=")) {
      const val = parseInt(token.split("=")[1], 10);
      if (!isNaN(val) && val > 0) args.kohaPages = val;
    } else if (token.startsWith("--koha-per-page=")) {
      const val = parseInt(token.split("=")[1], 10);
      if (!isNaN(val) && val > 0) args.kohaPerPage = val;
    } else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")) {
      if (token === "--sources") args.sources = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
      else if (token === "--queries") args.queries = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
      else if (token === "--course") args.course = argv[++i].trim();
      else if (token === "--koha-pages" || token === "--pages") args.kohaPages = parseInt(argv[++i], 10) || 10;
    }
  }
  return args;
}

function resolveSources(selected) {
  const map = {
    OPENALEX: SOURCE_TYPES.OPEN_ALEX,
    OPEN_ALEX: SOURCE_TYPES.OPEN_ALEX,
    OAPEN: SOURCE_TYPES.OAPEN,
    CSPC: SOURCE_TYPES.CSPC_LIBRARY,
    KOHA: SOURCE_TYPES.CSPC_LIBRARY,
    CSPC_LIBRARY: SOURCE_TYPES.CSPC_LIBRARY,
  };
  const resolved = [];
  for (const name of selected) {
    const key = name.toUpperCase().replace(/-/g, "_");
    if (map[key]) {
      resolved.push(map[key]);
    } else {
      console.warn(`[run-book-sync] ignoring unknown source "${name}" (valid: openalex, oapen, cspc/koha)`);
    }
  }
  return [...new Set(resolved)];
}

async function getCourses(filter) {
  const { prisma } = require("../src/shared/lib/db");
  const where = filter
    ? {
        OR: [
          { course: { title: { contains: filter, mode: "insensitive" } } },
          { course: { courseCode: { contains: filter, mode: "insensitive" } } },
        ],
      }
    : undefined;

  const ccRows = await prisma.curriculumCourse.findMany({
    where,
    select: {
      course: { select: { id: true, title: true, courseCode: true } },
      courseDescription: true,
    },
  });
  if (ccRows.length > 0) {
    const seen = new Set();
    const courses = [];
    for (const r of ccRows) {
      if (seen.has(r.course.id)) continue;
      seen.add(r.course.id);
      courses.push({
        title: r.course.title,
        courseCode: r.course.courseCode,
        courseDescription: r.courseDescription,
      });
    }
    return courses;
  }

  const rows = await prisma.courses.findMany({ where, select: { title: true, courseCode: true } });
  return rows.map((r) => ({ title: r.title, courseCode: r.courseCode, courseDescription: undefined }));
}

async function buildQueries(courses) {
  const { generateKeywords } = require("../src/modules/book-sync/integrations/keyword-generator");
  const { buildSearchQueriesFromCourses } = require("../src/modules/book-sync/utils/bookSync.utils");
  try {
    return await generateKeywords(courses);
  } catch (err) {
    console.warn("[run-book-sync] AI keyword generation failed, using course titles:", err?.message);
    return buildSearchQueriesFromCourses(courses);
  }
}

function printHelp() {
  console.log(`
Manual book sync and enrichment runner.

Usage:
  node scripts/run-book-sync.js [options]

Source Selection:
  --sources=openalex,oapen,cspc   Comma-separated sources to sync (default: openalex,oapen).
                                  Aliases: "cspc" or "koha" for CSPC Library.
  --all                           Sync all sources (openalex, oapen, cspc).
  --koha-pages=N                  Max pages to fetch from Koha catalog (default: 10, 100 books/page).

Targeting & Filtering:
  --course="web system"          Limit keywords to one course (title or code match).
  --queries="q1,q2"               Override search keywords sent to OpenAlex.
  --no-enrich                     Only sync books; skip description/search/rechunk/embedding steps.

Standalone Enrichment Steps:
  --embeddings                    Only backfill vector embeddings for chunks missing them.
  --descriptions                  Only backfill missing book descriptions.
  --ingest                        Only run RAG content chunk ingestion for books.
  --search-enrich                 Only run search metadata enrichment.
  --rechunk                       Only rechunk books with short content.
  --help, -h                      Show this help menu.
`);
}

(async () => {
  const args = parseArgs(process.argv);
  if (args.help) {
    printHelp();
    process.exit(0);
  }

  // Standalone execution modes
  if (args.embeddings) {
    console.log("[run-book-sync] running vector embedding backfill only");
    const result = await bookSync.backfillEmbeddings({ batchSize: 50 });
    console.log("[run-book-sync] done:", JSON.stringify(result, null, 2));
    process.exit(0);
  }

  if (args.descriptions) {
    console.log("[run-book-sync] running description backfill only");
    const result = await bookSync.backfillDescriptions({ batchSize: 50 });
    console.log("[run-book-sync] done:", JSON.stringify(result, null, 2));
    process.exit(0);
  }

  if (args.ingest) {
    console.log("[run-book-sync] running RAG content ingestion only");
    const result = await bookSync.ingestContentForBooks({ batchSize: 20 });
    console.log("[run-book-sync] done:", JSON.stringify(result, null, 2));
    process.exit(0);
  }

  if (args.searchEnrich) {
    console.log("[run-book-sync] running search enrichment only");
    const result = await bookSync.enrichBooksWithSearch({ batchSize: 20 });
    console.log("[run-book-sync] done:", JSON.stringify(result, null, 2));
    process.exit(0);
  }

  if (args.rechunk) {
    console.log("[run-book-sync] running short content rechunking only");
    const result = await bookSync.rechunkBooksWithShortContent({ batchSize: 20 });
    console.log("[run-book-sync] done:", JSON.stringify(result, null, 2));
    process.exit(0);
  }

  let sourceTypes;
  if (args.all) {
    sourceTypes = Object.values(SOURCE_TYPES);
  } else if (args.sources.length > 0) {
    sourceTypes = resolveSources(args.sources);
  } else {
    sourceTypes = [SOURCE_TYPES.OPEN_ALEX, SOURCE_TYPES.OAPEN];
  }

  if (sourceTypes.includes(SOURCE_TYPES.CSPC_LIBRARY) && !process.env.OFFICIAL_LIBRARY_URL) {
    console.warn(
      "[run-book-sync] CSPC_LIBRARY requested but OFFICIAL_LIBRARY_URL is not set; " +
        "the Koha source will likely fail. Set OFFICIAL_LIBRARY_URL in .env to enable it.",
    );
  }

  if (sourceTypes.length === 0) {
    console.error("[run-book-sync] no valid sources selected; aborting.");
    process.exit(1);
  }

  // Derive course keywords if keyword-driven sources (like OpenAlex) are selected
  let queries = args.queries;
  if (!queries && sourceTypes.includes(SOURCE_TYPES.OPEN_ALEX)) {
    const courses = await getCourses(args.course);
    console.log(`[run-book-sync] using ${courses.length} course(s):`);
    for (const c of courses) console.log(`   - ${c.courseCode ?? "?"}  ${c.title}`);

    queries = await buildQueries(courses);
    console.log(`[run-book-sync] ${queries.length} keyword(s) generated for query sources:`);
    for (const q of queries) console.log(`   > ${q}`);
  }

  console.log(`[run-book-sync] starting sync for sources: ${sourceTypes.join(", ")}`);
  if (sourceTypes.includes(SOURCE_TYPES.CSPC_LIBRARY)) {
    console.log(`[run-book-sync] Koha configuration: maxPages=${args.kohaPages}, perPage=${args.kohaPerPage}`);
  }
  if (args.noEnrich) console.log("[run-book-sync] enrichment steps will be SKIPPED (--no-enrich)");

  const result = await bookSync.runBookSync({
    sourceTypes,
    queries,
    skipEnrichment: args.noEnrich,
    kohaOptions: {
      maxPages: args.kohaPages,
      perPage: args.kohaPerPage,
    },
  });

  console.log("[run-book-sync] per-source results (books queried):");
  const syncResults = Array.isArray(result.syncResults) ? result.syncResults : [];
  syncResults.forEach((r, i) => {
    const src = sourceTypes[i] ?? `source[${i}]`;
    const line = `   ${src}: fetched=${r?.fetched ?? "?"} created=${r?.created ?? "?"} updated=${r?.updated ?? "?"} failed=${r?.failed ?? "?"}`;
    console.log(r?.error ? `${line} error=${r.error}` : line);
    const books = Array.isArray(r?.books) ? r.books : [];
    if (books.length > 0) {
      books.forEach((b) => {
        const authors = Array.isArray(b.authors) ? b.authors.slice(0, 2).map((a) => a.name || a).join(", ") : "";
        console.log(`      - ${b.title ?? "(untitled)"}${authors ? `  [${authors}]` : ""}`);
      });
    }
  });

  console.log("[run-book-sync] enrichment steps:");
  if (args.noEnrich || !result.descResult) {
    console.log("   (skipped)");
  } else {
    console.log(`   descriptions=${result.descResult?.created ?? "?"} updated=${result.descResult?.updated ?? "?"}`);
    console.log(`   searchEnrich=${result.searchResult?.updated ?? "?"}`);
    console.log(`   rechunk=${result.rechunkResult?.updated ?? "?"}`);
    console.log(`   embeddings=${result.embeddingResult?.created ?? "?"} updated=${result.embeddingResult?.updated ?? "?"}`);
    console.log(`   contentIngest=${result.contentResult?.updated ?? "?"}`);
  }

  process.exit(0);
})().catch((err) => {
  console.error("[run-book-sync] failed:", err?.stack || err?.message || err);
  process.exit(1);
});

