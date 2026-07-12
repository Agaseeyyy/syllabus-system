"use strict";

const assert = require("node:assert");
const path = require("path");

let failures = 0;
const pending = [];

function test(name, fn) {
  const run = () => {
    try {
      const maybePromise = fn();
      if (maybePromise && typeof maybePromise.then === "function") {
        return maybePromise.then(
          () => process.stdout.write(`  \u2713 ${name}\n`),
          (err) => {
            process.stdout.write(`  \u2717 ${name}: ${err.message}\n`);
            failures++;
          },
        );
      }
      process.stdout.write(`  \u2713 ${name}\n`);
    } catch (err) {
      process.stdout.write(`  \u2717 ${name}: ${err.message}\n`);
      failures++;
    }
  };
  pending.push(Promise.resolve(run()));
}

const dbPath = path.resolve(__dirname, "../../../config/db");
const embedServicePath = path.resolve(__dirname, "../services/embedding.service");
const embedRepoPath = path.resolve(__dirname, "../repositories/embedding.repository");

const _origModules = {};

function cacheMock(fullPath, exportsObj) {
  const resolved = require.resolve(fullPath);
  _origModules[resolved] = require.cache[resolved];
  require.cache[resolved] = {
    id: resolved,
    filename: resolved,
    loaded: true,
    exports: exportsObj,
  };
}

cacheMock(dbPath, { prisma: { book: { findMany: async () => [] } } });
cacheMock(embedServicePath, {
  embedTexts: async () => [],
  embedOne: async () => [],
  buildInputText: () => "",
});
cacheMock(embedRepoPath, {
  findBooksMissingEmbeddings: async () => [],
  findBooksByVectorSimilarity: async () => [],
  updateBookEmbedding: async () => {},
  updateAuthorEmbedding: async () => {},
  vectorToString: (v) => `[${v.join(",")}]`,
});

const {
  normalizeQuery,
  formatBookForTool,
  LruCache,
} = require("../services/bookLookup.service");

test("normalizeQuery — lowercase, trim, collapse whitespace", () => {
  assert.strictEqual(normalizeQuery("  Hello   World  "), "hello world");
  assert.strictEqual(normalizeQuery("Operating Systems"), "operating systems");
  assert.strictEqual(normalizeQuery(""), "");
  assert.strictEqual(normalizeQuery("   "), "");
});

test("normalizeQuery — remove leading English articles", () => {
  assert.strictEqual(normalizeQuery("The Art of Programming"), "art of programming");
  assert.strictEqual(normalizeQuery("A Brief History"), "brief history");
  assert.strictEqual(normalizeQuery("An Introduction"), "introduction");
});

test("formatBookForTool — returns compact object", () => {
  const book = {
    id: "internal-123",
    title: "Operating System Concepts",
    authors: [{ name: "Abraham Silberschatz" }],
    publishYear: 2018,
    publisher: "Wiley",
    isbn13: "978-1119456339",
    rawData: { some: "sensitive" },
    sourceTags: ["OPEN_LIBRARY"],
  };
  const result = formatBookForTool(book);
  assert.deepStrictEqual(result, {
    title: "Operating System Concepts",
    authors: ["Abraham Silberschatz"],
    year: 2018,
    publisher: "Wiley",
    isbn13: "978-1119456339",
  });
  assert.strictEqual(result.id, undefined);
  assert.strictEqual(result.rawData, undefined);
});

test("formatBookForTool — handles missing authors", () => {
  const book = { title: "No Authors", authors: [], publishYear: null, publisher: null, isbn13: null };
  const result = formatBookForTool(book);
  assert.deepStrictEqual(result.authors, []);
});

test("LruCache — basic set/get", () => {
  const cache = new LruCache(5, 1_000_000);
  cache.set("key1", { data: "value1" });
  assert.deepStrictEqual(cache.get("key1"), { data: "value1" });
});

test("LruCache — expired entry returns undefined", () => {
  const cache = new LruCache(5, -1);
  cache.set("key1", "val1");
  assert.strictEqual(cache.get("key1"), undefined);
});

test("LruCache — respects max entries", () => {
  const cache = new LruCache(3, 1_000_000);
  cache.set("a", 1); cache.set("b", 2); cache.set("c", 3); cache.set("d", 4);
  assert.strictEqual(cache.get("a"), undefined);
  assert.strictEqual(cache.get("d"), 4);
});

test("searchBooks — Zod rejects invalid limit", async () => {
  const { searchBooks } = require("../services/bookLookup.service");
  try {
    await searchBooks({ query: "test", limit: 999 });
    assert.fail("should have thrown");
  } catch (err) {
    assert.ok(err instanceof require("zod").ZodError);
  }
});

test("searchBooks — Zod rejects empty query", async () => {
  const { searchBooks } = require("../services/bookLookup.service");
  try {
    await searchBooks({ query: "" });
    assert.fail("should have thrown");
  } catch (err) {
    assert.ok(err instanceof require("zod").ZodError);
  }
});

test("searchBooks — useVector=false uses keyword-only", async () => {
  const mockPrisma = {
    book: {
      findMany: async () => [{
        id: "b1", title: "Database Systems",
        authors: [{ name: "Elmasri" }], publishYear: 2015,
        publisher: "Pearson", isbn13: "9780133970777",
      }],
    },
  };
  cacheMock(dbPath, { prisma: mockPrisma });
  const servicePath = require.resolve("../services/bookLookup.service");
  delete require.cache[servicePath];
  const { searchBooks } = require("../services/bookLookup.service");
  const results = await searchBooks({ query: "database", useVector: false });
  assert.strictEqual(results.length, 1);
  assert.strictEqual(results[0].title, "Database Systems");
  delete require.cache[servicePath];
});

test("RRF_K constant is 60", () => {
  const { RRF_K } = require("../utils/constants");
  assert.strictEqual(RRF_K, 60);
});

test("EMBEDDING_DIMENSIONS is 384", () => {
  const { EMBEDDING_DIMENSIONS } = require("../utils/constants");
  assert.strictEqual(EMBEDDING_DIMENSIONS, 384);
});

Promise.all(pending)
  .then(() => {
    process.stdout.write("\n");
    if (failures > 0) {
      process.stdout.write(failures + " test(s) failed.\n");
      process.exit(1);
    } else {
      process.stdout.write("All bookLookup.service tests passed.\n");
      process.exit(0);
    }
  })
  .catch((err) => {
    console.error("Test runner error:", err);
    process.exit(1);
  });
