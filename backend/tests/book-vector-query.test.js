"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

test("vector search applies both scopes before exact distance selection", async () => {
  const path = require.resolve("../src/modules/book-lookup/lib/rag");
  const original = Module._load;
  const queries = [];
  const sql = (strings, ...values) => ({ strings, values });
  const stubs = {
    "../../../shared/lib/db": { prisma: { $queryRaw: async query => { queries.push(query); return []; } } },
    "../../../shared/lib/db/generated/prisma": { Prisma: { sql, join: values => values, empty: {} } },
  };
  Module._load = function(request, parent, ...args) { return parent?.filename === path && Object.hasOwn(stubs, request) ? stubs[request] : original.call(this, request, parent, ...args); };
  let searchChunks;
  try { delete require.cache[path]; ({ searchChunks } = require(path)); }
  finally { Module._load = original; delete require.cache[path]; }
  const embeddingPath = require.resolve("../src/modules/book-lookup/lib/embedding.model");
  const previous = require.cache[embeddingPath];
  require.cache[embeddingPath] = { id: embeddingPath, filename: embeddingPath, loaded: true, exports: { embedOne: async () => [1, 0] } };
  try {
    await searchChunks("memory", { limit: 5, minSimilarity: 0.3, sourceTag: "CSPC_LIBRARY", bookIds: ["book"] });
    const query = queries.find(value => value.strings.join("").includes("WITH distances"));
    const text = query.strings.join("?");
    assert.match(text, /WHERE 1 - distance >= \?/);
    assert.match(text, /ORDER BY distance, id\s+LIMIT \? OFFSET \?/);
    assert.equal((text.match(/<=>/g) ?? []).length, 1);
    assert.ok(query.values.some(value => value?.strings?.join("").includes('"sourceTags"')));
    assert.match(JSON.stringify(query.values), /bookId/);
    assert.ok(query.values.includes(0.3));
  } finally { if (previous) require.cache[embeddingPath] = previous; else delete require.cache[embeddingPath]; }
});

test("embedding failure still searches keywords and reports incomplete retrieval", async () => {
  const path = require.resolve("../src/modules/book-lookup/lib/rag");
  const original = Module._load;
  const queries = [];
  let keywordFails = false;
  const stubs = {
    "../../../shared/lib/db": { prisma: { $queryRaw: async query => { queries.push(query); if (keywordFails) throw new Error("keyword unavailable"); return [{ id: "chunk", bookId: "book", content: "Input and output devices" }]; } } },
    "../../../shared/lib/db/generated/prisma": { Prisma: { sql: (strings, ...values) => ({ strings, values }), join: values => values, empty: {} } },
  };
  Module._load = function(request, parent, ...args) { return parent?.filename === path && Object.hasOwn(stubs, request) ? stubs[request] : original.call(this, request, parent, ...args); };
  let searchChunks;
  try { delete require.cache[path]; ({ searchChunks } = require(path)); }
  finally { Module._load = original; delete require.cache[path]; }
  const embeddingPath = require.resolve("../src/modules/book-lookup/lib/embedding.model");
  const previous = require.cache[embeddingPath];
  require.cache[embeddingPath] = { id: embeddingPath, filename: embeddingPath, loaded: true, exports: { embedOne: async () => { throw new Error("embedding unavailable"); } } };
  try {
    const statuses = [];
    const matches = await searchChunks("Input/output devices", { bookIds: ["book"], onStatus: status => statuses.push(status) });
    assert.equal(matches[0].id, "chunk");
    assert.deepEqual(statuses, [{ vectorFailed: true, keywordFailed: false, truncated: false }]);
    assert.equal(queries.length, 1);
    assert.match(queries[0].strings.join(""), /websearch_to_tsquery/);
    assert.match(JSON.stringify(queries[0].values), /bookId/);
    keywordFails = true;
    await assert.rejects(searchChunks("Input/output devices", { onStatus: status => statuses.push(status) }), /Both vector and keyword/);
    assert.deepEqual(statuses[1], { vectorFailed: true, keywordFailed: true, truncated: false });
  } finally { if (previous) require.cache[embeddingPath] = previous; else delete require.cache[embeddingPath]; }
});

