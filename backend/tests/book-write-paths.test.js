"use strict";

// Write-path tests for the book modules, backed by an in-memory prisma stub.
// The stub is installed by reassigning the exported `prisma` binding of
// src/shared/lib/db, then CLEARING the repositories from require.cache so
// they re-require and destructure the stubbed binding (CJS destructures
// capture the value at module load time, so already-loaded modules would
// otherwise keep the real client).

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));
const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));

// --- in-memory prisma stub -------------------------------------------------

function makeStub() {
  const calls = { bookFindFirst: [], bookUpdate: [], bookCreate: [], authorUpsert: [] };
  const books = new Map();
  const authors = new Map();
  let bookSeq = 0;

  const prisma = {
    book: {
      findFirst: async (args) => {
        calls.bookFindFirst.push(args);
        // Match by OR predicate against seeded rows (isbn13/isbn10/openLibraryKey/title).
        const or = args.where.OR || [];
        for (const book of books.values()) {
          for (const cond of or) {
            if (cond.isbn13 && book.isbn13 === cond.isbn13) return book;
            if (cond.isbn10 && book.isbn10 === cond.isbn10) return book;
            if (cond.openLibraryKey && book.openLibraryKey === cond.openLibraryKey) return book;
            if (cond.title && book.title === cond.title) return book;
          }
        }
        return null;
      },
      update: async (args) => {
        calls.bookUpdate.push(args);
        const book = { ...books.get(args.where.id), ...args.data, id: args.where.id };
        books.set(args.where.id, book);
        return book;
      },
      create: async (args) => {
        calls.bookCreate.push(args);
        const id = `b${++bookSeq}`;
        const book = { id, ...args.data };
        books.set(id, book);
        return book;
      },
    },
    author: {
      upsert: async (args) => {
        calls.authorUpsert.push(args);
        const norm = args.where.normalizedName;
        const existing = authors.get(norm);
        const author = existing
          ? { ...existing, ...args.update, normalizedName: norm }
          : { id: `a${authors.size + 1}`, ...args.create };
        authors.set(norm, author);
        return author;
      },
    },
    $executeRaw: async () => 0,
  };
  return { prisma, calls, books, authors };
}

function withStub(stub, fn) {
  const original = dbModule.prisma;
  dbModule.prisma = stub.prisma;
  return Promise.resolve(fn()).finally(() => {
    dbModule.prisma = original;
  });
}

const bookRepoPath = path.resolve(__dirname, "..", "src", "modules", "book-sync", "book.repository");
const syncJobPath = path.resolve(__dirname, "..", "src", "modules", "book-sync", "sync-job.repository");

function freshRequire(p) {
  delete require.cache[require.resolve(p)];
  return require(p);
}

// --- upsertBook ------------------------------------------------------------

test("upsertBook creates a new book and connects authors", async () => {
  const stub = makeStub();
  await withStub(stub, async () => {
    delete require.cache[require.resolve(bookRepoPath)];
    const { upsertBook } = freshRequire(bookRepoPath);
    const { book, created } = await upsertBook({
      title: "New Book",
      isbn13: "9781111111111",
      publishYear: 2022,
      sourceTags: ["OPEN_ALEX"],
      sourceUrls: ["https://ok.example/a", "/bitstream/https://broken.example/x"],
      authors: [{ name: "Jane Smith" }, { name: "" }, null],
    });

    assert.equal(created, true);
    assert.equal(book.id, "b1");
    assert.equal(stub.calls.bookCreate.length, 1);
    // Broken OAPEN URL pattern pruned, good URL kept
    assert.deepEqual(book.sourceUrls, ["https://ok.example/a"]);
    // Author upserted once (empty name and null skipped)
    assert.equal(stub.calls.authorUpsert.length, 1);
    assert.equal(stub.calls.authorUpsert[0].where.normalizedName, "jane smith");
    // Second book.update connects authors
    assert.equal(stub.calls.bookUpdate.length, 1);
  });
});

