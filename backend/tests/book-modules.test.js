"use strict";

// Regression tests for the book modules (book-lookup, book-sync).
// Locks in the pure-function behaviors that the 2026-09 dead-code cleanup
// and constants refactoring depended on. Run: node --test tests/

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const lookupPath = path.resolve(__dirname, "..", "src", "modules", "book-lookup");
const bookSyncUtilsPath = path.resolve(
  __dirname, "..", "src", "modules", "book-sync", "utils", "book-sync.utils"
);

const {
  chunkText,
  extractTextFromHtml,
  extractDescriptionFromHtml,
  isWalledHost,
} = require(lookupPath);
const {
  deduplicateBooks,
  buildSearchQueriesFromCourses,
  mergeSourceTags,
  normalizeAuthorName,
  cleanTitlePart,
  stripTitlePunctuation,
  titleNeedsCleanup,
  normalizeDescription,
  mergeRawData,
  mergeAuthors,
} = require(bookSyncUtilsPath);

// ---------------------------------------------------------------------------
// book-lookup: text chunking
// ---------------------------------------------------------------------------

test("chunkText returns [] for empty, null, and too-short text", () => {
  assert.deepEqual(chunkText(""), []);
  assert.deepEqual(chunkText(null), []);
  assert.deepEqual(chunkText("ab"), []);
  assert.deepEqual(chunkText("short"), []);
});

test("chunkText indexes chunks sequentially and computes tokenCount", () => {
  const words = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
  const chunks = chunkText(words, { chunkSize: 60, chunkOverlap: 10 });
  assert.ok(chunks.length > 1);
  chunks.forEach((c, i) => {
    assert.equal(c.index, i);
    assert.equal(c.tokenCount, Math.ceil(c.content.split(/\s+/).length * 1.3));
  });
});

test("chunkText never emits a chunk longer than chunkSize", () => {
  // Unpunctuated text forces the hard-split path.
  const words = Array.from({ length: 200 }, (_, i) => `w${i}`).join(" ");
  const chunks = chunkText(words, { chunkSize: 50, chunkOverlap: 5 });
  assert.ok(chunks.length > 1);
  for (const c of chunks) {
    assert.ok(c.content.length <= 50, `chunk too long: ${c.content.length}`);
  }
});

test("chunkText with default options handles normal prose", () => {
  const prose = Array.from(
    { length: 40 },
    (_, i) => `Sentence number ${i} talks about subject matter.`
  ).join(" ");
  const chunks = chunkText(prose);
  assert.ok(chunks.length >= 1);
  const joined = chunks.map((c) => c.content).join(" ");
  assert.ok(joined.includes("Sentence number 0"), "start preserved");
  assert.ok(joined.includes("Sentence number 39"), "end preserved");
});

// ---------------------------------------------------------------------------
// book-lookup: content scraping helpers
// ---------------------------------------------------------------------------

test("extractTextFromHtml converts HTML to markdown and stamps metadata", async () => {
  const html = "<html><body><h1>Title</h1><p>Hello world.</p></body></html>";
  const out = await extractTextFromHtml(html, "https://example.com/book");
  assert.equal(out.type, "html");
  assert.equal(out.sourceUrl, "https://example.com/book");
  assert.equal(out.numPages, null);
  assert.ok(out.text.includes("Title"));
  assert.ok(out.text.includes("Hello world."));
});

test("extractTextFromHtml strips script and style content", async () => {
  const html =
    "<html><head><style>.x{color:red}</style></head>" +
    "<body><script>var evil = 1;</script><p>Safe content.</p></body></html>";
  const out = await extractTextFromHtml(html, "https://example.com");
  assert.ok(!out.text.includes("evil"));
  assert.ok(!out.text.includes("color"));
  assert.ok(out.text.includes("Safe content."));
});

test("extractDescriptionFromHtml finds meta description", () => {
  const html =
    '<html><head><meta name="description" content="' +
    "This book covers fundamental concepts of modern database systems " +
    'for undergraduate students."></head><body><p>x</p></body></html>';
  const desc = extractDescriptionFromHtml(html);
  assert.ok(desc?.startsWith("This book covers fundamental"));
});

