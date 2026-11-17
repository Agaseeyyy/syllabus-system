"use strict";

// Fail-closed book search: deterministic unit tests with injected vectors.
// No live ONNX / database calls — the embedding model and repository are
// replaced at load time, and similarity values are the ones recorded in
// test-records/search-analysis/results.json (16-query battery).

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const SERVICE_PATH = require.resolve("../src/modules/book-lookup/book-lookup.service");
const REPO_PATH = require.resolve("../src/modules/book-lookup/embedding.repository");

// Top-1 (id, title, similarity) for the 6 EN + 2 Filipino queries in the
// calibration battery. Kept from results.json topRows[0].
const REAL_QUERIES = [
  { query: "cisco packet tracer", id: "cmua6pvec021hfu8kj5qnmfaw", title: "Cisco Packet Tracer Implementation: Building and Configuring Networks", sim: 0.5664 },
  { query: "networking fundamentals", id: "cmuvx2pat0di5py8kp45dfenh", title: "Communications and Networking", sim: 0.7206 },
  { query: "web systems and technologies", id: "cmun1nu6h018xqp8kyv3nh6qo", title: "Web Information Systems and Technologies", sim: 0.9228 },
  { query: "data structures and algorithms", id: "cmu1ksufg024mf18k4ybb2kc0", title: "Data structures and algorithms", sim: 1 },
  { query: "database management systems", id: "cmusresbg0086is8kp07xki21", title: "Database Management Systems", sim: 1 },
  { query: "object oriented programming", id: "cmurbyvmi02bt4d8kun9uhhtg", title: "Object Oriented Software Engineering", sim: 0.8937 },
  { query: "mga pangunahing konsepto ng networking", id: "cmuvx2pm80dklpy8k17z8zhrd", title: "Network Management", sim: 0.5534 },
  { query: "pagpapatupad ng web system", id: "cmvehw3xi0ad2st8kyjtxzevc", title: "Web3 Development with Angular", sim: 0.5185 },
];

// The 5 garbage strings from the battery (top-1: 0.3106–0.4428, all < 0.47).
const GARBAGE_QUERIES = [
  { query: "zzqqxx99887766nonsense", sim: 0.3106 },
  { query: "qqqzzz", sim: 0.3814 },
  { query: "0xDEADBEEF", sim: 0.3224 },
  { query: "asdfghjkl", sim: 0.4055 },
  { query: "lorem ipsum dolor sit amet", sim: 0.4428 },
];

function bookFor(id, title) {
  return {
    id,
    title,
    subtitle: null,
    publishYear: 2020,
    publisher: "Test Press",
    isbn13: null,
    authors: [],
    sourceTags: [],
    sourceUrls: [],
    rawData: {},
  };
}

// Load the service with all of its infrastructure dependencies replaced.
// Returns the freshly required service plus the recorded call log.
function loadService({ vectorRows = [], keywordRows = [] }) {
  const calls = { embed: [], vector: [], findMany: [] };
  const vectorMock = async (vector, options) => {
    calls.vector.push({ vector, options });
    return vectorRows;
  };
  const prismaMock = {
    book: {
      findMany: async (args) => {
        calls.findMany.push(args);
        if (args?.where?.OR) return keywordRows;
        if (args?.where?.id?.in) {
          const set = new Set(args.where.id.in);
          return [...vectorRows, ...keywordRows]
            .filter((row) => set.has(row.id))
            .map((row) => bookFor(row.id, row.title));
        }
        return [];
      },
    },
  };
  const originalLoad = Module._load;
  Module._load = function (request, parent, ...rest) {
    if (parent?.filename === SERVICE_PATH && request === "./lib/embedding.model") {
      return { embedOne: async (query) => { calls.embed.push(query); return [1, 0]; } };
    }
    if (parent?.filename === SERVICE_PATH && request === "./embedding.repository") {
      return { findBooksByVectorSimilarity: vectorMock };
    }
    if (parent?.filename === SERVICE_PATH && request === "../../shared/lib/db") {
      return { prisma: prismaMock };
    }
    return originalLoad.call(this, request, parent, ...rest);
  };
  delete require.cache[SERVICE_PATH];
  let service;
  try {
    service = require(SERVICE_PATH);
  } finally {
    Module._load = originalLoad;
    delete require.cache[SERVICE_PATH];
  }
  return { service, calls };
}

