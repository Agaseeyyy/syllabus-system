"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

test("ingestion attributes each fetched chunk to its own source and descriptions to none", async () => {
  const path = require.resolve("../src/modules/book-lookup/lib/rag");
  const originalLoad = Module._load;
  const originalFetch = global.fetch;
  let tags = [];
  const inserted = [];
  const sql = (strings, ...values) => ({ strings, values });
  const stubs = {
    // Ingestion rewrites legacy chunks (DELETE WHERE pageIdentity IS NULL),
    // reads identified contents into the dedup set, and continues chunk
    // indices after the survivors.
    "../../../shared/lib/db": { prisma: { bookChunk: { deleteMany: async () => {} }, book: { findUnique: async () => ({ sourceTags: tags }) }, $executeRaw: async query => { inserted.push(query); }, $queryRaw: async query => String(query.strings[0]).includes('MAX("chunkIndex")') ? [{ startIndex: 0 }] : [] } },
    "../../../shared/lib/db/generated/prisma": { Prisma: { sql, join: values => values } },
    "./embedding.model": { embedTexts: async texts => texts.map(() => [0.1]) },
    "./content-scraper": { fetchWithTimeout: async url => ({ headers: { get: () => "text/plain" }, text: async () => `Unique content from ${url} with sufficient descriptive text.` }), extractTextFromHtml: async text => ({ text }), isBotChallenge: () => false },
  };
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === path && Object.hasOwn(stubs, request)) return stubs[request];
    return originalLoad.call(this, request, parent, ...args);
  };
  let ingest;
  try { delete require.cache[path]; ({ ingestBookContent: ingest } = require(path)); }
  finally { Module._load = originalLoad; }
  try {
    await ingest("book", ["https://first.test", "https://second.test"], "short");
    let rows = inserted.pop().values[0];
    assert.equal(rows.length, 2);
    assert.equal(rows[0].values[2], 0);
    assert.equal(rows[1].values[2], 1);
    assert.equal(rows[0].values[5], "https://first.test");
    assert.equal(rows[1].values[5], "https://second.test");
    tags = ["CSPC_LIBRARY"];
    await ingest("book", ["https://catalog.test"], "A catalog description with sufficient content to produce a chunk and a useful topic.");
    rows = inserted.pop().values[0];
    assert.equal(rows[0].values[5], null);
  } finally { global.fetch = originalFetch; delete require.cache[path]; }
});

test("ingestion stores byte-identical chunks once per book", async () => {
  const path = require.resolve("../src/modules/book-lookup/lib/rag");
  const originalLoad = Module._load;
  const inserted = [];
  const sql = (strings, ...values) => ({ strings, values });
  const stubs = {
    "../../../shared/lib/db": { prisma: { bookChunk: { deleteMany: async () => {} }, book: { findUnique: async () => ({ sourceTags: [] }) }, $executeRaw: async query => { inserted.push(query); }, $queryRaw: async query => String(query.strings[0]).includes("MAX(\"chunkIndex\")") ? [{ startIndex: 0 }] : [] } },
    "../../../shared/lib/db/generated/prisma": { Prisma: { sql, join: values => values } },
    "./embedding.model": { embedTexts: async texts => texts.map(() => [0.1]) },
    "./content-scraper": { fetchWithTimeout: async url => ({ headers: { get: () => "text/plain" }, text: async () => url === "https://first.test" ? "page" : "page2" }), extractTextFromHtml: async text => ({ text }), isBotChallenge: () => false },
    // A fetched page can repeat the same passage twice; the chunker faithfully
    // emits both copies and ingestion must not store them twice.
    "../utils/text-chunker": { chunkText: text => text === "page" ? [{ content: "Repeated passage", tokenCount: 3 }, { content: "Repeated passage", tokenCount: 3 }, { content: "Distinct passage", tokenCount: 2 }] : [{ content: "Repeated passage", tokenCount: 3 }, { content: "Only in second source", tokenCount: 4 }] },
  };
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === path && Object.hasOwn(stubs, request)) return stubs[request];
    return originalLoad.call(this, request, parent, ...args);
  };
  let ingest;
  try { delete require.cache[path]; ({ ingestBookContent: ingest } = require(path)); }
  finally { Module._load = originalLoad; }
  try {
    await ingest("book", ["https://first.test", "https://second.test"], "short");
    const rows = inserted.pop().values[0];
    assert.deepEqual(rows.map(row => row.values[3]), ["Repeated passage", "Distinct passage", "Only in second source"]);
    assert.deepEqual(rows.map(row => row.values[2]), [0, 1, 2]);
    assert.equal(rows[0].values[5], "https://first.test");
  } finally { delete require.cache[path]; }
});
