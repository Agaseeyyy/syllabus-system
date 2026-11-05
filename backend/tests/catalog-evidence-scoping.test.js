"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

test("discovery scopes every SQL pool before limits and propagates partial vector/chunk failures", async () => {
  const path = require.resolve("../src/modules/book-lookup/lib/catalog-evidence");
  const queries = [];
  const chunkCalls = [];
  const semanticQueries = [];
  const book = { id: "allowed", title: "CPU", sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
  const originalLoad = Module._load;
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === path && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async query => {
      queries.push(query);
      return [book, { ...book, id: "excluded" }, { ...book, id: "other-pool", sourceTags: ["DISALLOWED"] }];
    } } };
    if (parent?.filename === path && request === "./embedding.model") return { embedOne: async query => { semanticQueries.push(query); return [0.1]; } };
    if (parent?.filename === path && request === "./rag") return { searchChunks: async (query, options) => {
      semanticQueries.push(query);
      chunkCalls.push(options);
      options.onStatus({ vectorFailed: true, keywordFailed: false, truncated: true });
      return [];
    } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let discover;
  try { delete require.cache[path]; ({ discoverCandidates: discover } = require(path)); }
  catch (error) { Module._load = originalLoad; throw error; }
  try {
    const contextQuery = "Introduction to Computing. Computer hardware. CPU";
    const result = await discover("CPU", { contextQuery, sourceTags: ["CSPC_LIBRARY", "OAPEN"], bookIds: ["allowed"], excludeBookIds: ["excluded"], vectorSearch: async (_vector, options) => {
      assert.deepEqual(options.bookIds, ["allowed"]);
      assert.deepEqual(options.excludeBookIds, ["excluded"]);
      if (options.sourceTag === "OAPEN") throw new Error("pool unavailable");
      return [];
    } });
    assert.deepEqual(result.candidates.map(book => book.id), ["allowed"]);
    assert.equal(result.status.vector, "unavailable");
    assert.equal(result.status.chunks, "unavailable");
    assert.deepEqual(chunkCalls.map(options => options.sourceTag), ["CSPC_LIBRARY", "OAPEN"]);
    assert.deepEqual(semanticQueries, [contextQuery, contextQuery, contextQuery]);
    assert.ok(queries.length >= 8);
    for (const query of queries) {
      assert.ok(Array.isArray(query.values));
      const sql = query.sql;
      assert.ok(sql.indexOf('b."sourceTags"::jsonb ?') < sql.indexOf("LIMIT"), "tag filter precedes SQL limit");
      assert.ok(sql.indexOf("b.id NOT IN") < sql.indexOf("LIMIT"), "exclusions precede SQL limit");
      assert.ok(sql.includes("b.id IN"));
      if (sql.includes("GREATEST")) assert.match(sql, /WHERE \(to_tsvector[\s\S]*\) AND b\.id IN/);
      assert.ok(query.values.includes("CPU"), "literal title/metadata lookup is not made conjunctive with course context");
    }
  } finally { Module._load = originalLoad; delete require.cache[path]; }
});

test("chunk SQL paging reports truncation when duplicates consume the bounded window", async () => {
  const path = require.resolve("../src/modules/book-lookup/lib/rag");
  const originalLoad = Module._load;
  const queryCalls = [];
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === path && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async query => {
      queryCalls.push(query);
      return Array.from({ length: 10 }, (_, index) => ({ id: `duplicate${queryCalls.length}:${index}`, bookId: "b", content: "same passage" }));
    } } };
    if (parent?.filename === path && request === "./embedding.model") return { embedOne: async () => [0.1] };
    return originalLoad.call(this, request, parent, ...args);
  };
  let search;
  // searchChunks resolves embedOne lazily, so retain the stub through the call.
  try {
    delete require.cache[path]; ({ searchChunks: search } = require(path));
    let status;
    const result = await search("CPU", { limit: 2, onStatus: value => { status = value; } });
    assert.equal(result.length, 1);
    assert.equal(queryCalls.length, 6, "three pages for each ranking");
    assert.equal(status.truncated, true, "not reported as exhaustive catalog absence");
    assert.ok(queryCalls.every(query => query.sql.includes("OFFSET")));
  } finally { Module._load = originalLoad; delete require.cache[path]; }
});
