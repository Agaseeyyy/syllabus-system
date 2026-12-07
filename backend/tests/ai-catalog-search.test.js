"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const lookup = require("../src/modules/book-lookup");
const db = require("../src/shared/lib/db");
const { formatCatalogBooks } = require("../src/modules/ai/references/catalog-format");
const { parseCatalogEntries } = require("../src/modules/ai/references/citation-matching");
const { resolveRefIdSelection, limitCatalogCitations } = require("../src/modules/ai/references/reference-repair");
const { KOHA_MIN_CITES } = require("../src/modules/ai/references/constants");

let createLookupBookTool;
let booksRepository;
test.beforeEach(context => {
  context.mock.method(lookup, "embedOne", async () => [1, 0]);
  context.mock.method(lookup, "discoverCandidates", async (_query, options) => {
    const statuses = {};
    const rows = [];
    for (const sourceTag of options.sourceTags) {
      try { rows.push(...await lookup.findBooksByVectorSimilarity([1, 0], { sourceTag, limit: options.limitPerPool, requireChunks: false })); statuses[sourceTag] = "completed"; }
      catch { statuses[sourceTag] = "unavailable"; }
    }
    const full = await booksRepository.findMany({ where: { id: { in: [...new Set(rows.map(row => row.id))] } } });
    return { candidates: full.filter(book => rows.some(row => row.id === book.id)), status: statuses, chunksByBookId: new Map() };
  });
  booksRepository = { findMany: async () => [] };
  const savedPrisma = db.prisma;
  db.prisma = { book: booksRepository };
  context.after(() => { db.prisma = savedPrisma; });
  const modulePath = require.resolve("../src/modules/ai/references/catalog-search-tool");
  const savedModule = require.cache[modulePath];
  delete require.cache[modulePath];
  context.after(() => { if (savedModule) require.cache[modulePath] = savedModule; else delete require.cache[modulePath]; });
  // Bind after each test installs its repository mocks below.
  createLookupBookTool = (options) => require(modulePath).createLookupBookTool({ count: 0 }, null, options);
});

test("ten Koha results do not crowd supplementary sources out of the tool", async context => {
  const books = [
    ...Array.from({ length: 10 }, (_, index) => ({ id: `campus-${index}`, title: `Computing textbook ${index}`, sourceTags: ["CSPC_LIBRARY"] })),
    { id: "openalex", title: "Computer architecture essentials", sourceTags: ["OPEN_ALEX"] },
    { id: "oapen", title: "Foundations of computing systems", sourceTags: ["OAPEN"] },
  ];
  const calls = [];
  context.mock.method(lookup, "findBooksByVectorSimilarity", async (_vector, options) => {
    calls.push(options);
    return books.filter(book => book.sourceTags.includes(options.sourceTag)).map(book => ({ id: book.id, similarity: .7 }));
  });
  context.mock.method(booksRepository, "findMany", async () => books);
  const output = await createLookupBookTool().execute({ query: "computing" });
  const entries = parseCatalogEntries([output]);
  assert.equal(entries.length, 12);
  assert.deepEqual(calls.map(call => call.sourceTag), ["CSPC_LIBRARY", "OPEN_ALEX", "OAPEN"]);
  assert.ok(calls.every(call => !call.requireChunks && call.limit === 10));
  assert.ok(entries.some(entry => entry.sourceTags.includes("OPEN_ALEX")));
  assert.ok(entries.some(entry => entry.sourceTags.includes("OAPEN")));
});

test("explicit sources constrain repository searches and never fall back to Koha", async context => {
  const calls = [];
  context.mock.method(lookup, "findBooksByVectorSimilarity", async (_vector, options) => { calls.push(options); return []; });
  const output = await createLookupBookTool().execute({ query: "computing", sourceTags: ["OAPEN", "OAPEN"] });
  assert.deepEqual(calls.map(call => call.sourceTag), ["OAPEN"]);
  assert.match(output, /OAPEN: 0 matching records/);
  assert.match(output, /do not substitute/i);
  assert.equal(parseCatalogEntries([output]).length, 0);
});

test("source failures remain distinguishable from empty matching results", async context => {
  context.mock.method(lookup, "findBooksByVectorSimilarity", async (_vector, { sourceTag }) => {
    if (sourceTag === "OPEN_ALEX") throw Error("lookup unavailable");
    return [];
  });
  const output = await createLookupBookTool().execute({ query: "computing" });
  assert.match(output, /search paths unavailable/);
  assert.match(output, /OAPEN: 0 matching records/);
});