test("fusion keeps one copy of a byte-identical same-book chunk", async () => {
  const path = require.resolve("../src/modules/book-lookup/lib/rag");
  const original = Module._load;
  let call = 0;
  const stubs = {
    "../../../shared/lib/db": { prisma: { $queryRaw: async () => { call++; return call === 1 ? [
      { id: "dup-a", bookId: "book", content: "Repeated abstract text", similarity: 0.9 },
      { id: "dup-b", bookId: "book", content: "Repeated abstract text", similarity: 0.9 },
      { id: "distinct", bookId: "book", content: "Distinct memory passage", similarity: 0.5 },
    ] : []; } } },
    "../../../shared/lib/db/generated/prisma": { Prisma: { sql: (strings, ...values) => ({ strings, values }), join: values => values, empty: {} } },
  };
  Module._load = function(request, parent, ...args) { return parent?.filename === path && Object.hasOwn(stubs, request) ? stubs[request] : original.call(this, request, parent, ...args); };
  let searchChunks;
  try { delete require.cache[path]; ({ searchChunks } = require(path)); }
  finally { Module._load = original; delete require.cache[path]; }
  const embeddingPath = require.resolve("../src/modules/book-lookup/lib/embedding.model");
  const previous = require.cache[embeddingPath];
  require.cache[embeddingPath] = { id: embeddingPath, filename: embeddingPath, loaded: true, exports: { embedOne: async () => [1, 0] } };
  try {
    const matches = await searchChunks("memory", { limit: 5, minSimilarity: 0.3, bookIds: ["book"] });
    // The duplicate must not consume a second candidate slot that a distinct
    // passage could use.
    assert.deepEqual(matches.map(match => match.content), ["Repeated abstract text", "Distinct memory passage"]);
    assert.deepEqual(matches.map(match => match.bookId), ["book", "book"]);
  } finally { if (previous) require.cache[embeddingPath] = previous; else delete require.cache[embeddingPath]; }
});

test("over-fetch lets fusion dedup recover a distinct chunk displaced by duplicates", async () => {
  const path = require.resolve("../src/modules/book-lookup/lib/rag");
  const original = Module._load;
  let call = 0;
  const duplicates = Array.from({ length: 15 }, (_, i) => ({ id: `dup-${i}`, bookId: "book", content: "Repeated abstract text", similarity: 0.9 }));
  const stubs = {
    "../../../shared/lib/db": { prisma: { $queryRaw: async () => { call++; return call === 1 ? [...duplicates, { id: "distinct", bookId: "other", content: "Distinct memory passage", similarity: 0.5 }] : []; } } },
    "../../../shared/lib/db/generated/prisma": { Prisma: { sql: (strings, ...values) => ({ strings, values }), join: values => values, empty: {} } },
  };
  Module._load = function(request, parent, ...args) { return parent?.filename === path && Object.hasOwn(stubs, request) ? stubs[request] : original.call(this, request, parent, ...args); };
  let searchChunks;
  try { delete require.cache[path]; ({ searchChunks } = require(path)); }
  finally { Module._load = original; delete require.cache[path]; }
  const embeddingPath = require.resolve("../src/modules/book-lookup/lib/embedding.model");
  const previous = require.cache[embeddingPath];
  require.cache[embeddingPath] = { id: embeddingPath, filename: embeddingPath, loaded: true, exports: { embedOne: async () => [1, 0] } };
  try {
    const matches = await searchChunks("memory", { limit: 15, minSimilarity: 0.3 });
    // The 15 duplicates collapse to one, so the distinct chunk inside the
    // over-fetched window survives the final limit.
    assert.equal(matches.length, 2);
    assert.deepEqual(matches.map(match => match.id), ["dup-0", "distinct"]);
  } finally { if (previous) require.cache[embeddingPath] = previous; else delete require.cache[embeddingPath]; }
});

