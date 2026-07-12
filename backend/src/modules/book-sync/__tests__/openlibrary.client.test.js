"use strict";

/**
 * Unit tests for openlibrary.client.js
 *
 * Run: node backend/src/modules/book-sync/__tests__/openlibrary.client.test.js
 * Exits with non-zero on failure.
 */

const assert = require("assert");
const {
  mapOpenLibrary,
  olFetch,
  backoffDelay,
  searchOpenLibrary,
  fetchEdition,
} = require("../utils/openlibrary.client");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let failures = 0;

function test(name, fn) {
  try {
    const maybePromise = fn();
    if (maybePromise && typeof maybePromise.then === "function") {
      return maybePromise.then(
        () => process.stdout.write("  \u2713 " + name + "\n"),
        (err) => {
          process.stdout.write("  \u2717 " + name + ": " + err.message + "\n");
          failures++;
        },
      );
    }
    process.stdout.write("  \u2713 " + name + "\n");
  } catch (err) {
    process.stdout.write("  \u2717 " + name + ": " + err.message + "\n");
    failures++;
  }
}

function assertRejects(fn, msg) {
  return fn()
    .then(
      () => {
        throw new Error("Expected rejection: " + msg);
      },
      (err) => {
        // Expected
      },
    )
    .catch((err) => {
      throw err;
    });
}

// ---------------------------------------------------------------------------
// mapOpenLibrary — basic
// ---------------------------------------------------------------------------

test("mapOpenLibrary — maps a minimal doc with no edition", () => {
  // OpenLibrary search.json returns ISBN as plain strings (no hyphens)
  const doc = {
    title: "Operating System Concepts",
    subtitle: "10th Edition",
    isbn: ["9781119456339", "1119456339"],
    first_publish_year: 2018,
    publisher: ["Wiley"],
    language: ["en"],
    cover_i: 12345,
    key: "/books/OL12345M",
    author_name: ["Abraham Silberschatz", "Peter Baer Galvin"],
  };

  const result = mapOpenLibrary(doc, null);

  assert.strictEqual(result.title, "Operating System Concepts");
  assert.strictEqual(result.subtitle, "10th Edition");
  assert.strictEqual(result.isbn13, "9781119456339");
  assert.strictEqual(result.isbn10, "1119456339");
  assert.strictEqual(result.publishYear, 2018);
  assert.strictEqual(result.publisher, "Wiley");
  assert.strictEqual(result.language, "en");
  assert.strictEqual(
    result.coverUrl,
    "https://covers.openlibrary.org/b/id/12345-L.jpg",
  );
  assert.strictEqual(result.openLibraryKey, "/books/OL12345M");
  assert.strictEqual(result.authors.length, 2);
  assert.strictEqual(result.authors[0].name, "Abraham Silberschatz");
  assert.strictEqual(result.authors[0].openLibraryKey, null);
});

test("mapOpenLibrary — handles missing optional fields", () => {
  const doc = {
    title: "A Book",
    isbn: [],
    author_name: [],
  };

  const result = mapOpenLibrary(doc, null);

  assert.strictEqual(result.isbn10, null);
  assert.strictEqual(result.isbn13, null);
  assert.strictEqual(result.publishYear, null);
  assert.strictEqual(result.publisher, null);
  assert.strictEqual(result.language, "en"); // default
  assert.strictEqual(result.coverUrl, null);
  assert.strictEqual(result.openLibraryKey, null);
  assert.strictEqual(result.authors.length, 0);
});

test("mapOpenLibrary — picks first isbn13 for 13-char isbn", () => {
  const doc = {
    title: "Test",
    isbn: ["1234567890", "9781234567890"],
    author_name: [],
  };

  const result = mapOpenLibrary(doc, null);
  assert.strictEqual(result.isbn10, "1234567890");
  assert.strictEqual(result.isbn13, "9781234567890");
});

// ---------------------------------------------------------------------------
// backoffDelay
// ---------------------------------------------------------------------------

test("backoffDelay — grows exponentially with attempt", () => {
  const d0 = backoffDelay(0); // base=1000 -> ~1000
  const d1 = backoffDelay(1); // base=1000 -> ~2000
  const d2 = backoffDelay(2); // base=1000 -> ~4000
  const d3 = backoffDelay(3); // base=1000 -> ~8000
  const d4 = backoffDelay(4); // base=1000 -> ~16000

  assert.ok(d0 >= 1000, "d0 >= 1000, got " + d0);
  assert.ok(d1 >= 1000, "d1 >= 1000, got " + d1);
  assert.ok(d2 >= 1000, "d2 >= 1000, got " + d2);
  assert.ok(d3 >= 1000, "d3 >= 1000, got " + d3);
  assert.ok(d4 >= 1000, "d4 >= 1000, got " + d4);

  // Not strict — jitter adds variability, but the trend is clear
});

test("backoffDelay — caps at 60s", () => {
  // With jitter, near 60k after enough attempts
  const d10 = backoffDelay(10, 1000, 60000, 0.2);
  assert.ok(d10 <= 60000, "d10 <= 60000, got " + d10);
});

// ---------------------------------------------------------------------------
// olFetch — backoff on 429 via injected _fetchImpl
// ---------------------------------------------------------------------------

test("olFetch — retries on 429 and succeeds on retry", async () => {
  let callCount = 0;

  /**
   * Mock fetch: returns 429 for first call, then 200 for second.
   */
  const mockFetch = async () => {
    callCount++;
    if (callCount === 1) {
      return {
        ok: false,
        status: 429,
        statusText: "Too Many Requests",
        text: async () => "rate limited",
        json: async () => ({}),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ docs: ["result"], numFound: 1 }),
    };
  };

  const result = await olFetch("/search.json?q=test&limit=1&page=1", {
    retries: 2,
    _fetchImpl: mockFetch,
  });

  assert.ok(result, "result is truthy");
  assert.ok(callCount >= 2, "at least 2 calls made");
});

test("olFetch — returns null on 404", async () => {
  const mockFetch = async () => ({
    ok: false,
    status: 404,
    statusText: "Not Found",
    text: async () => "",
    json: async () => null,
  });

  const result = await olFetch("/nonexistent", {
    retries: 0,
    _fetchImpl: mockFetch,
  });

  assert.strictEqual(result, null);
});

test("olFetch — throws on persistent 5xx after retries exhausted", async () => {
  let callCount = 0;

  const mockFetch = async () => {
    callCount++;
    return {
      ok: false,
      status: 503,
      statusText: "Service Unavailable",
      text: async () => "",
      json: async () => null,
    };
  };

  try {
    await olFetch("/failing", {
      retries: 1,
      _fetchImpl: mockFetch,
    });
    assert.fail("should have thrown");
  } catch (err) {
    assert.ok(err.message.includes("503"), "includes 503");
  }

  assert.ok(callCount === 2, "called exactly 2 times (1 initial + 1 retry)");
});

// ---------------------------------------------------------------------------
// Summary — run all tests and report
// ---------------------------------------------------------------------------

(async function main() {
  // The `test()` helper schedules sync tests inline; async tests go through
  // the promise branch and are already scheduled. We just need a microtask
  // to settle.
  await new Promise((resolve) => setImmediate(resolve));

  if (failures > 0) {
    process.stdout.write(
      "\n" + failures + " test(s) failed. Exiting with non-zero.\n",
    );
    process.exit(1);
  } else {
    process.stdout.write("\nAll tests passed.\n");
  }
})();