test("lookup retains discovery candidates, chunks and status before formatting or course selection", async context => {
  const { createCatalogEvidenceStore } = require("../src/modules/ai/references/catalog-evidence-store");
  const store = createCatalogEvidenceStore();
  const book = { id: "unselected", title: "CPU", sourceTags: ["CSPC_LIBRARY"] };
  context.mock.method(lookup, "discoverCandidates", async () => ({ candidates: [book],
    chunksByBookId: new Map([[book.id, [{ id: "p1", bookId: book.id, content: "CPU architecture" }]]]),
    status: { title: "completed", chunks: "unavailable" } }));
  const output = await createLookupBookTool({ catalogEvidence: store }).execute({ query: "CPU", sourceTags: ["CSPC_LIBRARY"] });
  assert.match(output, /No candidates fit/);
  const retained = store.read({ sourceTags: ["CSPC_LIBRARY"] });
  assert.equal(retained.candidates[0].id, book.id, "unselected record still reaches component assessment");
  assert.equal(retained.chunksByBookId.get(book.id)[0].content, "CPU architecture");
  assert.ok(Object.values(retained.status).includes("unavailable"));
});

test("overlapping source records appear once and retain their strongest relevance", async context => {
  const book = { id: "shared", title: "Shared computing textbook", sourceTags: ["CSPC_LIBRARY", "OPEN_ALEX"] };
  context.mock.method(lookup, "findBooksByVectorSimilarity", async (_vector, { sourceTag }) => sourceTag === "OAPEN" ? [] : [{ id: book.id, similarity: sourceTag === "OPEN_ALEX" ? .8 : .6 }]);
  context.mock.method(booksRepository, "findMany", async ({ where }) => { assert.deepEqual(where.id.in, [book.id]); return [book]; });
  const output = await createLookupBookTool().execute({ query: "computing" });
  assert.equal(parseCatalogEntries([output]).length, 1);
});

test("supplementary RefIds survive reordered searches without collisions", () => {
  const books = [
    { id: "book-a", title: "Computer architecture essentials", authors: ["Author A"], sourceTags: ["OPEN_ALEX"] },
    { id: "book-b", title: "Foundations of computing systems", authors: ["Author B"], sourceTags: ["OAPEN"] },
  ];
  const first = parseCatalogEntries([formatCatalogBooks(books)]);
  const second = parseCatalogEntries([formatCatalogBooks([...books].reverse())]);
  assert.equal(first[0].refId, second[1].refId);
  assert.equal(first[1].refId, second[0].refId);
  assert.notEqual(first[0].refId, first[1].refId);
  assert.equal(resolveRefIdSelection(`[RefId:${first[0].refId}]`, [...first, ...second]), first[0].citation);
});

test("coverage backfill respects a selected 13-book list without losing the Koha minimum", () => {
  const books = [
    ...Array.from({ length: 10 }, (_, index) => ({ id: `campus-${index}`, title: `Computing textbook ${index}`, sourceTags: ["CSPC_LIBRARY"], sourceUrls: [`https://library.example/?biblionumber=${index}`] })),
    ...Array.from({ length: 4 }, (_, index) => ({ id: `supplement-${index}`, title: `Architecture supplement ${index}`, sourceTags: ["OPEN_ALEX"], rawData: { doi: `10.1234/book-${index}` } })),
  ];
  const entries = parseCatalogEntries([formatCatalogBooks(books)]);
  const citations = [...entries.slice(0, 9), ...entries.slice(10), entries[9]].map(entry => entry.citation);
  const limited = limitCatalogCitations(citations, entries, 13);
  assert.equal(limited.length, 13);
  assert.equal(limited.filter(line => line.includes("biblionumber=")).length, 9);
  assert.equal(limited.filter(line => line.includes("doi.org/")).length, 4,
    "the lower campus minimum frees one of the 13 slots for supplementary books");
});

test("search results report cumulative distinct coverage and reset with the chunk budget", async context => {
  const recentYear = new Date().getFullYear() - 1;
  const catalog = [
    { id: "k1", title: "Computing networks primer", sourceTags: ["CSPC_LIBRARY"], publishYear: recentYear, sourceUrls: ["https://library.example/?biblionumber=11"] },
    { id: "k2", title: "Operating systems essentials", sourceTags: ["CSPC_LIBRARY"], publishYear: recentYear - 20, sourceUrls: ["https://library.example/?biblionumber=12"] },
    { id: "k3", title: "Database design handbook", sourceTags: ["CSPC_LIBRARY"], publishYear: recentYear, sourceUrls: ["https://library.example/?biblionumber=13"] },
  ];
  let pool = catalog.slice(0, 2);
  context.mock.method(lookup, "findBooksByVectorSimilarity", async (_vector, options) =>
    pool.filter(book => book.sourceTags.includes(options.sourceTag)).map(book => ({ id: book.id, similarity: .7 })));
  context.mock.method(booksRepository, "findMany", async () => pool);
  // One tool instance over a shared budget: the caller reuses it across chunks
  // and resets only `count`, so coverage must accumulate and reset the same way.
  const budget = { count: 0 };
  const tool = require("../src/modules/ai/references/catalog-search-tool").createLookupBookTool(budget);

  const first = await tool.execute({ query: "networks" });
  assert.match(first, new RegExp(`2 distinct CSPC_LIBRARY, ${KOHA_MIN_CITES - 2} short of ${KOHA_MIN_CITES}`));
  assert.match(first, /1 published within 5 years, 4 short of 5/);

  // Overlapping titles must not be counted twice when a later query re-returns
  // them alongside one new book.
  pool = catalog;
  const second = await tool.execute({ query: "databases" });
  assert.match(second, new RegExp(`3 distinct CSPC_LIBRARY, ${KOHA_MIN_CITES - 3} short of ${KOHA_MIN_CITES}`));
  assert.match(second, /2 published within 5 years, 3 short of 5/);

  budget.count = 0;
  pool = catalog.slice(0, 1);
  const third = await tool.execute({ query: "networks again" });
  assert.match(third, new RegExp(`^CATALOG SEARCH[\\s\\S]*1 distinct CSPC_LIBRARY, ${KOHA_MIN_CITES - 1} short of ${KOHA_MIN_CITES}`));
});