test("dedup prefers the identified page over a legacy row with identical content", async () => {
  const path = require.resolve("../src/modules/book-lookup/lib/rag");
  const original = Module._load;
  let call = 0;
  const { createHash } = require("node:crypto");
  const content = "Same passage";
  const identity = { version: 1, type: "isbn", value: "9780123456789", sourceUrl: "https://example.test/book", pageHash: "a".repeat(64), chunkHash: createHash("sha256").update(content).digest("hex") };
  const stubs = {
    "../../../shared/lib/db": { prisma: { $queryRaw: async () => { call++; return call === 1 ? [
      { id: "legacy", bookId: "book", content, similarity: 0.95, pageIdentity: null },
      { id: "identified", bookId: "book", content, similarity: 0.9, pageIdentity: identity,
        sourceUrl: identity.sourceUrl, bookIsbn13: identity.value, bookSourceUrls: [identity.sourceUrl] },
    ] : []; } } },
    "../../../shared/lib/db/generated/prisma": { Prisma: { sql: (strings, ...values) => ({ strings, values }), join: values => values, empty: {} } },
  };
  Module._load = function(request, parent, ...args) { return parent?.filename === path && Object.hasOwn(stubs, request) ? stubs[request] : original.call(this, request, parent, ...args); };
  let searchChunks;
  try { delete require.cache[path]; ({ searchChunks } = require(path)); }
  finally { Module._load = original; delete require.cache[path]; }
  const embeddingPath = require.resolve("../src/modules/book-lookup/lib/embedding.model");
  const previous = require.cache[embeddingPath];
  require.cache[embeddingPath] = { id: embeddingPath, filename: embeddingPath, loaded: true, exports: { embedOne: async () => [1, 0] } };
  try {
    const matches = await searchChunks("memory", { limit: 5, minSimilarity: 0.3 });
    assert.deepEqual(matches.map(match => match.id), ["identified"]);
    assert.ok(matches[0].pageIdentity);
  } finally { if (previous) require.cache[embeddingPath] = previous; else delete require.cache[embeddingPath]; }
});

test("dedup keeps the legacy copy when the competing identity does not bind to the content", async () => {
  const path = require.resolve("../src/modules/book-lookup/lib/rag");
  const original = Module._load;
  let call = 0;
  const forged = { version: 1, type: "isbn", value: "9780123456789", sourceUrl: "https://example.test/book", pageHash: "a".repeat(64), chunkHash: "b".repeat(64) };
  const stubs = {
    "../../../shared/lib/db": { prisma: { $queryRaw: async () => { call++; return call === 1 ? [
      { id: "legacy", bookId: "book", content: "Same passage", similarity: 0.95, pageIdentity: null },
      { id: "forged", bookId: "book", content: "Same passage", similarity: 0.9, pageIdentity: forged },
    ] : []; } } },
    "../../../shared/lib/db/generated/prisma": { Prisma: { sql: (strings, ...values) => ({ strings, values }), join: values => values, empty: {} } },
  };
  Module._load = function(request, parent, ...args) { return parent?.filename === path && Object.hasOwn(stubs, request) ? stubs[request] : original.call(this, request, parent, ...args); };
  let searchChunks;
  try { delete require.cache[path]; ({ searchChunks } = require(path)); }
  finally { Module._load = original; delete require.cache[path]; }
  const embeddingPath = require.resolve("../src/modules/book-lookup/lib/embedding.model");
  const previous = require.cache[embeddingPath];
  require.cache[embeddingPath] = { id: embeddingPath, filename: embeddingPath, loaded: true, exports: { embedOne: async () => [1, 0] } };
  try {
    const matches = await searchChunks("memory", { limit: 5, minSimilarity: 0.3 });
    assert.deepEqual(matches.map(match => match.id), ["legacy"]);
    assert.equal(matches[0].pageIdentity, null);
  } finally { if (previous) require.cache[embeddingPath] = previous; else delete require.cache[embeddingPath]; }
});