test("extractDescriptionFromHtml finds og:description", () => {
  const html =
    '<html><meta property="og:description" content="' +
    "A rigorous introduction to automata theory and formal languages " +
    'for advanced undergraduates."><body>p</body></html>';
  const desc = extractDescriptionFromHtml(html);
  assert.ok(desc?.startsWith("A rigorous introduction to automata"));
});

test("extractDescriptionFromHtml finds ld+json abstract", () => {
  const html =
    '<html><script type="application/ld+json">{"abstract":"' +
    "This volume presents a comprehensive treatment of discrete " +
    'mathematics for computing students everywhere."}</script><body>p</body></html>';
  const desc = extractDescriptionFromHtml(html);
  assert.ok(desc?.startsWith("This volume presents"));
});

test("extractDescriptionFromHtml returns null when nothing matches", () => {
  assert.equal(extractDescriptionFromHtml("<html><body>tiny</body></html>"), null);
});

test("isWalledHost matches configured walls and their subdomains", () => {
  assert.equal(isWalledHost("https://dl.acm.org/doi/10.1145/123"), true);
  assert.equal(isWalledHost("https://ieeexplore.ieee.org/document/1"), true);
  assert.equal(isWalledHost("https://example.com/page"), false);
  assert.equal(isWalledHost("not a url"), false);
});

// ---------------------------------------------------------------------------
// book-sync: sync utilities
// ---------------------------------------------------------------------------

test("deduplicateBooks merges duplicates by isbn13 and unions sourceTags", () => {
  const out = deduplicateBooks([
    { isbn13: "111", title: "A", sourceTags: ["OPEN_ALEX"] },
    { isbn13: "111", title: "A dup", sourceTags: ["OAPEN"] },
    { title: "C" },
  ]);
  assert.equal(out.length, 2);
  assert.equal(out[0].title, "A");
  assert.deepEqual(out[0].sourceTags, ["OPEN_ALEX", "OAPEN"]);
});

test("deduplicateBooks falls back to openLibraryKey, skips keyless books", () => {
  const out = deduplicateBooks([
    { openLibraryKey: "OL1", title: "X" },
    { openLibraryKey: "OL1", title: "X2" },
    { title: "" },
    { title: null },
    { isbn13: "9" },
  ]);
  assert.equal(out.length, 2);
});

test("deduplicateBooks returns [] for non-array input", () => {
  assert.deepEqual(deduplicateBooks("nope"), []);
  assert.deepEqual(deduplicateBooks(null), []);
});

test("deduplicateBooks keeps CSPC biblios apart when they share an isbn", () => {
  // Two copies of the same publication: same ISBN, different biblio. Both are
  // catalog records and both must reach upsertBook.
  const out = deduplicateBooks([
    { isbn13: "9780323751568", title: "Health promotion", sourceTags: ["CSPC_LIBRARY"], rawData: { biblioId: "27435" } },
    { isbn13: "9780323751568", title: "Health promotion", sourceTags: ["CSPC_LIBRARY"], rawData: { biblioId: "32136" } },
  ]);
  assert.equal(out.length, 2);
  assert.deepEqual(out.map((b) => b.rawData.biblioId), ["27435", "32136"]);
});

test("deduplicateBooks keeps CSPC biblios apart when they share a title", () => {
  // Separate issues of a serial share a title and have no ISBN.
  const out = deduplicateBooks([
    { title: "Development research news.", sourceTags: ["CSPC_LIBRARY"], rawData: { biblioId: "32997" } },
    { title: "Development research news.", sourceTags: ["CSPC_LIBRARY"], rawData: { biblioId: "33539" } },
    { title: "Development research news.", sourceTags: ["CSPC_LIBRARY"], rawData: { biblioId: "33872" } },
  ]);
  assert.equal(out.length, 3);
});

test("deduplicateBooks still collapses repeat items of one CSPC biblio and unions tags", () => {
  const out = deduplicateBooks([
    { title: "Chem", sourceTags: ["CSPC_LIBRARY"], rawData: { biblioId: "5" } },
    { title: "Chem", sourceTags: ["OPEN_ALEX"], rawData: { biblioId: "5" } },
    { title: "Other", sourceTags: ["CSPC_LIBRARY"], rawData: { biblioId: "6" } },
  ]);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0].sourceTags, ["CSPC_LIBRARY", "OPEN_ALEX"]);
});

