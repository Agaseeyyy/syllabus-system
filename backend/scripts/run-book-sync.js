#!/usr/bin/env bun
// Manually triggers a book sync without waiting for the nightly cron.
//
// Usage:
//   bun scripts/run-book-sync.js [--sources=openalex,oapen,cspc] [--all]
//                               [--course="web system"] [--queries="q1,q2"]
//                               [--no-enrich] [--embeddings] [--help]
//
// Examples:
//   bun scripts/run-book-sync.js                                      # openalex + oapen, all courses
//   bun scripts/run-book-sync.js --course="web system"                # single course (faster)
//   bun scripts/run-book-sync.js --all                                # + cspc (Koha) if configured
//   bun scripts/run-book-sync.js --sources=openalex --queries="algorithms,databases"
//   bun scripts/run-book-sync.js --embeddings                        # only backfill missing embeddings
//
// Notes:
//   - CSPC_LIBRARY (Koha) is only available when OFFICIAL_LIBRARY_URL is set.
//   - Queries are optional; without them the service derives keywords from courses
//     (falls back to course titles if the AI keyword step fails). With --course the
//     keyword generation is limited to that one course, which is much faster.
//   - The script logs the course(s) used, the exact keyword queries sent to the book
//     sources, and the per-source fetched/created/updated/failed counts.

const path = require("path");
require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });

const { SOURCE_TYPES } = require("../src/modules/book-sync/utils/constants");
const bookSync = require("../src/modules/book-sync/bookSync.service");

// Clean exit on Ctrl+C so a long/background run is easy to stop.
process.on("SIGINT", () => {
  console.log("\n[run-book-sync] interrupted (SIGINT), exiting.");
  process.exit(130);
});

function parseArgs(argv) {
  const args = { sources: [], all: false, queries: null, course: null, embeddings: false, noEnrich: false, help: false };
  for (let i = 2; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--help" || token === "-h") {
      args.help = true;
    } else if (token === "--all") {
      args.all = true;
    } else if (token === "--embeddings") {
      args.embeddings = true;
    } else if (token === "--no-enrich") {
      args.noEnrich = true;
    } else if (token.startsWith("--sources=")) {
      args.sources = token.slice("--sources=".length).split(",").map((s) => s.trim()).filter(Boolean);
    } else if (token.startsWith("--queries=")) {
      args.queries = token.slice("--queries=".length).split(",").map((s) => s.trim()).filter(Boolean);
    } else if (token.startsWith("--course=")) {
      args.course = token.slice("--course=".length).trim();
    } else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")) {
      if (token === "--sources") args.sources = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
      else if (token === "--queries") args.queries = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
      else if (token === "--course") args.course = argv[++i].trim();
    }
  }
  return args;
}

function resolveSources(selected) {
  const valid = new Set(Object.values(SOURCE_TYPES));
  const resolved = [];
  for (const name of selected) {
    const upper = name.toUpperCase();
    if (valid.has(upper)) {
      resolved.push(upper);
    } else {
      console.warn(`[run-book-sync] ignoring unknown source "${name}" (valid: ${[...valid].join(", ")})`);
    }
  }
  return [...new Set(resolved)];
}

// Mirror the service's course selection so we can log which course(s) and
// keywords drive the run. Passing the resulting queries to runBookSync makes it
// skip its own (duplicate) course fetch.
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
Manual book sync runner.

  bun scripts/run-book-sync.js [options]

Options:
  --sources=openalex,oapen,cspc   Comma-separated sources to sync (default: openalex,oapen).
  --all                           Sync all sources (openalex, oapen, cspc).
  --course="web system"          Limit to one course (matches title or code, case-insensitive).
  --queries="q1,q2"               Override the search keywords (otherwise derived from courses).
  --no-enrich                     Only sync books; skip description/search/rechunk/embedding/content steps.
  --embeddings                    Only backfill embeddings for books missing them.
  --help, -h                      Show this help.
`);
}

(async () => {
  const args = parseArgs(process.argv);
  if (args.help) {
    printHelp();
    process.exit(0);
  }

  if (args.embeddings) {
    console.log("[run-book-sync] running embedding backfill only");
    const result = await bookSync.backfillEmbeddings({ batchSize: 50 });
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

  // Resolve which course(s) and keywords drive this run (and log them).
  const courses = await getCourses(args.course);
  console.log(`[run-book-sync] using ${courses.length} course(s):`);
  for (const c of courses) console.log(`   - ${c.courseCode ?? "?"}  ${c.title}`);

  const queries = args.queries ?? (await buildQueries(courses));
  console.log(`[run-book-sync] ${queries.length} keyword(s) that will be used to query books:`);
  for (const q of queries) console.log(`   > ${q}`);

  console.log(`[run-book-sync] starting sync for sources: ${sourceTypes.join(", ")}`);
  if (args.noEnrich) console.log("[run-book-sync] enrichment steps will be SKIPPED (--no-enrich)");

  const result = await bookSync.runBookSync({
    sourceTypes,
    queries,
    skipEnrichment: args.noEnrich,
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
        const authors = Array.isArray(b.authors) ? b.authors.slice(0, 2).join(", ") : "";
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