test("upsertBook updates existing book and merges tags/urls without duplicating", async () => {
  const stub = makeStub();
  await withStub(stub, async () => {
    const { upsertBook } = freshRequire(bookRepoPath);
    // Seed an existing row found by isbn13
    stub.books.set("b9", {
      id: "b9",
      title: "Existing",
      isbn13: "9782222222222",
      sourceTags: ["OAPEN"],
      sourceUrls: ["https://existing.example/a"],
      authors: [],
    });

    const { book, created } = await upsertBook({
      title: "Existing",
      isbn13: "9782222222222",
      sourceTags: ["OPEN_ALEX"],
      sourceUrls: ["https://existing.example/a", "https://new.example/b"],
    });

    assert.equal(created, false);
    assert.equal(stub.calls.bookCreate.length, 0);
    assert.equal(stub.calls.bookUpdate.length, 1);
    assert.deepEqual(book.sourceTags, ["OAPEN", "OPEN_ALEX"]);
    assert.deepEqual(book.sourceUrls, ["https://existing.example/a", "https://new.example/b"]);
    assert.ok(book.lastSyncedAt instanceof Date);
  });
});

test("upsertBook returns { book: null, created: false } for title-less input", async () => {
  const stub = makeStub();
  await withStub(stub, async () => {
    const { upsertBook } = freshRequire(bookRepoPath);
    const out = await upsertBook({ isbn13: "9783333333333" });
    assert.deepEqual(out, { book: null, created: false });
    assert.equal(stub.calls.bookCreate.length, 0);
  });
});

test("upsertBook merges rawData instead of erasing stored MARC fields", async () => {
  const stub = makeStub();
  await withStub(stub, async () => {
    const { upsertBook } = freshRequire(bookRepoPath);
    stub.books.set("b7", {
      id: "b7",
      title: "Stored",
      isbn13: "9784444444444",
      description: "  A stored description.  ",
      rawData: { biblioId: 77, tableOfContents: ["Ch. 1"], subjects: ["Databases"] },
      sourceTags: ["CSPC_LIBRARY"],
      sourceUrls: [],
    });

    const { book } = await upsertBook({
      title: "Stored",
      isbn13: "9784444444444",
      description: " ",
      sourceTags: ["CSPC_LIBRARY"],
      rawData: { biblioId: 77, itemId: 5, subjects: [] },
    });

    assert.deepEqual(book.rawData, {
      biblioId: 77,
      tableOfContents: ["Ch. 1"],
      subjects: ["Databases"],
      itemId: 5,
    });
    assert.equal(book.description, "A stored description.");
  });
});

test("upsertBook stores a blank description as null", async () => {
  const stub = makeStub();
  await withStub(stub, async () => {
    const { upsertBook } = freshRequire(bookRepoPath);
    const { book } = await upsertBook({ title: "Blank", description: "   ", sourceUrls: [] });
    assert.equal(book.description, null);
  });
});

// --- createSyncJob / finishSyncJob -----------------------------------------

test("createSyncJob starts a RUNNING job; finishSyncJob closes it with counters", async () => {
  const stub = makeStub();
  stub.prisma.bookSyncJob = {
    create: async (args) => ({ id: "j1", ...args.data }),
    update: async (args) => ({ id: args.where.id, ...args.data }),
  };
  await withStub(stub, async () => {
    const { createSyncJob, finishSyncJob } = freshRequire(syncJobPath);
    const job = await createSyncJob("OAPEN", { note: "test" });
    assert.equal(job.status, "RUNNING");
    assert.equal(job.sourceType, "OAPEN");

    const done = await finishSyncJob("j1", {
      status: "COMPLETED",
      recordsFetched: 10,
      recordsCreated: 3,
    });
    assert.equal(done.status, "COMPLETED");
    assert.equal(done.recordsFetched, 10);
    assert.equal(done.recordsCreated, 3);
    assert.equal(done.recordsUpdated, 0); // defaulted
    assert.equal(done.recordsFailed, 0); // defaulted
    assert.equal(done.errorMessage, null);
    assert.ok(done.finishedAt instanceof Date);
  });
});

test("finishSyncJob stores errorMessage for failures", async () => {
  const stub = makeStub();
  stub.prisma.bookSyncJob = {
    create: async (args) => ({ id: "j2", ...args.data }),
    update: async (args) => ({ id: args.where.id, ...args.data }),
  };
  await withStub(stub, async () => {
    const { createSyncJob, finishSyncJob } = freshRequire(syncJobPath);
    await createSyncJob("OPEN_ALEX");
    const done = await finishSyncJob("j2", { status: "FAILED", errorMessage: "upstream 500" });
    assert.equal(done.errorMessage, "upstream 500");
  });
});
