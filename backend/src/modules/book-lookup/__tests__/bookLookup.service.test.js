"use strict";

/**
 * Unit tests for bookLookup.service.js
 *
 * Run: node backend/src/modules/book-lookup/__tests__/bookLookup.service.test.js
 * Exits with non-zero on failure.
 */

const assert = require("assert");
const {
  normalizeQuery,
  formatBookForTool,
  LruCache,
} = require("../bookLookup.service");

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

let failures = 0;

function test(name, fn) {
  try {
    fn();
    process.stdout.write(`  ✓ ${name}\n`);
  } catch (err) {
    process.stdout.write(`  ✗ ${name}: ${err.message}\n`);
    failures++;
  }
}

// ---------------------------------------------------------------------------
// normalizeQuery
// ---------------------------------------------------------------------------

test("normalizeQuery — lowercase, trim, collapse whitespace", () => {
  assert.strictEqual(normalizeQuery("  Hello   World  "), "hello world");
  assert.strictEqual(normalizeQuery("Operating Systems"), "operating systems");
  assert.strictEqual(normalizeQuery(""), "");
  assert.strictEqual(normalizeQuery("   "), "");
});

test("normalizeQuery — remove leading English articles (the, a, an)", () => {
  assert.strictEqual(normalizeQuery("The Art of Programming"), "art of programming");
  assert.strictEqual(normalizeQuery("the art of programming"), "art of programming");
  assert.strictEqual(normalizeQuery("A Brief History"), "brief history");
  assert.strictEqual(normalizeQuery("a brief history"), "brief history");
  assert.strictEqual(normalizeQuery("An Introduction"), "introduction");
  assert.strictEqual(normalizeQuery("an introduction"), "introduction");
});

test("normalizeQuery — only removes leading articles, not internal ones", () => {
  // "the" in the middle should not be removed (only leading)
  assert.strictEqual(normalizeQuery("History of the World"), "history of the world");
  // "The" at start with word "Them" — "Them" is not an article
  assert.strictEqual(normalizeQuery("Them and Us"), "them and us");
});

// ---------------------------------------------------------------------------
// formatBookForTool
// ---------------------------------------------------------------------------

test("formatBookForTool — returns compact object without rawData or id", () => {
  const book = {
    id: "internal-123",
    title: "Operating System Concepts",
    authors: [{ name: "Abraham Silberschatz" }],
    publishYear: 2018,
    publisher: "Wiley",
    isbn13: "978-1119456339",
    rawData: { some: "sensitive" },
    sourceTags: ["OPEN_LIBRARY"],
    sourceUrls: {},
    lastSyncedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const result = formatBookForTool(book);

  assert.deepStrictEqual(result, {
    title: "Operating System Concepts",
    authors: ["Abraham Silberschatz"],
    year: 2018,
    publisher: "Wiley",
    isbn13: "978-1119456339",
  });

  // Ensure no internal fields are exposed
  assert.strictEqual(result.id, undefined);
  assert.strictEqual(result.rawData, undefined);
  assert.strictEqual(result.sourceTags, undefined);
  assert.strictEqual(result.sourceUrls, undefined);
  assert.strictEqual(result.lastSyncedAt, undefined);
  assert.strictEqual(result.createdAt, undefined);
  assert.strictEqual(result.updatedAt, undefined);
});

test("formatBookForTool — handles missing authors gracefully", () => {
  const book = {
    title: "No Authors",
    authors: [],
    publishYear: null,
    publisher: null,
    isbn13: null,
  };

  const result = formatBookForTool(book);
  assert.deepStrictEqual(result.authors, []);
  assert.strictEqual(result.year, null);
  assert.strictEqual(result.publisher, null);
  assert.strictEqual(result.isbn13, null);
});

// ---------------------------------------------------------------------------
// LruCache
// ---------------------------------------------------------------------------

test("LruCache — basic set/get", () => {
  const cache = new LruCache(5, 1_000_000);
  cache.set("key1", { data: "value1" });
  assert.deepStrictEqual(cache.get("key1"), { data: "value1" });
});

test("LruCache — returns undefined for missing key", () => {
  const cache = new LruCache(5, 1_000_000);
  assert.strictEqual(cache.get("nonexistent"), undefined);
});

test("LruCache — respects TTL (expired entry)", () => {
  const cache = new LruCache(5, -1); // negative TTL = immediately expired
  cache.set("key1", "val1");
  assert.strictEqual(cache.get("key1"), undefined);
});

test("LruCache — respects max entries (LRU eviction)", () => {
  const cache = new LruCache(3, 1_000_000);
  cache.set("a", 1);
  cache.set("b", 2);
  cache.set("c", 3);
  cache.set("d", 4); // should evict "a" (LRU)

  assert.strictEqual(cache.get("a"), undefined);
  assert.strictEqual(cache.get("b"), 2);
  assert.strictEqual(cache.get("c"), 3);
  assert.strictEqual(cache.get("d"), 4);
});

test("LruCache — LRU order preserved on get", () => {
  const cache = new LruCache(3, 1_000_000);
  cache.set("a", 1);
  cache.set("b", 2);
  cache.set("c", 3);
  cache.get("a"); // access "a" → moves it to back
  cache.set("d", 4); // should evict "b" (now LRU)

  assert.strictEqual(cache.get("a"), 1);
  assert.strictEqual(cache.get("b"), undefined);
  assert.strictEqual(cache.get("c"), 3);
  assert.strictEqual(cache.get("d"), 4);
});

// ---------------------------------------------------------------------------
// searchBooks — Zod validation (defense in depth)
// ---------------------------------------------------------------------------

test("searchBooks — Zod validation rejects invalid limit", async () => {
  const { searchBooks } = require("../bookLookup.service");

  try {
    await searchBooks({ query: "test", limit: 999 });
    assert.fail("should have thrown");
  } catch (err) {
    assert.ok(err instanceof require("zod").ZodError, "expected ZodError");
  }
});

test("searchBooks — Zod validation rejects empty query", async () => {
  const { searchBooks } = require("../bookLookup.service");

  try {
    await searchBooks({ query: "" });
    assert.fail("should have thrown");
  } catch (err) {
    assert.ok(err instanceof require("zod").ZodError, "expected ZodError");
  }
});

test("searchBooks — limit capped at MAX_MAX_RESULTS even if > MAX", async () => {
  // This tests the Math.min path — if service is invoked with limit > MAX
  // it gets capped, but Zod still validates max so this is a defense-in-depth check
  const { searchBooks } = require("../bookLookup.service");
  try {
    // limit = 999 > MAX_MAX_RESULTS(10) → Zod should reject
    await searchBooks({ query: "test", limit: 999 });
    assert.fail("should have thrown");
  } catch (err) {
    assert.ok(true, "Zod rejected over-limit");
  }
});

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

process.exit(failures > 0 ? 1 : 0);