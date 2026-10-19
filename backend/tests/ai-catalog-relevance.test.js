"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const llm = require("../src/modules/ai/llm/llm-call");
const { selectRelevantCatalogBooks } = require("../src/modules/ai/references/catalog-relevance");
const { formatCatalogBooks } = require("../src/modules/ai/references/catalog-format");

test("candidate assessment uses the authoritative course and full metadata, with request-local caching", async context => {
  const subject = { title: "Methods of Research in Computing", description: "Computing research design and qualitative methods." };
  const books = [
    { title: "Qualitative research methods for nurses", description: "Clinical nursing applications." },
    { title: "Research design", subtitle: "Qualitative, quantitative, and mixed methods approaches" },
    { title: "Researching information systems and computing" },
  ];
  let calls = 0;
  context.mock.method(llm, "generateOnce", async args => {
    calls++;
    const input = JSON.parse(args.syllabusPrompt);
    assert.match(input.course.join(" "), /Methods of Research in Computing/);
    assert.equal(input.books[0].description, "Clinical nursing applications.");
    assert.equal(input.books[1].subtitle, books[1].subtitle);
    assert.deepEqual(args.tools, {});
    return { eligibleIds: [1, 2] };
  });
  assert.deepEqual(await selectRelevantCatalogBooks(books, subject), books.slice(1));
  assert.deepEqual(await selectRelevantCatalogBooks(books, subject), books.slice(1));
  assert.equal(calls, 1);
  await selectRelevantCatalogBooks(books, { ...subject });
  assert.equal(calls, 2, "another request must reassess candidates");
});

test("nursing books remain eligible for an actual nursing course", async context => {
  const book = { title: "Qualitative research methods for nurses" };
  context.mock.method(llm, "generateOnce", async args => {
    assert.match(args.syllabusPrompt, /Nursing Research/);
    return { eligibleIds: [0] };
  });
  assert.deepEqual(await selectRelevantCatalogBooks([book], { title: "Nursing Research" }), [book]);
});

test("lookup exposes only course-relevant books and orders Koha ahead of supplements", async context => {
  const lookup = require("../src/modules/book-lookup");
  const db = require("../src/shared/lib/db");
  const books = [
    { id: "wrong", title: "Qualitative research methods for nurses", sourceTags: ["CSPC_LIBRARY"] },
    { id: "supp", title: "Information systems research", sourceTags: ["OPEN_ALEX"] },
    { id: "campus", title: "Research design", subtitle: "General research methods", sourceTags: ["CSPC_LIBRARY"] },
  ];
  context.mock.method(llm, "generateOnce", async args => {
    assert.equal(JSON.parse(args.syllabusPrompt).books[2].subtitle, "General research methods");
    return { eligibleIds: [1, 2] };
  });
  context.mock.method(lookup, "embedOne", async () => [1, 0]);
  context.mock.method(lookup, "findBooksByVectorSimilarity", async (_vector, options) => books.filter(book => book.sourceTags.includes(options.sourceTag)).map(book => ({ id: book.id, similarity: book.id === "supp" ? .9 : .6 })));
  const savedPrisma = db.prisma;
  db.prisma = { book: { findMany: async () => books } };
  context.after(() => { db.prisma = savedPrisma; });
  const path = require.resolve("../src/modules/ai/references/catalog-search-tool");
  const savedModule = require.cache[path];
  delete require.cache[path];
  context.after(() => { if (savedModule) require.cache[path] = savedModule; else delete require.cache[path]; });
  const output = await require(path).createLookupBookTool({ count: 0 }, { title: "Methods of Research in Computing" }).execute({ query: "qualitative research methods" });
  const { parseCatalogEntries } = require("../src/modules/ai/references/citation-matching");
  assert.deepEqual(parseCatalogEntries([output]).map(entry => entry.title), ["Research design", "Information systems research"]);
});

test("invalid decisions and provider failures cannot silently authorize candidates", async context => {
  const book = { title: "Research design" };
  context.mock.method(llm, "generateOnce", async () => ({ eligibleIds: [9] }));
  await assert.rejects(selectRelevantCatalogBooks([book], { title: "Research Methods" }));
  context.mock.method(llm, "generateOnce", async () => { throw Error("provider unavailable"); });
  await assert.rejects(selectRelevantCatalogBooks([book], { title: "Research Methods" }), error => error.reasonCode === "REFERENCE_RELEVANCE_UNAVAILABLE");
});

