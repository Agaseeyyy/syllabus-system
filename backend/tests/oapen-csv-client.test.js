"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  parseCsv,
  parseCsvLine,
  parseYear,
  isEnglish,
  isEligibleOapenRow,
  mapOapenCsvRow,
  selectOapenBooks,
  selectOapenBooksFromFile,
  firstPdfUrl,
} = require("../src/modules/book-sync/clients/oapen-csv.client");

const HEADER = [
  "id", "BITSTREAM_Download_URL", "BITSTREAM_ISBN", "BITSTREAM_THUMBNAIL",
  "dc.contributor.author", "dc.contributor.editor", "dc.date.issued",
  "dc.identifier.uri", "dc.language", "dc.subject.classification.code",
  "dc.subject.classification.description", "dc.subject.other", "dc.title",
  "dc.title.alternative", "dc.type", "dc.description.abstract",
  "oapen.relation.isbn", "oapen.identifier.doi", "oapen.relation.isPublishedBy",
  "oapen.relation.isPublishedBy_publisher.name", "oapen.collection",
].join(",");

// Shaped after real OAPENLibrary.csv rows (quoted commas, || separated urls).
const CSV = [
  HEADER,
  `"r1","https://library.oapen.org/bitstream/x/1/book.pdf||https://other","9791","https://img/1.jpg","Doe, Jane","","2024","https://library.oapen.org/handle/20.500.12657/1","eng","U;UY","Computing and Information Technology;Computer science;Artificial intelligence","machine learning","Beyond Horizons: Edge AI","","book","A study of edge machine learning systems, second edition.","9791234567890;9791234567891","10.1/abc","uuid-1","Springer","KU"`,
  `"r2","","","","Smith, John","","2019","https://library.oapen.org/handle/20.500.12657/2","eng","U","Computing and Information Technology","","Old Computing Books","","book","Too old.","9726","","uuid-2","Pub",""`,
  `"r3","https://library.oapen.org/bitstream/y/1/ger.pdf","","","Müller, Hans","","2023","https://library.oapen.org/handle/20.500.12657/3","ger","U","Computing and Information Technology","","Informatik Grundlagen","","book","Deutsch.","","","uuid-3","Pub",""`,
  `"r4","https://library.oapen.org/bitstream/z/1/chapter.pdf","","","Ruiz, Ana","","2023","https://library.oapen.org/handle/20.500.12657/4","eng","U","Computing and Information Technology","","Chapter On Algorithms","","chapter","A chapter.","","","uuid-4","Pub",""`,
  `"r5","https://library.oapen.org/bitstream/w/1/dna.pdf","","","Lee, Kim","","2022","https://library.oapen.org/handle/20.500.12657/5","eng","M;PS;U","Medicine and Nursing;Biology","dna","Visions of DNA Nanotechnology","","book","Biology, not computing.","","","uuid-5","Pub",""`,
  `"r6","https://library.oapen.org/bitstream/v/1/prog.pdf","","","Cruz, Pia","","2025","https://library.oapen.org/handle/20.500.12657/6","eng","U","Computing and Information Technology","","Programming for Beginners","","book","Introduction to programming.","","","uuid-6","Pub",""`,
].join("\n");

test("parseCsvLine handles quoted commas and escaped quotes", () => {
  assert.deepEqual(parseCsvLine('a,"b,c",d'), ["a", "b,c", "d"]);
  assert.deepEqual(parseCsvLine('a,"say ""hi""",c'), ["a", 'say "hi"', "c"]);
});

test("parseCsv maps header names to values", () => {
  const rows = parseCsv(CSV);
  assert.equal(rows.length, 6);
  assert.equal(rows[0]["dc.title"], "Beyond Horizons: Edge AI");
  assert.equal(rows[0]["dc.description.abstract"], "A study of edge machine learning systems, second edition.");
});

test("parseYear rejects impossible years and accepts the current era", () => {
  assert.equal(parseYear("2024"), 2024);
  assert.equal(parseYear("2505"), null);
  assert.equal(parseYear(""), null);
  assert.equal(parseYear("20x4"), null);
});

test("isEnglish accepts eng/en and rejects others", () => {
  assert.equal(isEnglish("eng"), true);
  assert.equal(isEnglish("en"), true);
  assert.equal(isEnglish("ger"), false);
  assert.equal(isEnglish("dut"), false);
});

test("firstPdfUrl picks the pdf from a || separated list", () => {
  assert.equal(firstPdfUrl("https://x/a.pdf||https://x/b"), "https://x/a.pdf");
  assert.equal(firstPdfUrl("https://x/b||https://x/a.pdf"), "https://x/a.pdf");
  assert.equal(firstPdfUrl(""), null);
});

test("eligibility keeps English recent IT books with a PDF, drops the rest", () => {
  const rows = parseCsv(CSV);
  const minYear = 2021;
  assert.equal(isEligibleOapenRow(rows[0], { minYear }), true);   // English, 2024, primary IT
  assert.equal(isEligibleOapenRow(rows[1], { minYear }), false);  // 2019 too old
  assert.equal(isEligibleOapenRow(rows[2], { minYear }), false);  // German
  assert.equal(isEligibleOapenRow(rows[3], { minYear }), false);  // chapter (booksOnly)
  assert.equal(isEligibleOapenRow(rows[4], { minYear }), false);  // primary Medicine, not IT
  assert.equal(isEligibleOapenRow(rows[5], { minYear }), true);   // English, 2025, primary IT
});