test("mergeSourceTags unions and drops falsy entries", () => {
  assert.deepEqual(mergeSourceTags(["A", "B"], ["B", "C", null, ""]), ["A", "B", "C"]);
  assert.deepEqual(mergeSourceTags(null, ["D"]), ["D"]);
});

test("normalizeAuthorName lowercases, trims, and collapses whitespace", () => {
  assert.equal(normalizeAuthorName("  Jose   Rizal "), "jose rizal");
  assert.equal(normalizeAuthorName(null), "");
});

test("cleanTitlePart strips trailing ISBD punctuation but keeps inner colons", () => {
  assert.equal(cleanTitlePart("Core concepts in mathematics :"), "Core concepts in mathematics");
  assert.equal(cleanTitlePart("Thesis /"), "Thesis");
  assert.equal(cleanTitlePart("Web systems : design /"), "Web systems : design");
  assert.equal(cleanTitlePart("  Spaced   out , "), "Spaced out");
  assert.equal(cleanTitlePart("   "), null);
  assert.equal(cleanTitlePart(null), null);
});

test("stripTitlePunctuation removes ISBD trailing punctuation only", () => {
  assert.equal(stripTitlePunctuation("Fundamentals of Internet of things :"), "Fundamentals of Internet of things");
  assert.equal(stripTitlePunctuation("Elements of robotics /"), "Elements of robotics");
  assert.equal(stripTitlePunctuation("Title ;"), "Title");
  assert.equal(stripTitlePunctuation("Title ,"), "Title");
  assert.equal(stripTitlePunctuation("Web systems : design /"), "Web systems : design");
  assert.equal(stripTitlePunctuation("CNC basics."), "CNC basics.");
  assert.equal(stripTitlePunctuation("Title.."), "Title");
  assert.equal(stripTitlePunctuation("Title ."), "Title");
  assert.equal(stripTitlePunctuation("U.S. Army manual"), "U.S. Army manual");
  assert.equal(stripTitlePunctuation("   "), null);
  assert.equal(stripTitlePunctuation(null), null);
  assert.equal(titleNeedsCleanup("Elements of robotics /"), true);
  assert.equal(titleNeedsCleanup("CNC basics."), false);
  assert.equal(titleNeedsCleanup("Handbooks / guides"), false);
});

test("normalizeDescription trims and maps blanks to null", () => {
  assert.equal(normalizeDescription("  text "), "text");
  assert.equal(normalizeDescription(" "), null);
  assert.equal(normalizeDescription(""), null);
  assert.equal(normalizeDescription(undefined), null);
});

test("mergeRawData keeps stored fields and ignores empty incoming arrays", () => {
  assert.deepEqual(
    mergeRawData({ biblioId: 1, tableOfContents: ["a"], subjects: ["s"] }, { biblioId: 1, subjects: [], itemId: 3 }),
    { biblioId: 1, tableOfContents: ["a"], subjects: ["s"], itemId: 3 },
  );
  assert.deepEqual(mergeRawData(null, { a: 1 }), { a: 1 });
  assert.deepEqual(mergeRawData({ a: 1 }, null), { a: 1 });
  assert.equal(mergeRawData(null, null), null);
});

test("mergeAuthors dedupes by normalized name", () => {
  assert.deepEqual(
    mergeAuthors([{ name: "Cruz, Jose" }], [{ name: "cruz,  jose" }, { name: "3G E-Learning" }]).map((a) => a.name),
    ["Cruz, Jose", "3G E-Learning"],
  );
  assert.deepEqual(mergeAuthors(null, null), []);
});

test("buildSearchQueriesFromCourses dedupes and derives candidates", () => {
  const queries = buildSearchQueriesFromCourses([
    { title: "Web Systems", courseCode: "IT222" },
    { title: "Web Systems", courseCode: "IT223" },
    { title: "Databases", courseCode: "IT555" },
  ]);
  assert.deepEqual(queries, ["Web Systems", "IT", "Web", "Databases"]);
});

test("buildSearchQueriesFromCourses caps output at maxQueries", () => {
  const courses = Array.from({ length: 40 }, (_, i) => ({ title: `Course ${i}` }));
  const queries = buildSearchQueriesFromCourses(courses, 5);
  assert.equal(queries.length, 5);
});