test("repair fills ten distinct eligible Koha books and keeps other catalogs supplementary", async context => {
  const lookup = require("../src/modules/book-lookup");
  const db = require("../src/shared/lib/db");
  const books = Array.from({ length: 10 }, (_, i) => ({ id: `koha-${i}`, title: `Computing research methods volume ${i}`, publishYear: 2024, authors: [{ name: "Author" }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [`https://library.cspc.edu.ph/?biblionumber=${i + 1}`] }));
  const wrong = { id: "wrong", title: "Qualitative research methods for nurses", sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://library.cspc.edu.ph/?biblionumber=999"] };
  const supplement = { id: "supp", title: "General research design", sourceTags: ["OPEN_ALEX"], sourceUrls: ["https://example.com/general"] };
  context.mock.method(llm, "generateOnce", async args => ({ eligibleIds: JSON.parse(args.syllabusPrompt).books.filter(book => book.title !== wrong.title).map(book => book.id) }));
  context.mock.method(lookup, "embedOne", async () => [1, 0]);
  context.mock.method(lookup, "findBooksByVectorSimilarity", async (_vector, options) => {
    assert.equal(options.sourceTag, "CSPC_LIBRARY");
    return [wrong, ...books].map(book => ({ id: book.id }));
  });
  const savedPrisma = db.prisma;
  db.prisma = { book: { findMany: async () => [wrong, ...books] } };
  context.after(() => { db.prisma = savedPrisma; });
  const path = require.resolve("../src/modules/ai/references/reference-repair");
  const savedModule = require.cache[path];
  delete require.cache[path];
  context.after(() => { require.cache[path] = savedModule; });
  const result = { references: books[0].title };
  await require(path).repairReferencesFromCatalog({ keys: ["references"] }, result,
    [formatCatalogBooks([wrong, books[0], supplement])], [], [], { title: "Methods of Research in Computing" });
  assert.equal((result.references.match(/biblionumber=/g) ?? []).length, 10);
  assert.ok(!result.references.includes(wrong.title));
  assert.ok(result.references.indexOf(books[9].title) < result.references.indexOf(supplement.title));
});

test("repair cannot restore rejected books through the thin-pool fallback", async context => {
  const lookup = require("../src/modules/book-lookup");
  context.mock.method(llm, "generateOnce", async () => ({ eligibleIds: [] }));
  context.mock.method(lookup, "embedOne", async () => [1, 0]);
  context.mock.method(lookup, "findBooksByVectorSimilarity", async () => []);
  const path = require.resolve("../src/modules/ai/references/reference-repair");
  const savedModule = require.cache[path];
  delete require.cache[path];
  context.after(() => { require.cache[path] = savedModule; });
  const result = { references: "Author. 2024. Nursing research methods." };
  await assert.rejects(require(path).repairReferencesFromCatalog({ keys: ["references"] }, result,
    [formatCatalogBooks([{ id: "wrong", title: "Nursing research methods", sourceTags: ["CSPC_LIBRARY"] }])], [], [], { title: "Computing Research" }),
  error => error.reasonCode === "REFERENCE_MINIMUM_NOT_MET");
});

test("supplementary books are capped at five and cannot replace the ten-campus minimum", () => {
  const { limitCatalogCitations } = require("../src/modules/ai/references/reference-repair");
  const books = [
    ...Array.from({ length: 10 }, (_, i) => ({ id: `k-${i}`, title: `Campus volume ${i}`, sourceTags: ["CSPC_LIBRARY"], sourceUrls: [`https://library.example/?biblionumber=${i + 1}`] })),
    ...Array.from({ length: 8 }, (_, i) => ({ id: `s-${i}`, title: `Supplement volume ${i}`, sourceTags: ["OPEN_ALEX"] })),
  ];
  const { parseCatalogEntries } = require("../src/modules/ai/references/citation-matching");
  const entries = parseCatalogEntries([formatCatalogBooks(books)]);
  const lines = entries.map(entry => entry.citation);
  assert.equal(limitCatalogCitations(lines, entries, 15, 10).length, 15);
  assert.equal(limitCatalogCitations(lines.slice(10), entries, 15).length, 5);
  assert.throws(() => limitCatalogCitations(lines.slice(1), entries, 15, 10), error => error.reasonCode === "REFERENCE_MINIMUM_NOT_MET");
});
