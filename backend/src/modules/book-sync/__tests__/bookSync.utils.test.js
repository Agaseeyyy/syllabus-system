"use strict";

/**
 * Unit tests for bookSync.utils.js
 *
 * Run: node backend/src/modules/book-sync/__tests__/bookSync.utils.test.js
 */

const assert = require("node:assert");
const {
  deduplicateBooks,
  buildSearchQueriesFromCourses,
  mergeSourceTags,
  normalizeAuthorName,
} = require("../utils/bookSync.utils");

let failures = 0;

function test(name, fn) {
  try {
    fn();
    process.stdout.write(`  \u2713 ${name}\n`);
  } catch (err) {
    process.stdout.write(`  \u2717 ${name}: ${err.message}\n`);
    failures++;
  }
}

// ---------------------------------------------------------------------------
// deduplicateBooks
// ---------------------------------------------------------------------------

test("deduplicateBooks — keeps first book by isbn13", () => {
  const books = [
    { isbn13: "9781111111111", title: "First", sourceTags: ["OPEN_LIBRARY"] },
    { isbn13: "9781111111111", title: "Second", sourceTags: ["CSPC_LIBRARY"] },
    { isbn13: "9782222222222", title: "Third", sourceTags: ["OPEN_LIBRARY"] },
  ];
  const result = deduplicateBooks(books);
  assert.strictEqual(result.length, 2);
  assert.strictEqual(result[0].title, "First");
  assert.deepStrictEqual(result[0].sourceTags, ["OPEN_LIBRARY", "CSPC_LIBRARY"]);
});

test("deduplicateBooks — falls back to openLibraryKey", () => {
  const books = [
    { openLibraryKey: "OL123M", title: "First" },
    { openLibraryKey: "OL123M", title: "Second" },
  ];
  const result = deduplicateBooks(books);
  assert.strictEqual(result.length, 1);
});

test("deduplicateBooks — skips books without key", () => {
  const books = [{ title: "No key" }, { isbn13: "9783333333333", title: "Has key" }];
  const result = deduplicateBooks(books);
  assert.strictEqual(result.length, 1);
});

// ---------------------------------------------------------------------------
// mergeSourceTags
// ---------------------------------------------------------------------------

test("mergeSourceTags — unions unique tags", () => {
  const result = mergeSourceTags(["A", "B"], ["B", "C"]);
  assert.deepStrictEqual(result, ["A", "B", "C"]);
});

test("mergeSourceTags — ignores falsy values", () => {
  const result = mergeSourceTags(["A"], ["", null, "B"]);
  assert.deepStrictEqual(result, ["A", "B"]);
});

// ---------------------------------------------------------------------------
// normalizeAuthorName
// ---------------------------------------------------------------------------

test("normalizeAuthorName — lowercase, trim, collapse whitespace", () => {
  assert.strictEqual(normalizeAuthorName("  John   Doe  "), "john doe");
});

test("normalizeAuthorName — handles non-string input", () => {
  assert.strictEqual(normalizeAuthorName(null), "");
  assert.strictEqual(normalizeAuthorName("123"), "123");
});

// ---------------------------------------------------------------------------
// buildSearchQueriesFromCourses
// ---------------------------------------------------------------------------

test("buildSearchQueriesFromCourses — generates title, code prefix, first word", () => {
  const courses = [
    { title: "Operating Systems", courseCode: "CS 201" },
    { title: "Database Management", courseCode: "IT 301" },
  ];
  const result = buildSearchQueriesFromCourses(courses);
  assert.ok(result.includes("Operating Systems"));
  assert.ok(result.includes("CS"));
  assert.ok(result.includes("Database Management"));
  assert.ok(result.includes("IT"));
});

test("buildSearchQueriesFromCourses — deduplicates", () => {
  const courses = [
    { title: "Algorithms", courseCode: "CS 101" },
    { title: "Algorithms", courseCode: "CS 101" },
  ];
  const result = buildSearchQueriesFromCourses(courses);
  const set = new Set(result);
  assert.strictEqual(result.length, set.size);
});

test("buildSearchQueriesFromCourses — caps at maxQueries", () => {
  const courses = Array.from({ length: 100 }, (_, i) => ({
    title: `Book ${i}`,
    courseCode: `CS ${i}`,
  }));
  const result = buildSearchQueriesFromCourses(courses, 5);
  assert.strictEqual(result.length, 5);
});

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

process.exit(failures > 0 ? 1 : 0);
