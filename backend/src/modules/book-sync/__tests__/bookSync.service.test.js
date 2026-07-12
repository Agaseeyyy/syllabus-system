"use strict";

/**
 * Unit tests for bookSync.service.js
 *
 * Run: node backend/src/modules/book-sync/__tests__/bookSync.service.test.js
 * Exits with non-zero on failure.
 *
 * Mocks prisma and dependent services via module cache injection.
 */

const assert = require("node:assert");
const path = require("path");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let failures = 0;

function test(name, fn) {
  const result = fn();
  if (result && typeof result.then === "function") {
    return result.then(
      () => process.stdout.write(`  \u2713 ${name}\n`),
      (err) => {
        process.stdout.write(`  \u2717 ${name}: ${err.message}\n`);
        failures++;
      },
    );
  }
  process.stdout.write(`  \u2713 ${name}\n`);
}

// ---------------------------------------------------------------------------
// Mock factory
// ---------------------------------------------------------------------------

function createMockPrisma() {
  const store = {
    books: new Map(),
    authors: new Map(),
    jobs: [],
    jobIdCounter: 1,
  };

  return {
    book: {
      findFirst: async ({ where }) => {
        for (const book of store.books.values()) {
          if (where.OR) {
            for (const cond of where.OR) {
              if (cond.isbn13 && book.isbn13 === cond.isbn13) return book;
              if (cond.isbn10 && book.isbn10 === cond.isbn10) return book;
              if (cond.openLibraryKey && book.openLibraryKey === cond.openLibraryKey)
                return book;
            }
          }
        }
        return null;
      },
      create: async ({ data }) => {
        const id = "book-" + store.books.size;
        const book = { id, authors: [], ...data };
        store.books.set(id, book);
        return book;
      },
      update: async ({ where, data }) => {
        const book = store.books.get(where.id);
        if (!book) throw new Error("Book not found: " + where.id);
        Object.assign(book, data);
        return book;
      },
      findMany: async () => [],
    },
    author: {
      upsert: async ({ where, create }) => {
        for (const author of store.authors.values()) {
          if (author.normalizedName === where.normalizedName) return author;
        }
        const id = "author-" + store.authors.size;
        const author = { id, ...create };
        store.authors.set(id, author);
        return author;
      },
    },
    bookSyncJob: {
      create: async ({ data }) => {
        const id = "job-" + store.jobIdCounter++;
        const job = { id, startedAt: new Date(), ...data };
        store.jobs.push(job);
        return job;
      },
      update: async ({ where, data }) => {
        const job = store.jobs.find((j) => j.id === where.id);
        if (job) Object.assign(job, data);
        return job;
      },
    },
    courses: {
      findMany: async () => [],
    },
    _store: store,
  };
}

