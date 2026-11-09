"use strict";

// Covers the Batch 2 MARC repair pass: it must refresh thin stored rows,
// skip rows that already look complete, and never create or delete rows.

const test = require("node:test");
const assert = require("node:assert/strict");

const { needsMarcReenrichment } = require("../src/modules/book-sync/utils/koha-record-merge");
const { cleanTitlePart } = require("../src/modules/book-sync/utils/book-sync.utils");

test("needsMarcReenrichment flags blank, stub, weak-TOC-less and chunk-less rows", () => {
  assert.equal(needsMarcReenrichment({ description: null, rawData: {} }), true);
  assert.equal(needsMarcReenrichment({ description: " ", rawData: {} }), true);
  assert.equal(needsMarcReenrichment({ description: "short stub", rawData: {} }), true);
  // Strong description but no chunks: eligible.
  assert.equal(
    needsMarcReenrichment({ description: "x".repeat(200), rawData: { tableOfContents: ["Ch. 1"] }, _count: { chunks: 0 } }),
    true,
  );
  // Healthy row: strong description, TOC, chunks.
  assert.equal(
    needsMarcReenrichment({ description: "x".repeat(200), rawData: { tableOfContents: ["Ch. 1"] }, _count: { chunks: 4 } }),
    false,
  );
  // Strong description and no TOC key at all: the row never had a MARC read
  // store one, or a write dropped it, so it is eligible regardless of length.
  assert.equal(
    needsMarcReenrichment({ description: "x".repeat(1200), rawData: {}, _count: { chunks: 2 } }),
    true,
  );
  // Strong description, TOC key present but empty, chunks: not re-fetched.
  // [] is what mergeMarcDetail stores when a record has no MARC 505, so
  // re-reading it could never add anything.
  assert.equal(
    needsMarcReenrichment({ description: "x".repeat(1200), rawData: { tableOfContents: [] }, _count: { chunks: 2 } }),
    false,
  );
});

test("cleanTitlePart matches how repair titles are normalized", () => {
  assert.equal(cleanTitlePart("Statistics :"), "Statistics");
  assert.equal(cleanTitlePart("Statistics"), "Statistics");
});

test("repair pass refreshes a thin stored row end to end and never deletes", async () => {
  const path = require("path");
  const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));

  const updates = [];
  const rows = [
    {
      id: "b1",
      title: "Truthful title :",
      subtitle: null,
      description: " ",
      authors: [],
      publishYear: 2022,
      rawData: { biblioId: 30363, tableOfContents: ["Old TOC"] },
      sourceUrls: [],
      _count: { chunks: 0 },
    },
    {
      id: "b2",
      title: "Already fine",
      subtitle: null,
      description: null,
      authors: [],
      publishYear: 2021,
      rawData: { biblioId: 99999, tableOfContents: ["Old TOC"] },
      sourceUrls: [],
      _count: { chunks: 2 },
    },
  ];

  let call = 0;
  const prisma = {
    book: {
      findMany: async () => (call++ === 0 ? rows : []),
      update: async ({ where, data }) => {
        updates.push({ id: where.id, data });
        return { id: where.id, ...data };
      },
      delete: async () => assert.fail("repair must never delete rows"),
      deleteMany: async () => assert.fail("repair must never mass-delete rows"),
    },
    bookChunk: { deleteMany: async () => assert.fail("repair must never delete chunks") },
    bookSyncJob: {
      create: async ({ data }) => ({ id: "job1", ...data }),
      update: async ({ data }) => ({ id: "job1", ...data }),
    },
  };
  const original = dbModule.prisma;
  dbModule.prisma = prisma;

  const { repairStoredKohaDescriptions } = require("../src/modules/book-sync/sources/koha.sync");
  const source = {
    getBiblioMarc: async (biblioId) => String(biblioId) === "30363"
      ? {
          title: "Truthful title",
          subtitle: null,
          description: "A real MARC summary that is long enough to replace the stub.",
          authors: [{ name: "Tanev, Stoyan" }],
          publishYear: 2022,
          rawData: { biblioId: 30363, tableOfContents: ["Ch. 1"], subjects: ["AI"] },
        }
      : null,
  };
  const gate = { acquire: async () => {}, release: () => {} };

  try {
    const result = await repairStoredKohaDescriptions({ source, marcGate: gate, limit: 10, batchSize: 10 });
    assert.equal(result.repaired, 1);
    assert.equal(updates.length, 1);
    assert.equal(updates[0].id, "b1");
    assert.equal(updates[0].data.title, "Truthful title");
    assert.match(updates[0].data.description, /real MARC summary/);
    assert.deepEqual(updates[0].data.rawData.subjects, ["AI"]);
    assert.deepEqual(updates[0].data.rawData.tableOfContents, ["Ch. 1"]);
    assert.equal(result.fetchFailures, 1, "biblio 99999 has no MARC and must be reported, not retried silently");
    assert.equal(result.nextAfterId, null);
    assert.equal(result.summary.stopReason, "end");
  } finally {
    dbModule.prisma = original;
    delete require.cache[require.resolve("../src/modules/book-sync/sources/koha.sync")];
  }
});

