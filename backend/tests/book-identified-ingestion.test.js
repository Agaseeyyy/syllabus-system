"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

test("identified ingestion appends atomically and rejects mismatched pages", async () => {
  const path = require.resolve("../src/modules/book-lookup/lib/rag");
  const originalLoad = Module._load;
  let html = '<meta name="citation_isbn" content="9780123456789"><p>Book content</p>';
  let alreadyIngested = false;
  let lockedBook = { isbn13: "9780123456789", sourceUrls: ["https://example.test/book"] };
  let inserts = 0;
  const sql = (strings, ...values) => ({ strings, values });
  const tx = {
    $queryRaw: async query => {
      const text = query.strings.join("?");
      if (text.includes("FOR UPDATE")) return [lockedBook];
      if (text.includes("pageIdentity")) return alreadyIngested ? [{}] : [];
      return [{ nextIndex: 4 }];
    },
    $executeRaw: async query => { inserts++; assert.ok(JSON.stringify(query).includes('9780123456789')); assert.ok(JSON.stringify(query).includes('pageHash')); },
  };
  const stubs = {
    "../../../shared/lib/db": { prisma: { book: { findUnique: async () => ({ isbn13: "9780123456789", sourceUrls: ["https://example.test/book"] }) }, $transaction: async fn => fn(tx) } },
    "../../../shared/lib/db/generated/prisma": { Prisma: { sql, join: values => values } },
    "./embedding.model": { embedTexts: async () => [[1, 0]] },
    "./content-scraper": { fetchWithTimeout: async () => new Response(html, { headers: { "content-type": "text/html" } }), extractTextFromHtml: async () => ({ text: "Book content" }), isBotChallenge: () => false },
    "../utils/text-chunker": { chunkText: () => [{ content: "Book content", tokenCount: 2 }] },
  };
  Module._load = function(request, parent, ...args) { return parent?.filename === path && Object.hasOwn(stubs, request) ? stubs[request] : originalLoad.call(this, request, parent, ...args); };
  let ingest;
  try { delete require.cache[path]; ({ ingestIdentifiedPage: ingest } = require(path)); }
  finally { Module._load = originalLoad; delete require.cache[path]; }
  assert.deepEqual(await ingest("book", "https://example.test/book"), { chunksCreated: 1 });
  alreadyIngested = true;
  assert.deepEqual(await ingest("book", "https://example.test/book"), { chunksCreated: 0 });
  html = '<meta name="citation_isbn" content="9780000000000">';
  assert.deepEqual(await ingest("book", "https://example.test/book"), { chunksCreated: 0 });
  html = '<meta name="citation_isbn" content="9780123456789"><p>Book content</p>';
  alreadyIngested = false;
  lockedBook = { isbn13: "9780000000000", sourceUrls: ["https://example.test/book"] };
  assert.deepEqual(await ingest("book", "https://example.test/book"), { chunksCreated: 0 });
  lockedBook = { isbn13: "9780123456789", sourceUrls: [] };
  assert.deepEqual(await ingest("book", "https://example.test/book"), { chunksCreated: 0 });
  assert.equal(inserts, 1);
});

test("identified ingestion deduplicates only the known cover cache-buster", async () => {
  const path = require.resolve("../src/modules/book-lookup/lib/rag");
  const originalLoad = Module._load;
  const url = "https://munispace.muni.cz/library/catalog/book/2529";
  const cover = "https://munispace.muni.cz/library/$$$call$$$/submission/cover/cover?submissionId=2529&random=";
  let text = `Book content ![cover](${cover}abc) ![related](${cover.replace('/cover?', '/thumbnail?')}abc)`;
  let html = '<meta name="citation_isbn" content="9780123456789">first';
  const hashes = new Set();
  let pendingHash;
  const sql = (strings, ...values) => ({ strings, values });
  const tx = {
    $queryRaw: async query => {
      const statement = query.strings.join("?");
      if (statement.includes("FOR UPDATE")) return [{ isbn13: "9780123456789", sourceUrls: [url] }];
      if (statement.includes("pageIdentity")) {
        pendingHash = query.values[2];
        return hashes.has(pendingHash) ? [{}] : [];
      }
      return [{ nextIndex: hashes.size }];
    },
    $executeRaw: async () => { hashes.add(pendingHash); },
  };
  const stubs = {
    "../../../shared/lib/db": { prisma: { book: { findUnique: async () => ({ isbn13: "9780123456789", sourceUrls: [url] }) }, $transaction: async fn => fn(tx) } },
    "../../../shared/lib/db/generated/prisma": { Prisma: { sql, join: values => values } },
    "./embedding.model": { embedTexts: async () => [[1, 0]] },
    "./content-scraper": { fetchWithTimeout: async () => new Response(html, { headers: { "content-type": "text/html" } }), extractTextFromHtml: async () => ({ text }), isBotChallenge: () => false },
    "../utils/text-chunker": { chunkText: value => [{ content: value, tokenCount: 2 }] },
  };
  Module._load = function(request, parent, ...args) { return parent?.filename === path && Object.hasOwn(stubs, request) ? stubs[request] : originalLoad.call(this, request, parent, ...args); };
  let ingest;
  try { delete require.cache[path]; ({ ingestIdentifiedPage: ingest } = require(path)); }
  finally { Module._load = originalLoad; delete require.cache[path]; }
  assert.equal((await ingest("book", url)).chunksCreated, 1);
  html += " changed markup";
  text = text.replaceAll("random=abc", "random=def");
  assert.equal((await ingest("book", url)).chunksCreated, 0);
  text += " substantive change";
  assert.equal((await ingest("book", url)).chunksCreated, 1);
  text = text.replace("submissionId=2529", "submissionId=2530");
  assert.equal((await ingest("book", url)).chunksCreated, 1);
});