test("coverage line precedes the search-limit stop signal", async context => {
  const book = { id: "k1", title: "Computing networks primer", sourceTags: ["CSPC_LIBRARY"], publishYear: new Date().getFullYear(), sourceUrls: ["https://library.example/?biblionumber=11"] };
  context.mock.method(lookup, "findBooksByVectorSimilarity", async () => [{ id: book.id, similarity: .7 }]);
  context.mock.method(booksRepository, "findMany", async () => [book]);
  const output = await require("../src/modules/ai/references/catalog-search-tool").createLookupBookTool({ count: 4 }).execute({ query: "networks" });
  assert.ok(output.indexOf("COVERAGE SO FAR") < output.indexOf("can_search_again: false"));
});

test("a recency window the instructor named literally becomes a year floor", () => {
  const { referenceYearWindow } = require("../src/modules/ai/generation/request-interpretation");
  assert.equal(referenceYearWindow("Update references to sources from the last five years.", 2026), 2021);
  assert.equal(referenceYearWindow("Use sources within the last 10 years", 2026), 2016);
  assert.equal(referenceYearWindow("cite books published since 2021", 2026), 2021);
  // "recent" alone is the standing quota, not a window the run may enforce.
  assert.equal(referenceYearWindow("Make the references recent.", 2026), null);
  assert.equal(referenceYearWindow("", 2026), null);
});

test("citations outside the requested window are named for replacement", () => {
  const { findOutOfWindowCitations } = require("../src/modules/ai/references/reference-verification");
  const lines = [
    "Tanenbaum, A. (2021). Computer Networks. 7th ed.",
    "Kurose, J. (2019). Computer Networking: A Top-Down Approach.",
    "Network Fundamentals (unknown year).",
  ];
  assert.deepEqual(findOutOfWindowCitations(lines, 2021), [lines[1]]);
  assert.deepEqual(findOutOfWindowCitations(lines, null), []);
});

test("a named recency window withholds older catalog records from the lookup result", async context => {
  const books = [
    { id: "old", title: "Legacy networking primer", sourceTags: ["CSPC_LIBRARY"], publishYear: 2016 },
    { id: "new", title: "Modern computing systems", sourceTags: ["CSPC_LIBRARY"], publishYear: 2023 },
    { id: "undated", title: "Course survival handbook", sourceTags: ["OPEN_ALEX"] },
  ];
  context.mock.method(lookup, "findBooksByVectorSimilarity", async (_vector, options) =>
    books.filter((book) => book.sourceTags.includes(options.sourceTag)).map((book) => ({ id: book.id, similarity: 0.7 })));
  context.mock.method(booksRepository, "findMany", async () => books);
  const output = await createLookupBookTool({ yearFloor: 2021 }).execute({ query: "computing" });
  // The out-of-window title never reaches the model, so it cannot be cited,
  // retried, or restored from the repair pool later in the run. Undated records
  // cannot establish compliance with an explicit year floor.
  assert.equal(parseCatalogEntries([output]).length, 1);
  assert.doesNotMatch(output, /Legacy networking primer/);
  assert.match(output, /Modern computing systems/);
  assert.doesNotMatch(output, /Course survival handbook/);
});

test("an exclusive selection answers from the picks and never the open catalog", async context => {
  const picked = { id: "picked-1", title: "Picked research methods", publishYear: 2022, publisher: "Press", authors: [{ name: "A. Author" }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
  const other = { id: "other-1", title: "Unselected research methods", publishYear: 2021, publisher: "Press", authors: [{ name: "B. Author" }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
  context.mock.method(booksRepository, "findMany", async ({ where }) => [picked, other].filter(book => where.id.in.includes(book.id)));
  const output = await createLookupBookTool({ exclusiveBookIds: [picked.id] }).execute({ query: "anything at all" });
  const entries = parseCatalogEntries([output]);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].bookId, picked.id);
  assert.doesNotMatch(output, /Unselected research methods/);
  assert.match(output, /can_search_again: false/);
});
