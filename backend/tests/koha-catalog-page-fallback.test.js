"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { createKohaSource } = require("../src/modules/book-sync/clients/koha.client");

// Build a fake Koha items API over N ranked items. Each item_id encodes its
// 1-based rank so tests can prove the fallback fetches the SAME rank window.
// `failAt100` = set of ranks whose page (at the matching perPage) returns 500:
// we model a "poison record" by 500-ing any window that CONTAINS a poison rank.
function fakeApi({ total = 400, poisonRanks = [] } = {}) {
  const calls = [];
  const items = Array.from({ length: total }, (_, i) => ({
    item_id: 100000 - i,
    biblio_id: 1000 + i,
    callnumber: null,
    biblio: { title: `Title ${i + 1}` },
  }));
  const originalFetch = global.fetch;

  global.fetch = async (url) => {
    const u = new URL(url);
    const page = Number(u.searchParams.get("_page") || 1);
    const perPage = Number(u.searchParams.get("_per_page") || 100);
    const firstRank = (page - 1) * perPage + 1;
    const slice = items.slice(firstRank - 1, firstRank - 1 + perPage);
    calls.push({ page, perPage, firstRank });
    const hasPoison = poisonRanks.some((r) => r >= firstRank && r < firstRank + perPage);
    if (hasPoison) {
      return new Response(JSON.stringify({ error: "poison" }), { status: 500 });
    }
    return new Response(JSON.stringify(slice), {
      status: 200,
      headers: { "X-Total-Count": String(total) },
    });
  };

  return {
    calls,
    restore: () => { global.fetch = originalFetch; },
  };
}

function source() {
  return createKohaSource({ baseUrl: "https://library.example.test", userAgent: "test-agent" });
}

test("healthy page is a single fetch with no fallback metadata", async () => {
  const api = fakeApi();
  try {
    const { totalCount, books, catalogPageFallback } = await source().fetchCatalogBatch({ page: 2, perPage: 100, retries: 1 });
    assert.equal(totalCount, 400);
    assert.equal(books.length, 100);
    assert.equal(books[0].rawData.itemId, 100000 - 100); // rank 101
    assert.equal(books.at(-1).rawData.itemId, 100000 - 199); // rank 200
    assert.equal(catalogPageFallback, undefined);
    assert.equal(api.calls.length, 1);
  } finally { api.restore(); }
});

test("a 500 page is recovered by aligned sub-pages of the SAME rank window", async () => {
  // Poison rank 263 belongs to page 3@100 (ranks 201..300) but is in the
  // aligned chunk 261..270 (page 27@10). Only that chunk descends to singles.
  const api = fakeApi({ total: 400, poisonRanks: [263] });
  try {
    const { books, catalogPageFallback, unreadableItems } = await source().fetchCatalogBatch({ page: 3, perPage: 100, retries: 1 });
    assert.equal(catalogPageFallback, true);
    // All 100 ranks of the window must be present except the poison one.
    assert.equal(books.length, 99);
    const ids = books.map((b) => b.rawData.itemId);
    assert.equal(ids[0], 100000 - 200); // rank 201
    assert.equal(ids.at(-1), 100000 - 299); // rank 300
    assert.ok(!ids.includes(100000 - 262)); // poison rank 263 absent
    assert.deepEqual(unreadableItems, [263]);
    // No naive "retry page 3 at 50": never fetched ranks 101..150.
    assert.ok(!api.calls.some((c) => c.perPage === 50 && c.firstRank === 101));
  } finally { api.restore(); }
});

test("the poison item is isolated, not its readable neighbours", async () => {
  const api = fakeApi({ total: 400, poisonRanks: [263] });
  try {
    const { books, unreadableItems } = await source().fetchCatalogBatch({ page: 3, perPage: 100, retries: 1 });
    const ids = books.map((b) => b.rawData.itemId);
    // The 9 neighbours in the poison chunk (ranks 261..270) all survive.
    for (const rank of [261, 262, 264, 265, 266, 267, 268, 269, 270]) {
      assert.ok(ids.includes(100000 - (rank - 1)), `rank ${rank} must survive`);
    }
    assert.deepEqual(unreadableItems, [263]);
  } finally { api.restore(); }
});

test("several poison items in one chunk are all reported", async () => {
  const api = fakeApi({ total: 400, poisonRanks: [263, 265, 267] });
  try {
    const { books, unreadableItems } = await source().fetchCatalogBatch({ page: 3, perPage: 100, retries: 1 });
    assert.equal(books.length, 97);
    assert.deepEqual(unreadableItems, [263, 265, 267]);
  } finally { api.restore(); }
});

test("a network outage rethrows without firing a sub-page storm", async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => { throw new Error("fetch failed"); };
  try {
    await assert.rejects(
      () => source().fetchCatalogBatch({ page: 3, perPage: 100, retries: 1 }),
      /fetch failed/,
    );
  } finally { global.fetch = originalFetch; }
});

test("a full 5xx outage rethrows the primary error instead of recording 100 bad ranks", async () => {
  const originalFetch = global.fetch;
  let calls = 0;
  global.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ error: "down" }), { status: 500 });
  };
  try {
    await assert.rejects(
      () => source().fetchCatalogBatch({ page: 3, perPage: 100, retries: 1 }),
      /Koha items API returned 500/,
    );
    // 1 primary + 10 aligned chunks = 11 calls. Crucially it rethrows when
    // every chunk fails, instead of firing 100 single-item fetches during an
    // outage. (retries:1 keeps this test fast; production uses 6.)
    assert.equal(calls, 11);
  } finally { global.fetch = originalFetch; }
});