function mockModule(filePath, exports) {
  require.cache[require.resolve(filePath)] = {
    id: require.resolve(filePath),
    filename: require.resolve(filePath),
    loaded: true,
    exports,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

async function runTests() {
  test("deduplicateBooks — merges sourceTags across duplicates", () => {
    const { deduplicateBooks } = require("../utils/bookSync.utils");
    const books = [
      { isbn13: "978111", title: "First", sourceTags: ["OPEN_LIBRARY"] },
      { isbn13: "978111", title: "First", sourceTags: ["CSPC_LIBRARY"] },
    ];
    const result = deduplicateBooks(books);
    assert.strictEqual(result.length, 1);
    assert.deepStrictEqual(result[0].sourceTags, ["OPEN_LIBRARY", "CSPC_LIBRARY"]);
  });

  test("buildSearchQueriesFromCourses — generates queries from courses", () => {
    const { buildSearchQueriesFromCourses } = require("../utils/bookSync.utils");
    const courses = [
      { title: "Data Structures", courseCode: "CS 201" },
      { title: "Algorithms", courseCode: "CS 202" },
    ];
    const queries = buildSearchQueriesFromCourses(courses);
    assert.ok(queries.includes("Data Structures"));
    assert.ok(queries.includes("Algorithms"));
    assert.ok(queries.includes("CS"));
  });

  test("mapOpenLibrary — maps doc to internal shape", () => {
    const { mapOpenLibrary } = require("../utils/openlibrary.client");
    const doc = {
      title: "Test Book",
      subtitle: "Sub",
      isbn: ["9781234567890"],
      first_publish_year: 2020,
      publisher: ["Publisher"],
      language: ["en"],
      cover_i: 42,
      key: "/books/OL1M",
      author_name: ["Author One"],
    };
    const result = mapOpenLibrary(doc);
    assert.strictEqual(result.title, "Test Book");
    assert.strictEqual(result.isbn13, "9781234567890");
    assert.strictEqual(result.coverUrl, "https://covers.openlibrary.org/b/id/42-L.jpg");
    assert.strictEqual(result.authors.length, 1);
  });

  test("backoffDelay — exponential growth", () => {
    const { backoffDelay } = require("../utils/openlibrary.client");
    const d0 = backoffDelay(0, 100, 10000, 0);
    const d1 = backoffDelay(1, 100, 10000, 0);
    const d2 = backoffDelay(2, 100, 10000, 0);
    assert.strictEqual(d0, 100);
    assert.strictEqual(d1, 200);
    assert.strictEqual(d2, 400);
  });

  test("resolveOfficialLibrarySource — returns null when OFFICIAL_LIBRARY_URL is unset", () => {
    const orig = process.env.OFFICIAL_LIBRARY_URL;
    delete process.env.OFFICIAL_LIBRARY_URL;
    delete require.cache[require.resolve("../utils/officialLibrary.adapter")];
    const { resolveOfficialLibrarySource } = require("../utils/officialLibrary.adapter");
    const result = resolveOfficialLibrarySource();
    assert.strictEqual(result, null);
    if (orig) process.env.OFFICIAL_LIBRARY_URL = orig;
  });

  test("SOURCE_TYPES has expected values", () => {
    const { SOURCE_TYPES } = require("../utils/constants");
    assert.strictEqual(SOURCE_TYPES.OPEN_LIBRARY, "OPEN_LIBRARY");
    assert.strictEqual(SOURCE_TYPES.CSPC_LIBRARY, "CSPC_LIBRARY");
  });

  // --- Integration-style test with mocked deps ---
  test("runBookSync — creates sync jobs and upserts books via OpenLibrary", async () => {
    const mockPrisma = createMockPrisma();

    const mockFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        docs: [
          {
            title: "Operating Systems",
            isbn: ["9781119456339"],
            first_publish_year: 2018,
            publisher: ["Wiley"],
            language: ["en"],
            key: "/books/OL1M",
            author_name: ["Silberschatz"],
          },
        ],
        numFound: 1,
      }),
    });

    const origFetch = globalThis.fetch;
    globalThis.fetch = mockFetch;

    // Resolve paths from the test file's perspective
    const dbPath = path.resolve(__dirname, "../../../config/db");
    const origDbExports = require(dbPath);
    const embedServicePath = path.resolve(__dirname, "../../book-lookup/services/embedding.service");
    const embedRepoPath = path.resolve(__dirname, "../../book-lookup/repositories/embedding.repository");

    mockModule(dbPath, { prisma: mockPrisma });
    mockModule(embedServicePath, {
      embedTexts: async () => [],
      embedOne: async () => [],
      buildInputText: () => "",
    });
    mockModule(embedRepoPath, {
      findBooksMissingEmbeddings: async () => [],
      updateBookEmbedding: async () => {},
    });

    // Force re-require of the service
    const servicePath = require.resolve("../services/bookSync.service");
    delete require.cache[servicePath];
    const { runBookSync } = require("../services/bookSync.service");

    const results = await runBookSync({
      sourceTypes: ["OPEN_LIBRARY"],
      queries: ["operating systems"],
    });

    assert.ok(Array.isArray(results), "results should be an array");
    assert.strictEqual(results.length, 1, "should have one result");
    assert.strictEqual(results[0].fetched, 1, "should fetch 1 book");
    assert.ok(results[0].created >= 1 || results[0].updated >= 1, "should create or update a book");
    assert.ok(mockPrisma._store.jobs.length >= 1, "should have created at least 1 sync job");

    // Verify the book was stored
    const books = Array.from(mockPrisma._store.books.values());
    assert.strictEqual(books.length, 1);
    assert.strictEqual(books[0].title, "Operating Systems");

    globalThis.fetch = origFetch;
    mockModule(dbPath, origDbExports);
    delete require.cache[servicePath];
  });

  test("backfillEmbeddings — returns empty when no books need embedding", async () => {
    const servicePath = require.resolve("../services/bookSync.service");
    delete require.cache[servicePath];
    const { backfillEmbeddings } = require("../services/bookSync.service");

    const result = await backfillEmbeddings();
    assert.strictEqual(result.booksEmbedded, 0);

    delete require.cache[servicePath];
  });

  test("syncBooksFromOfficialLibrary — skips when source is null", async () => {
    const orig = process.env.OFFICIAL_LIBRARY_URL;
    delete process.env.OFFICIAL_LIBRARY_URL;

    const mockPrisma = createMockPrisma();
    const dbPath = path.resolve(__dirname, "../../../config/db");
    const origDbExports = require(dbPath);
    mockModule(dbPath, { prisma: mockPrisma });

    const servicePath = require.resolve("../services/bookSync.service");
    delete require.cache[servicePath];
    const { syncBooksFromOfficialLibrary } = require("../services/bookSync.service");

    const result = await syncBooksFromOfficialLibrary({ queries: ["test"] });
    assert.strictEqual(result.skipped, true);

    const jobs = mockPrisma._store.jobs;
    assert.ok(jobs.length >= 1);
    assert.strictEqual(jobs[jobs.length - 1].status, "SKIPPED");

    mockModule(dbPath, origDbExports);
    if (orig) process.env.OFFICIAL_LIBRARY_URL = orig;
    delete require.cache[servicePath];
  });
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

runTests()
  .then(() => {
    process.stdout.write("\n");
    if (failures > 0) {
      process.stdout.write(failures + " test(s) failed.\n");
      process.exit(1);
    } else {
      process.stdout.write("All bookSync.service tests passed.\n");
    }
  })
  .catch((err) => {
    console.error("Test runner error:", err);
    process.exit(1);
  });
