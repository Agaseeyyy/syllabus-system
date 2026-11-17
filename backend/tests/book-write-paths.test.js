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
        // Match by OR predicate against seeded rows (isbn13/isbn10/openLibraryKey/title)
        // and by biblioId, which is how CSPC rows are identified.
        const where = args.where || {};
        if (where.rawData?.path?.[0] === "biblioId") {
          const wanted = String(where.rawData.equals);
          for (const book of books.values()) {
            if (String(book.rawData?.biblioId) === wanted) return book;
          }
          return null;
        }
        if (where.sourceTags) {
          // CSPC-scoped lookups must not match non-CSPC rows.
          for (const book of books.values()) {
            if (!(book.sourceTags || []).includes("CSPC_LIBRARY")) continue;
            for (const cond of where.OR || []) {
              if (cond.isbn13 && book.isbn13 === cond.isbn13) return book;
              if (cond.title && book.title === cond.title) return book;
            }
          }
          return null;
        }
        const or = where.OR || [];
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

test("CSPC books match by biblioId, not by title or ISBN", async () => {
  const stub = makeStub();
  await withStub(stub, async () => {
    const { upsertBook, findExistingBook } = freshRequire(bookRepoPath);
    // Two different books that happen to share a title and an ISBN-looking value.
    stub.books.set("bA", {
      id: "bA",
      title: "Human resource management",
      isbn13: "9780170421843",
      sourceTags: ["CSPC_LIBRARY"],
      sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=32718"],
      rawData: { biblioId: "32718" },
    });
    stub.books.set("bB", {
      id: "bB",
      title: "Human resource management",
      isbn13: "9781529600674",
      sourceTags: ["CSPC_LIBRARY"],
      sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=32699"],
      rawData: { biblioId: "32699" },
    });

    // Matching must resolve each biblio to its own row.
    assert.equal((await findExistingBook({ title: "Human resource management", isbn13: "9781529600674", sourceTags: ["CSPC_LIBRARY"], rawData: { biblioId: "32699" } })).id, "bB");
    assert.equal((await findExistingBook({ title: "Human resource management", sourceTags: ["CSPC_LIBRARY"], rawData: { biblioId: "32718" } })).id, "bA");

    // An upsert for biblio 32699 must not touch biblio 32718's row.
    await upsertBook({
      title: "Human resource management",
      subtitle: "strategic and international perspectives",
      isbn13: "9781529600674",
      sourceTags: ["CSPC_LIBRARY"],
      sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=32699"],
      rawData: { biblioId: "32699" },
    });
    assert.equal(stub.books.get("bA").subtitle, undefined, "biblio 32718 row must be untouched");
    assert.equal(stub.books.get("bB").subtitle, "strategic and international perspectives");
  });
});

const OPAC = (id) => `https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=${id}`;

test("two CSPC books sharing a title but with different biblio ids get separate rows", async () => {
  const stub = makeStub();
  await withStub(stub, async () => {
    const { upsertBook } = freshRequire(bookRepoPath);
    // Seed only the FIRST of eight "Nurse digest" holdings — exactly the state
    // that made the old title-fallback fuse all of them into one row.
    stub.books.set("bA", {
      id: "bA", title: "Nurse digest", isbn13: "9781984685322",
      sourceTags: ["CSPC_LIBRARY"], sourceUrls: [OPAC(32243)],
      rawData: { biblioId: "32243" },
    });

    for (const [bib, isbn] of [["32304", "9781984685346"], ["32306", "9781984685353"], ["32310", "9781984685216"]]) {
      await upsertBook({
        title: "Nurse digest", isbn13: isbn, publishYear: 2024,
        sourceTags: ["CSPC_LIBRARY"], sourceUrls: [OPAC(bib)],
        rawData: { biblioId: bib },
      });
    }

    // Four distinct books, four rows — none updated the first row by title.
    const cspc = [...stub.books.values()].filter((b) => (b.sourceTags || []).includes("CSPC_LIBRARY"));
    assert.equal(cspc.length, 4);
    assert.equal(new Set(cspc.map((b) => String(b.rawData?.biblioId))).size, 4);
    assert.equal(stub.books.get("bA").isbn13, "9781984685322", "first book's ISBN must be untouched");
    assert.ok([...stub.books.values()].some((b) => b.isbn13 === "9781984685346"), "second book must exist with its own ISBN");
    for (const b of cspc) assert.equal(b.sourceUrls.length, 1, "no fused url accumulation");
  });
});

test("CSPC upsert drops foreign OPAC urls already stored on the row", async () => {
  const stub = makeStub();
  await withStub(stub, async () => {
    const { upsertBook } = freshRequire(bookRepoPath);
    stub.books.set("bFused", {
      id: "bFused", title: "Nurse digest", isbn13: "9781984685322",
      sourceTags: ["CSPC_LIBRARY"],
      sourceUrls: [OPAC(32315), OPAC(32314), OPAC(32243), "https://doi.org/10.1000/xyz"],
      rawData: { biblioId: "32243" },
    });

    const { book } = await upsertBook({
      title: "Nurse digest", sourceTags: ["CSPC_LIBRARY"],
      sourceUrls: [OPAC(32243)], rawData: { biblioId: "32243" },
    });

    assert.deepEqual(book.sourceUrls, [OPAC(32243), "https://doi.org/10.1000/xyz"]);
  });
});

test("findExistingBook returns null for an unseen biblio id even when a same-title row exists", async () => {
  const stub = makeStub();
  await withStub(stub, async () => {
    const { findExistingBook } = freshRequire(bookRepoPath);
    stub.books.set("bA", {
      id: "bA", title: "Nurse digest", sourceTags: ["CSPC_LIBRARY"],
      sourceUrls: [OPAC(32243)], rawData: { biblioId: "32243" },
    });
    const found = await findExistingBook({
      title: "Nurse digest", sourceTags: ["CSPC_LIBRARY"], rawData: { biblioId: "32304" },
    });
    assert.equal(found, null, "must not resolve to the other book's row by title");
  });
});

// --- createSyncJob / finishSyncJob -----------------------------------------

test("biblioId matching works when the stored value was written as a number", async () => {
  const stub = makeStub();
  await withStub(stub, async () => {
    const { findCspcBookByBiblioId } = freshRequire(bookRepoPath);
    // Rows written by the batch mapper before the type was normalised.
    stub.books.set("bNum", {
      id: "bNum",
      title: "Research methodology",
      isbn13: null,
      sourceTags: ["CSPC_LIBRARY"],
      sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=29239"],
      rawData: { biblioId: 29239 },
    });
    const found = await findCspcBookByBiblioId("29239");
    assert.equal(found?.id, "bNum");
    assert.equal((await findCspcBookByBiblioId(29239))?.id, "bNum");
  });
});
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