test("mapOapenCsvRow produces the upsertBook shape with pdf + handle urls", () => {
  const book = mapOapenCsvRow(parseCsv(CSV)[0]);
  assert.equal(book.title, "Beyond Horizons: Edge AI");
  assert.equal(book.publishYear, 2024);
  assert.equal(book.isbn13, "9791234567890");
  assert.equal(book.publisher, "Springer");
  assert.equal(book.language, "en");
  assert.deepEqual(book.authors, [{ name: "Doe, Jane", openLibraryKey: null }]);
  assert.deepEqual(book.sourceUrls, [
    "https://library.oapen.org/bitstream/x/1/book.pdf",
    "https://library.oapen.org/handle/20.500.12657/1",
  ]);
  assert.equal(book.rawData.doi, "10.1/abc");
  assert.match(book.rawData.subject, /Computing and Information Technology/);
});

test("selectOapenBooks ranks by keyword hits and respects the cap", () => {
  const rows = parseCsv(CSV);
  const picked = selectOapenBooks(rows, {
    keywords: ["machine learning", "programming"],
    minYear: 2021,
    maxResults: 10,
  });
  // "machine learning" contributes 2 token hits, "programming" 1, so Edge AI
  // ranks first even though the other book is newer.
  assert.deepEqual(picked.map((b) => b.title), [
    "Beyond Horizons: Edge AI",
    "Programming for Beginners",
  ]);
});

test("multi-word AI phrases match on significant tokens, not verbatim", () => {
  // The generator emits phrases like this; none appear verbatim in a title.
  const rows = parseCsv(CSV);
  const picked = selectOapenBooks(rows, {
    keywords: ["machine learning textbook", "beginner programming book"],
    minYear: 2021,
    maxResults: 10,
  });
  assert.deepEqual(picked.map((b) => b.title).sort(), [
    "Beyond Horizons: Edge AI",
    "Programming for Beginners",
  ]);
});

test("stopwords alone do not select anything", () => {
  const rows = parseCsv(CSV);
  const picked = selectOapenBooks(rows, {
    keywords: ["textbook", "introduction to the book", "advanced guide"],
    minYear: 2021,
    maxResults: 10,
  });
  assert.equal(picked.length, 0);
});

test("selectOapenBooks returns nothing without keywords (no arbitrary slice)", () => {
  const rows = parseCsv(CSV);
  assert.deepEqual(selectOapenBooks(rows, { keywords: [], minYear: 2021, maxResults: 8 }), []);
});

test("selectOapenBooks drops rows with no keyword hit", () => {
  const rows = parseCsv(CSV);
  const picked = selectOapenBooks(rows, { keywords: ["quantum chromodynamics"], minYear: 2021, maxResults: 8 });
  assert.equal(picked.length, 0);
});

test("selectOapenBooksFromFile streams a file and yields the same ranking", async () => {
  const file = path.join(os.tmpdir(), `oapen-test-${process.pid}.csv`);
  fs.writeFileSync(file, CSV);
  try {
    const { books, scanned } = await selectOapenBooksFromFile(file, {
      keywords: ["machine learning", "programming"],
      minYear: 2021,
      maxResults: 10,
      booksOnly: true,
    });
    assert.equal(scanned, 6);
    assert.deepEqual(books.map((b) => b.title), ["Beyond Horizons: Edge AI", "Programming for Beginners"]);
  } finally {
    fs.unlinkSync(file);
  }
});

test("fetchOapenCsv removes a partial .tmp when the download fails", async () => {
  const { fetchOapenCsv } = require("../src/modules/book-sync/clients/oapen-csv.client");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oapen-fail-"));
  const cachePath = path.join(dir, "feed.csv");
  const originalFetch = global.fetch;
  // Stream that errors after the first chunk, simulating a dropped connection.
  global.fetch = async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("id,dc.title\n"));
        controller.error(new Error("connection reset"));
      },
    });
    return new Response(stream, { status: 200 });
  };
  try {
    await assert.rejects(() => fetchOapenCsv({ cachePath, maxAgeMs: 0 }));
    assert.equal(fs.existsSync(`${cachePath}.tmp`), false, "partial tmp must be removed");
    assert.equal(fs.existsSync(cachePath), false, "cache must not be created from a partial feed");
  } finally {
    global.fetch = originalFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("fetchOapenCsv reuses a fresh cache and does not re-download", async () => {
  const { fetchOapenCsv } = require("../src/modules/book-sync/clients/oapen-csv.client");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oapen-cache-"));
  const cachePath = path.join(dir, "feed.csv");
  fs.writeFileSync(cachePath, "id,dc.title\n1,cached\n");
  const originalFetch = global.fetch;
  let calls = 0;
  global.fetch = async () => { calls++; return new Response("x", { status: 500 }); };
  try {
    const p = await fetchOapenCsv({ cachePath, maxAgeMs: 60_000 });
    assert.equal(p, cachePath);
    assert.equal(calls, 0, "fresh cache must not trigger a download");
  } finally {
    global.fetch = originalFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("selectOapenBooksFromFile keeps only the top N without retaining the rest", async () => {
  const file = path.join(os.tmpdir(), `oapen-cap-${process.pid}.csv`);
  fs.writeFileSync(file, CSV);
  try {
    const { books } = await selectOapenBooksFromFile(file, {
      keywords: ["machine learning", "programming"],
      minYear: 2021,
      maxResults: 1,
      booksOnly: true,
    });
    assert.equal(books.length, 1);
    assert.equal(books[0].title, "Beyond Horizons: Edge AI");
  } finally {
    fs.unlinkSync(file);
  }
});