// ---------------------------------------------------------------------------
// Group 1 — garbage queries must return ZERO books even if keyword search
// happens to find a record; the query-level gate suppresses the whole result.
// ---------------------------------------------------------------------------
for (const { query, sim } of GARBAGE_QUERIES) {
  test(`garbage query "${query}" (top-1 ${sim}) returns zero books`, async () => {
    const { service } = loadService({
      vectorRows: [{ id: "garbage-top", title: "Unrelated Record", similarity: sim }],
      keywordRows: [bookFor("kw-hit", "Coincidental Keyword Match")],
    });
    const results = await service.searchBooks({ query });
    assert.deepEqual(results, []);
  });
}

// ---------------------------------------------------------------------------
// Group 2 — genuine EN + Filipino queries keep their top result at the 0.35
// per-result floor; the top title from results.json survives.
// ---------------------------------------------------------------------------
for (const { query, id, title, sim } of REAL_QUERIES) {
  test(`real/filipino query "${query}" (top-1 ${sim}) retains "${title}"`, async () => {
    const { service } = loadService({
      vectorRows: [{ id, title, similarity: sim }],
    });
    const results = await service.searchBooks({ query });
    assert.ok(results.length >= 1, "expected at least one result");
    assert.ok(
      results.some((book) => book.title === title),
      `expected title "${title}" to survive; got ${JSON.stringify(results.map((b) => b.title))}`,
    );
  });
}

// ---------------------------------------------------------------------------
// Group 3 — a niche/weak-catalog query whose top-1 < 0.47 fails closed, and
// boundary behaviour at the gate and with no vector signal at all.
// ---------------------------------------------------------------------------
test("synthetic niche query with top-1 0.4699 (just below gate) returns zero books", async () => {
  const { service } = loadService({
    vectorRows: [{ id: "niche", title: "Niche Topic", similarity: 0.4699 }],
  });
  assert.deepEqual(await service.searchBooks({ query: "obscure specialized topic" }), []);
});

test("top-1 exactly at the gate (0.47) is accepted", async () => {
  const { service } = loadService({
    vectorRows: [{ id: "edge", title: "Edge Record", similarity: 0.47 }],
  });
  const results = await service.searchBooks({ query: "edge case" });
  assert.equal(results.length, 1);
  assert.equal(results[0].title, "Edge Record");
});

test("no vector results at all (top-1 treated as 0) returns zero books", async () => {
  const { service } = loadService({
    vectorRows: [],
    keywordRows: [bookFor("kw-only", "Keyword Only Match")],
  });
  assert.deepEqual(await service.searchBooks({ query: "anything" }), []);
});

// ---------------------------------------------------------------------------
// Group 4 — blast radius: the shared repository default stays 0.25 when no
// minSimilarity is passed (citation pipeline inherits it), while the service
// explicitly passes 0.35 to its own vector search.
// ---------------------------------------------------------------------------
test("repository findBooksByVectorSimilarity with no minSimilarity still uses 0.25", async () => {
  const captured = [];
  const originalLoad = Module._load;
  Module._load = function (request, parent, ...rest) {
    if (parent?.filename === REPO_PATH && request === "../../shared/lib/db") {
      return { prisma: { $queryRaw: async (query) => { captured.push(query); return []; } } };
    }
    return originalLoad.call(this, request, parent, ...rest);
  };
  delete require.cache[REPO_PATH];
  let repository;
  try {
    repository = require(REPO_PATH);
  } finally {
    Module._load = originalLoad;
    delete require.cache[REPO_PATH];
  }
  await repository.findBooksByVectorSimilarity([1, 0], { limit: 8 });
  assert.equal(captured.length, 1);
  assert.ok(
    captured[0].values.includes(0.25),
    `expected 0.25 default in query values; got ${JSON.stringify(captured[0].values)}`,
  );
});

test("service passes explicit minSimilarity 0.35 to findBooksByVectorSimilarity", async () => {
  const { service, calls } = loadService({
    vectorRows: [{ id: "ok", title: "Relevant Book", similarity: 0.6 }],
  });
  await service.searchBooks({ query: "relevant" });
  assert.equal(calls.vector.length, 1, "vector search called once");
  assert.equal(calls.vector[0].options.minSimilarity, 0.35);
});
