"use strict";

// Regression tests for backend/src/modules/ai/references/reference-repair.js.
// These lock in the deterministic anti-hallucination behaviors validated during
// the 2026-09 refactor session. Run: node --test tests/

const test = require("node:test");
const assert = require("node:assert/strict");

const { parseCatalogEntries } = require("../src/modules/ai/references/index.js");
const { formatCatalogBooks } = require("../src/modules/ai/references/catalog-format");
const { resolveRefIdSelection } = require("../src/modules/ai/references/reference-repair.js");
const { verifyReferencesCoverage } = require("../src/modules/ai/references/reference-verification");
const { KOHA_MIN_CITES, SUPP_MAX_CITES } = require("../src/modules/ai/references/constants");
const Module = require("node:module");
const repairPath = require.resolve("../src/modules/ai/references/reference-repair.js");
const originalLoad = Module._load;
Module._load = function(request, parent, ...args) {
  if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async books => books };
  if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async () => [], embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
  if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async () => [], book: { findMany: async () => [] } } };
  return originalLoad.call(this, request, parent, ...args);
};
delete require.cache[repairPath];
let repairReferencesFromCatalog;
try { ({ repairReferencesFromCatalog } = require(repairPath)); }
finally { Module._load = originalLoad; delete require.cache[repairPath]; }

const KOHA_TOOL_LINE =
  "1. Title: Concepts of Database Management | Year: 2021 | Citation: Pratt. 2021. Concepts of Database Management. Cengage. | SOURCE: KOHA_CSPC_LIBRARY | URL: https://lib.local/biblionumber=777 | RefId: K777";
const ADDITIONAL_KOHA_LINES = Array.from({ length: 9 }, (_, index) => `${index + 2}. Title: Database Systems Volume ${index + 1} | Year: 2021 | Citation: Author ${index + 1}. 2021. Database Systems Volume ${index + 1}. Press. | SOURCE: KOHA_CSPC_LIBRARY | URL: https://lib.local/biblionumber=${800 + index} | RefId: K${800 + index}`);

const entryByName = new Map([["suggested_references", {}]]);
test("preferred grounded citation gets a remaining slot without exceeding campus minimum", () => {
  const { limitCatalogCitations } = require(repairPath);
  const entries = Array.from({ length: 12 }, (_, i) => ({ title: `Book ${i}`, link: `https://lib.local/?biblionumber=${100 + i}`, isKoha: true }));
  const lines = entries.map(entry => `Author. 2024. ${entry.title}. ${entry.link}`);
  const result = limitCatalogCitations(lines, entries, 11, KOHA_MIN_CITES, new Set(["b:111"]));
  assert.equal(result.length, 11);
  assert.ok(result.includes(lines[11]));
  assert.ok(!result.includes(lines[10]));
  assert.deepEqual(limitCatalogCitations(lines.slice(0, 10), entries, 10, KOHA_MIN_CITES, new Set(["b:111"])), lines.slice(0, 10));
  const full = limitCatalogCitations(lines, entries, 10, KOHA_MIN_CITES, new Set(["b:111"]));
  assert.equal(full.length, 10);
  assert.ok(full.includes(lines[11]));
  assert.ok(!full.includes(lines[9]));
  const duplicate = { ...entries[0], link: "https://lib.local/?biblionumber=999" };
  const duplicateLine = `Author. 2024. ${duplicate.title}. ${duplicate.link}`;
  const withDuplicate = [lines[0], duplicateLine, ...lines.slice(1, 10)];
  const preferredDuplicate = new Set(["b:100", "b:999"]);
  const preserved = limitCatalogCitations(withDuplicate, [...entries, duplicate], 11, KOHA_MIN_CITES, preferredDuplicate);
  assert.equal(preserved.length, 11);
  assert.ok(preserved.includes(lines[0]) && preserved.includes(duplicateLine));
  const capped = limitCatalogCitations(withDuplicate, [...entries, duplicate], KOHA_MIN_CITES, KOHA_MIN_CITES, preferredDuplicate);
  assert.equal(capped.length, KOHA_MIN_CITES);
  assert.ok(capped.includes(lines[0]) && !capped.includes(duplicateLine), "the cap preserves one identifier for the preferred book");
});
const chunk = { keys: ["suggested_references"], name: "references" };
const subject = { title: "Information Technology", code: "IT301", description: "database design and systems" };

test("coordinated reference repair normalizes known entries without independent topic discovery or quota backfill", async () => {
  const discoveryCalls = [];
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async books => books };
    if (parent?.filename === repairPath && request === "../../book-lookup") return {
      searchChunks: async query => { discoveryCalls.push(query); return []; },
      embedOne: async () => { discoveryCalls.push("embedding"); return []; },
      findBooksByVectorSimilarity: async () => { discoveryCalls.push("backfill"); return []; },
    };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async () => [], book: { findMany: async () => [] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const result = { suggested_references: "Pratt. 2021. Concepts of Database Management. Cengage. https://lib.local/biblionumber=777" };
  await repair(chunk, result, [KOHA_TOOL_LINE], ["Database management"], [{ text: "Database management" }], subject, entryByName, { deferDiscovery: true });
  assert.deepEqual(discoveryCalls, []);
  assert.match(result.suggested_references, /Concepts of Database Management/);
});

test("a full bibliography can replace an unpreferred book with a retrieved topic candidate", async () => {
  const topicBook = { id: "word", title: "Keyboarding and document processing", authors: [], sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://lib.local/?biblionumber=31046"] };
  const books = Array.from({ length: 15 }, (_, index) => ({ id: `existing-${index}`, title: `Computing title ${String.fromCharCode(65 + index)}`, authors: [], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [`https://lib.local/?biblionumber=${5000 + index}`] }));
  const toolLines = books.map((book, index) => `${index + 1}. Title: ${book.title} | Year: 2024 | Citation: Author. 2024. ${book.title}. ${book.sourceUrls[0]} | SOURCE: KOHA_CSPC_LIBRARY | URL: ${book.sourceUrls[0]}`);
  const bibliography = books.map(book => `Author. 2024. ${book.title}. ${book.sourceUrls[0]}`).join("\n");
  let allowTopicBook = true;
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async candidates => candidates.filter(candidate => allowTopicBook || candidate.title !== topicBook.title) };
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async (_topic, options) => { options.onStatus?.({ vectorFailed: false, keywordFailed: false }); return [{ bookId: topicBook.id, bookTitle: topicBook.title }]; }, embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async () => [], book: { findMany: async ({ where }) => [topicBook, ...books].filter(book => where.id.in.includes(book.id)) } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const result = { suggested_references: bibliography };
  await repair(chunk, result, toolLines, ["Word processing"], null, subject, entryByName, { preferredBookIds: [books[14].id] });
  assert.match(result.suggested_references, /biblionumber=31046/);
  assert.match(result.suggested_references, /biblionumber=5014/);
  assert.equal((result.suggested_references.match(/biblionumber=/g) ?? []).length, 15);
  allowTopicBook = false;
  const rejected = { suggested_references: bibliography };
  await repair(chunk, rejected, toolLines, ["Word processing"], null, subject, entryByName, { preferredBookIds: [books[14].id] });
  assert.doesNotMatch(rejected.suggested_references, /biblionumber=31046/);
});

test("preferred citations outside the lookup pool remain subject and topic gated", async () => {
  const preferred = { id: "preferred", title: "Supported computing book", publisher: "Press", publishYear: 2022, authors: [], sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://lib.local/?biblionumber=999"] };
  let isRelevant = true;
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async books => books.filter(book => isRelevant || book.title !== preferred.title) };
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async () => [{ bookTitle: preferred.title }, { bookTitle: "Concepts of Database Management" }, ...Array.from({ length: 9 }, (_, i) => ({ bookTitle: `Database Systems Volume ${i + 1}` }))], embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async () => [], book: { findMany: async () => [preferred] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const bibliography = "Author. 2022. Supported computing book. https://lib.local/?biblionumber=999";
  const run = async (value, diagnostics = []) => {
    const result = { suggested_references: value };
    await repair(chunk, result, [KOHA_TOOL_LINE, ...ADDITIONAL_KOHA_LINES], [], [{ text: "computing", rowType: null }], subject, entryByName, { preferredBookIds: ["preferred"], diagnostics });
    return result.suggested_references;
  };
  const accepted = [];
  assert.match(await run(bibliography, accepted), /biblionumber=999/);
  assert.deepEqual(accepted, [{ bookId: "preferred", inLookup: false, inBibliography: true, subjectEligibility: "eligible", topicRetrieval: "matched" }]);
  const missing = [];
  assert.doesNotMatch(await run("Author. 2022. Another book. https://lib.local/?biblionumber=998", missing), /biblionumber=999/);
  assert.equal(missing[0].inBibliography, false);
  isRelevant = false;
  const excluded = [];
  assert.doesNotMatch(await run(bibliography, excluded), /biblionumber=999/);
  assert.equal(excluded[0].subjectEligibility, "excluded");
});

test("preferred DOI citations are preserved only when already listed in References", async () => {
  const preferred = { id: "preferred-doi", title: "Supported computing book", publisher: "Press", publishYear: 2022, authors: [], sourceTags: ["OPEN_ALEX"], sourceUrls: ["https://doi.org/10.1234/compute"] };
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async books => books };
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async () => [{ bookTitle: preferred.title }, { bookTitle: "Concepts of Database Management" }, ...Array.from({ length: 9 }, (_, i) => ({ bookTitle: `Database Systems Volume ${i + 1}` }))], embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async () => [], book: { findMany: async () => [preferred] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const run = async bibliography => {
    const result = { suggested_references: bibliography };
    const diagnostics = [];
    await repair(chunk, result, [KOHA_TOOL_LINE, ...ADDITIONAL_KOHA_LINES], [], [{ text: "computing" }], subject, new Map([["suggested_references", { resourceContent: "mixed" }]]), { preferredBookIds: [preferred.id], diagnostics });
    return { text: result.suggested_references, diagnostics };
  };
  const listed = await run('<h4>References</h4><ul><li>Author. 2022. Supported computing book. <a href="https://doi.org/10.1234/compute">DOI</a></li></ul>');
  assert.match(listed.text, /10\.1234\/compute/);
  assert.equal(listed.diagnostics[0].inBibliography, true);
  const toolsOnly = await run('<h4>Tools</h4><ul><li>https://doi.org/10.1234/compute</li></ul><h4>References</h4><ul><li>Author. 2021. Concepts of Database Management. https://lib.local/biblionumber=777</li></ul>');
  assert.equal(toolsOnly.diagnostics[0].inBibliography, false);
  assert.doesNotMatch(toolsOnly.text, /10\.1234\/compute/);
});

test("paragraph References preserve a preferred catalog identifier but not an identifier from Tools", async () => {
  const preferred = { id: "memory", title: "Computer memory system", publisher: "Press", publishYear: 2021, authors: [], sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://lib.local/?biblionumber=32888"] };
  let eligible = true;
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async books => books.filter(book => eligible || book.title !== preferred.title) };
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async () => [{ bookTitle: preferred.title }, { bookTitle: "Concepts of Database Management" }, ...Array.from({ length: 9 }, (_, i) => ({ bookTitle: `Database Systems Volume ${i + 1}` }))], embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async () => [], book: { findMany: async () => [preferred] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const run = async bibliography => { const result = { suggested_references: bibliography }; await repair(chunk, result, [KOHA_TOOL_LINE, ...ADDITIONAL_KOHA_LINES], [], [{ text: "computing" }], subject, new Map([["suggested_references", { resourceContent: "mixed" }]]), { preferredBookIds: [preferred.id] }); return result.suggested_references; };
  const entry = 'Author. 2021. Computer memory system. <a href="https://lib.local/?biblionumber=32888">Catalog</a>';
  assert.match(await run(`<h4>References</h4><p>${entry}</p>`), /biblionumber=32888/);
  assert.match(await run(`<p>${entry}</p>`), /biblionumber=32888/);
  assert.doesNotMatch(await run(`<h4>Tools</h4><p>${entry}</p><h4>References</h4><p>Author. 2021. Concepts of Database Management. https://lib.local/biblionumber=777</p>`), /biblionumber=32888/);
  eligible = false;
  assert.doesNotMatch(await run(`<h4>References</h4><p>${entry}</p>`), /biblionumber=32888/);
});

test("an eligible preferred exact identifier wins over an earlier same-title variant", async () => {
  const preferred = { id: "preferred", title: "Supported computing book", publisher: "Press", publishYear: 2022, authors: [], sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://lib.local/?biblionumber=999"] };
  let eligible = true;
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async books => books.filter(book => eligible || book.title !== preferred.title) };
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async () => [{ bookTitle: preferred.title }, { bookTitle: "Concepts of Database Management" }, ...Array.from({ length: 9 }, (_, i) => ({ bookTitle: `Database Systems Volume ${i + 1}` }))], embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async () => [], book: { findMany: async () => [preferred] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const variant = "2. Title: Supported computing book | Year: 2021 | Citation: Author. 2021. Supported computing book. https://lib.local/?biblionumber=998 | SOURCE: KOHA_CSPC_LIBRARY | URL: https://lib.local/?biblionumber=998";
  const bibliography = '<h4>References</h4><ul><li>Author. 2021. Supported computing book. https://lib.local/?biblionumber=998</li><li>Author. 2022. Supported computing book. https://lib.local/?biblionumber=999</li></ul>';
  const run = async () => {
    const result = { suggested_references: bibliography };
    await repair(chunk, result, [KOHA_TOOL_LINE, ...ADDITIONAL_KOHA_LINES, variant], [], [{ text: "computing" }], subject, new Map([["suggested_references", { resourceContent: "references" }]]), { preferredBookIds: [preferred.id] });
    return result.suggested_references;
  };
  const accepted = await run();
  assert.match(accepted, /biblionumber=999/);
  assert.doesNotMatch(accepted, /biblionumber=998/);
  eligible = false;
  const rejected = await run();
  assert.doesNotMatch(rejected, /biblionumber=999/);
});

test("repair prefers the exact previously supported identifier of a multi-identifier book", async () => {
  const preferred = { id: "network", title: "Data communication and computer networks", publisher: "Press", publishYear: 2022, authors: [], sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://lib.local/?biblionumber=30796", "https://lib.local/?biblionumber=27963"] };
  let eligible = true;
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async books => books.filter(book => eligible || book.title !== preferred.title) };
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async () => [{ bookTitle: preferred.title }, { bookTitle: "Concepts of Database Management" }, ...Array.from({ length: 9 }, (_, i) => ({ bookTitle: `Database Systems Volume ${i + 1}` }))], embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async () => [], book: { findMany: async () => [preferred] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const first = 'Author. 2022. Data communication and computer networks. https://lib.local/?biblionumber=30796';
  const second = 'Author. 2022. Data communication and computer networks. https://lib.local/?biblionumber=27963';
  const firstLookup = '2. Title: Data communication and computer networks | Year: 2022 | Citation: Author. 2022. Data communication and computer networks. https://lib.local/?biblionumber=30796 | SOURCE: KOHA_CSPC_LIBRARY | URL: https://lib.local/?biblionumber=30796';
  const run = async bibliography => { const result = { suggested_references: bibliography }; await repair(chunk, result, [KOHA_TOOL_LINE, ...ADDITIONAL_KOHA_LINES, firstLookup], [], [{ text: "computing" }], subject, entryByName, { preferredBookIds: [preferred.id], preferredCitationIds: ["b:27963"] }); return result.suggested_references; };
  const result = await run(`${first}\n${second}`);
  assert.match(result, /biblionumber=27963/);
  assert.doesNotMatch(result, /biblionumber=30796/);
  assert.doesNotMatch(await run(first), /biblionumber=27963/);
  eligible = false;
  assert.doesNotMatch(await run(`${first}\n${second}`), /biblionumber=27963/);
});

test("list-item anchor identifiers survive repair and do not resolve by a competing title", async () => {
  const preferred = { id: "network", title: "Data communication and computer networks", publisher: "Press", publishYear: 2022, authors: [], sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://lib.local/?biblionumber=27963"] };
  let eligible = true;
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async books => books.filter(book => eligible || book.title !== preferred.title) };
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async () => [{ bookTitle: preferred.title }, { bookTitle: "Concepts of Database Management" }, ...Array.from({ length: 9 }, (_, i) => ({ bookTitle: `Database Systems Volume ${i + 1}` }))], embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async () => [], book: { findMany: async () => [preferred] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const other = '2. Title: Data communication and computer networks | Year: 2021 | Citation: Author. 2021. Data communication and computer networks. https://lib.local/?biblionumber=30796 | SOURCE: KOHA_CSPC_LIBRARY | URL: https://lib.local/?biblionumber=30796';
  const entry = 'Author. 2022. Data communication and computer networks. <a href="https://lib.local/?biblionumber=27963">Catalog</a>';
  const run = async bibliography => { const result = { suggested_references: bibliography }; await repair(chunk, result, [KOHA_TOOL_LINE, ...ADDITIONAL_KOHA_LINES, other], [], [{ text: "computing" }], subject, new Map([["suggested_references", { resourceContent: "mixed" }]]), { preferredBookIds: [preferred.id], preferredCitationIds: ["b:27963"] }); return result.suggested_references; };
  const listed = await run(`<h4>References</h4><ul><li>${entry}</li></ul>`);
  assert.match(listed, /biblionumber=27963/);
  assert.doesNotMatch(listed, /biblionumber=30796/);
  const toolsOnly = await run(`<h4>Tools</h4><ul><li>${entry}</li></ul><h4>References</h4><ul><li>Author. 2021. Concepts of Database Management. https://lib.local/biblionumber=777</li></ul>`);
  assert.doesNotMatch(toolsOnly, /biblionumber=27963/);
  eligible = false;
  assert.doesNotMatch(await run(`<h4>References</h4><ul><li>${entry}</li></ul>`), /biblionumber=27963/);
});

test("repair preserves two listed preferred identifiers for the same book", async () => {
  const book = { id: "network", title: "Data communication and computer networks", publisher: "Press", publishYear: 2022, authors: [], sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://lib.local/?biblionumber=30796", "https://lib.local/?biblionumber=27963"] };
  let eligible = true;
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async books => books.filter(candidate => eligible || candidate.title !== book.title) };
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async () => [{ bookTitle: book.title }, { bookTitle: "Concepts of Database Management" }, ...Array.from({ length: 9 }, (_, i) => ({ bookTitle: `Database Systems Volume ${i + 1}` }))], embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async () => [], book: { findMany: async () => [book] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const first = "Author. 2022. Data communication and computer networks. https://lib.local/?biblionumber=30796";
  const second = "Author. 2022. Data communication and computer networks. https://lib.local/?biblionumber=27963";
  const run = async bibliography => { const result = { suggested_references: bibliography }; await repair(chunk, result, [KOHA_TOOL_LINE, ...ADDITIONAL_KOHA_LINES], [], [{ text: "computing" }], subject, entryByName, { preferredBookIds: [book.id], preferredCitationIds: ["b:30796", "b:27963"] }); return result.suggested_references; };
  const result = await run(`${first}\n${second}`);
  assert.match(result, /biblionumber=30796/);
  assert.match(result, /biblionumber=27963/);
  assert.doesNotMatch(await run(first), /biblionumber=27963/);
  eligible = false;
  const rejected = await run(`${first}\n${second}`);
  assert.doesNotMatch(rejected, /biblionumber=30796|biblionumber=27963/);
});

test("fused tool citations cannot bypass grounding or course eligibility", async () => {
  const unrelated = "11. Title: Crop Disease Detection Manual | Year: 2022 | Citation: Author. 2022. Crop Disease Detection Manual. https://lib.local/?biblionumber=22222 | SOURCE: KOHA_CSPC_LIBRARY | URL: https://lib.local/?biblionumber=22222";
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async books => books.filter(book => book.title !== "Crop Disease Detection Manual") };
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async () => [{ bookTitle: "Crop Disease Detection Manual" }, { bookTitle: "Concepts of Database Management" }, ...Array.from({ length: 9 }, (_, i) => ({ bookTitle: `Database Systems Volume ${i + 1}` }))], embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async () => [], book: { findMany: async () => [] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const tool = "Approved campus learning application for classroom activities";
  const variable = new Map([["suggested_references", { resourceContent: "mixed", exampleContent: tool }]]);
  for (const [id, templateMatch] of [["22222", true], ["22222", false], ["33333", true], ["33333", false]]) {
    const prefix = templateMatch ? tool : "Online classroom application for students";
    const result = { suggested_references: `<h4>Tools</h4><ul><li>${prefix} Author. 2022. Crop Disease Detection Manual. https://lib.local/?biblionumber=${id}</li></ul><h4>References</h4><ul><li>Author. 2021. Concepts of Database Management. https://lib.local/?biblionumber=777</li></ul>` };
    await repair(chunk, result, [KOHA_TOOL_LINE, ...ADDITIONAL_KOHA_LINES, unrelated], [], [{ text: "computing" }], subject, variable);
    assert.doesNotMatch(result.suggested_references, new RegExp(`biblionumber=${id}`));
    assert.match(result.suggested_references, /References/);
    if (templateMatch) assert.match(result.suggested_references, /Approved campus learning application/);
  }
  const allowedId = "88888";
  const allowed = `11. Title: Computing Systems Fundamentals | Year: 2022 | Citation: Author. 2022. Computing Systems Fundamentals. https://lib.local/?biblionumber=${allowedId} | SOURCE: KOHA_CSPC_LIBRARY | URL: https://lib.local/?biblionumber=${allowedId}`;
  const allowedResult = { suggested_references: `<h4>Tools</h4><ul><li>${tool} Author. 2022. Computing Systems Fundamentals. https://lib.local/?biblionumber=${allowedId}</li></ul><h4>References</h4><ul><li>Author. 2021. Concepts of Database Management. https://lib.local/?biblionumber=777</li></ul>` };
  await repair(chunk, allowedResult, [KOHA_TOOL_LINE, ...ADDITIONAL_KOHA_LINES, allowed], [], null, subject, variable);
  assert.match(allowedResult.suggested_references, /biblionumber=88888/);
});

test("parseCatalogEntries parses numbered KOHA tool lines", () => {
  const entries = parseCatalogEntries([KOHA_TOOL_LINE]);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].title, "Concepts of Database Management");
  assert.equal(entries[0].year, 2021);
  assert.equal(entries[0].isKoha, true);
  assert.equal(entries[0].refId, "K777");
});

test("resolveRefIdSelection replaces known RefIds and drops unknown ones", () => {
  const entries = parseCatalogEntries([KOHA_TOOL_LINE]);
  const html = '<ul><li>[RefId:K777]</li><li>[RefId:K999]</li></ul>';
  const out = resolveRefIdSelection(html, entries);
  assert.ok(out.includes("Concepts of Database Management"), "known RefId resolved to citation");
  assert.ok(!out.includes("K999"), "unknown RefId dropped");
  assert.ok(!/\[RefId:/.test(out), "no selection bullets remain");
});

test("resolveRefIdSelection returns null when no selection bullets exist", () => {
  const entries = parseCatalogEntries([KOHA_TOOL_LINE]);
  assert.equal(resolveRefIdSelection("<ul><li>plain bullet</li></ul>", entries), null);
});

test("fail-closed: fabricated-only references with zero catalog entries are cleared", async () => {
  const result = { suggested_references: "Fake Book. Ghost. 2030. FakePress.\nAnother Fake. Phantom. 2031." };
  const r = await repairReferencesFromCatalog(chunk, result, [], [], [], subject, new Map(entryByName));
  assert.ok(r && r.cleared === true, "repair reports cleared");
  assert.equal(result.suggested_references, "");
});

test("grounded lines kept, fabrications dropped, metadata normalized to catalog citation", async () => {
  const result = {
    suggested_references:
      "Totally Fabricated Book. Ghost Author. 2030. Fake Press.\nPratt. 2020. Concepts of Database Management. Cengage.",
  };
  const r = await repairReferencesFromCatalog(chunk, result, [KOHA_TOOL_LINE, ...ADDITIONAL_KOHA_LINES], [], [], subject, new Map(entryByName));
  const out = String(result.suggested_references);
  assert.ok(!/Fabricated/i.test(out), "fabrication removed");
  assert.ok(out.includes("Pratt"), "grounded line kept");
  assert.ok(r === null || (r && r.kept >= 0), "repair completes");
});

test("repair fails closed when available catalog entries cannot meet the campus minimum", async () => {
  const result = { suggested_references: "Totally Fabricated Book. Ghost Author. 2030. Fake Press." };
  await assert.rejects(repairReferencesFromCatalog(chunk, result, [KOHA_TOOL_LINE], [], [], subject, new Map(entryByName)), { reasonCode: "REFERENCE_MINIMUM_NOT_MET" });
});

test("six campus citations plus supplementary entries pass repair and verification; five campus citations still fail", async () => {
  const makeBook = (index, sourceTags) => ({
    id: `book-${index}`,
    title: `Computing Systems Volume ${index}`,
    publisher: "Campus Press",
    publishYear: 2025,
    authors: [{ name: `Author ${index}` }],
    sourceTags,
    sourceUrls: sourceTags[0] === "CSPC_LIBRARY"
      ? [`https://library.example/?biblionumber=${100 + index}`]
      : [],
    rawData: sourceTags[0] === "CSPC_LIBRARY" ? {} : { doi: `10.1234/computing-${index}` },
  });
  const bibliography = campusCount => {
    const books = [
      ...Array.from({ length: campusCount }, (_, index) => makeBook(index, ["CSPC_LIBRARY"])),
      ...Array.from({ length: SUPP_MAX_CITES }, (_, index) => makeBook(campusCount + index, ["OPEN_ALEX"])),
    ];
    const tools = formatCatalogBooks(books);
    return { tools, text: parseCatalogEntries([tools]).map(entry => entry.citation).join("\n") };
  };

  const accepted = bibliography(KOHA_MIN_CITES);
  const acceptedResult = { suggested_references: accepted.text };
  await repairReferencesFromCatalog(chunk, acceptedResult, [accepted.tools], [], null, subject, new Map(entryByName));
  assert.equal((acceptedResult.suggested_references.match(/biblionumber=/g) ?? []).length, KOHA_MIN_CITES);
  assert.equal(await verifyReferencesCoverage(chunk, acceptedResult, { seedTopics: null, toolTexts: [accepted.tools] }), "");

  const rejected = bibliography(KOHA_MIN_CITES - 1);
  const rejectedResult = { suggested_references: rejected.text };
  await assert.rejects(repairReferencesFromCatalog(chunk, rejectedResult, [rejected.tools], [], null, subject, new Map(entryByName)),
    error => error.reasonCode === "REFERENCE_MINIMUM_NOT_MET" && /at least 6 are required/.test(error.message));
  assert.equal(rejectedResult.suggested_references, rejected.text, "a refused repair leaves the saved bibliography unchanged");
  assert.match(await verifyReferencesCoverage(chunk, rejectedResult, { seedTopics: null, toolTexts: [rejected.tools] }),
    /at least 6 from CSPC_LIBRARY/);
});

test("explicit conflicting identifiers cannot ground a same-title citation", () => {
  const { limitCatalogCitations } = require("../src/modules/ai/references/reference-repair");
  const entries = [{ title: "Computer Architecture And Organization", link: "https://library.test/?biblionumber=26334", isKoha: true }];
  const line = "Author. 2023. Computer Architecture And Organization. https://doi.org/10.59646/cloudsecu/029";
  assert.throws(() => limitCatalogCitations([line], entries, 1, 1), { reasonCode: "REFERENCE_MINIMUM_NOT_MET" });
});

test("repair supplies metadata only for exact identifiers with consistent records", async () => {
  const observed = [];
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async books => { observed.push(...books); return books; } };
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async () => [], embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async () => [
      { title: "Same title", subtitle: "correct", description: "exact metadata", sourceUrls: ["https://lib.local/?biblionumber=777"] },
      { title: "Same title", subtitle: "wrong", description: "other metadata", sourceUrls: ["https://lib.local/?biblionumber=999"] },
      { title: "Duplicate", description: "ambiguous one", sourceUrls: ["https://lib.local/?biblionumber=800"] },
      { title: "Duplicate", description: "ambiguous two", sourceUrls: ["https://other.local/?biblionumber=800"] },
      { title: "Database Systems Volume 2 /", description: "shared\nmetadata", isbn13: "9780123456789", sourceUrls: ["https://lib.local/?biblionumber=801"] },
      { title: "Database Systems Volume 2", description: "shared metadata", isbn13: null, sourceUrls: ["https://lib.local/?biblionumber=801"] },
      { title: "Database Systems Volume 3", description: "same", isbn13: "9780123456789", sourceUrls: ["https://lib.local/?biblionumber=802"] },
      { title: "Database Systems Volume 3", description: "same", isbn13: "9780000000000", sourceUrls: ["https://lib.local/?biblionumber=802"] },
      { title: "Database Systems Volume 4", description: "Shared complete paragraph.\nOnly first.", sourceUrls: ["https://lib.local/?biblionumber=803"] },
      { title: "Database Systems Volume 4 /", description: "Shared complete paragraph.\nOnly second.", sourceUrls: ["https://lib.local/?biblionumber=803"] },
      { title: "Database Systems Volume 5", description: "Shared paragraph.\nFirst.", isbn13: "9780123456789", sourceUrls: ["https://lib.local/?biblionumber=804"] },
      { title: "Database Systems Volume 5", description: "Shared paragraph.\nSecond.", isbn13: "9780000000000", sourceUrls: ["https://lib.local/?biblionumber=804"] },
    ] } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  await repair(chunk, { suggested_references: "" }, [KOHA_TOOL_LINE, ...ADDITIONAL_KOHA_LINES], [], [], subject, entryByName);
  assert.equal(observed.find(book => book.title === "Concepts of Database Management").description, "exact metadata");
  assert.equal(observed.find(book => book.title === "Database Systems Volume 1").description, null);
  assert.equal(observed.find(book => book.title === "Database Systems Volume 2").description, "shared\nmetadata");
  assert.equal(observed.find(book => book.title === "Database Systems Volume 3").description, null);
  assert.equal(observed.find(book => book.title === "Database Systems Volume 4").description, "Shared complete paragraph.");
  assert.equal(observed.find(book => book.title === "Database Systems Volume 5").description, null);
  assert.ok(!observed.some(book => book.description === "other metadata" || /ambiguous/.test(book.description ?? "")));
});

test("mixed-section tools do not consume repair capacity and restored books survive the limit", async () => {
  const dbPath = require.resolve("../src/shared/lib/db");
  const queries = [];
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async books => books };
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async (topic, options) => { queries.push(topic); return topic === "Central processing unit architecture" && options.sourceTag === "CSPC_LIBRARY" ? [{ bookId: "kept", bookTitle: "Concepts of Database Management" }, { bookId: "cpu", bookTitle: "Computer systems and architecture" }] : []; }, embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && require.resolve(request, { paths: [require("node:path").dirname(repairPath)] }) === dbPath) return { prisma: { book: { findMany: async () => [{ id: "kept", title: "Concepts of Database Management", publishYear: 2021, publisher: "Press", authors: [], sourceUrls: ["https://lib.local/biblionumber=777"] }, { id: "cpu", title: "Computer systems and architecture", publishYear: 2022, publisher: "Press", authors: [], sourceUrls: ["https://lib.local/?biblionumber=28074"] }] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const tools = [KOHA_TOOL_LINE, ...ADDITIONAL_KOHA_LINES];
  const entries = parseCatalogEntries(tools);
  const result = { refs: `<h4>Tools</h4><ul>${Array.from({ length: 12 }, (_, i) => `<li>Tool ${i}</li>`).join("")}</ul><h4>References</h4><ul>${entries.map(entry => `<li>${entry.citation}</li>`).join("")}</ul>` };
  await repair({ keys: ["refs"] }, result, tools, ["Central processing unit architecture"], [{ text: "<p>Hardware</p><ul><li>Central processing unit architecture</li><li>Memory</li></ul>" }, { text: "CARE Week", rowType: "care_week" }], null, new Map([["refs", { resourceContent: "mixed" }]]));
  assert.match(result.refs, /biblionumber=28074/);
  assert.match(result.refs, /Tool 0/);
  assert.ok(queries.includes("Memory"));
  assert.ok(!queries.some(query => /<li>|CARE Week/.test(query)));
});

test("repair reuses only complete matching campus searches within an invocation", async () => {
  const queries = [];
  let failCampus = false;
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async books => books };
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async (topic, options) => { queries.push({ topic, campus: Boolean(options.sourceTag) }); options.onStatus?.({ vectorFailed: failCampus, keywordFailed: false }); return []; }, embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async () => [], book: { findMany: async () => [] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const run = () => repair(chunk, { suggested_references: "" }, [KOHA_TOOL_LINE, ...ADDITIONAL_KOHA_LINES], ["Memory hierarchy"], [{ text: "Memory hierarchy" }], null, entryByName);
  await run();
  assert.equal(queries.filter(q => q.campus && q.topic === "Memory hierarchy").length, 1);
  assert.equal(queries.filter(q => !q.campus && q.topic === "Memory hierarchy").length, 1);
  queries.length = 0;
  failCampus = true;
  await run();
  assert.equal(queries.filter(q => q.campus && q.topic === "Memory hierarchy").length, 2);
});

test("plan topic searches refill free slots without exceeding four topics", async () => {
  const started = [];
  let releaseSlow;
  let fifthStarted;
  const fifth = new Promise(resolve => { fifthStarted = resolve; });
  const slow = new Promise(resolve => { releaseSlow = resolve; });
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async books => books };
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async (topic, options) => { if (!options.sourceTag) { started.push(topic); if (started.length === 5) fifthStarted(); if (topic === "Topic alpha") await slow; } return []; }, embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async () => [], book: { findMany: async () => [] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const work = repair(chunk, { suggested_references: "" }, [KOHA_TOOL_LINE], [], ["Topic alpha", "Topic beta", "Topic gamma", "Topic delta", "Topic epsilon"], null, entryByName);
  try {
    await Promise.race([fifth, new Promise((_, reject) => setTimeout(() => reject(new Error("fifth topic blocked")), 1000))]);
    assert.equal(started.length, 5);
  } finally { releaseSlow(); await work; }
});

test("repeated chunks retain the book's best retrieval rank", async () => {
  const dbPath = require.resolve("../src/shared/lib/db");
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && require.resolve(request, { paths: [require("node:path").dirname(repairPath)] }) === dbPath) return { prisma: { book: { findMany: async () => [{ id: "b" }, { id: "a" }] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  try {
    delete require.cache[repairPath];
    const { fetchBooksInIdsOrder } = require(repairPath);
    assert.deepEqual((await fetchBooksInIdsOrder(["a", "b", "a"])).map(book => book.id), ["a", "b"]);
  } finally { Module._load = originalLoad; delete require.cache[repairPath]; }
});

test("overlapping topic results retain a distinct candidate for each topic", async () => {
  const books = [
    { id: "shared", title: "Shared computing fundamentals", authors: [], sourceUrls: ["https://lib.local/?biblionumber=101"], publishYear: 2024 },
    { id: "alternate", title: "Computer security essentials", authors: [], sourceUrls: ["https://lib.local/?biblionumber=102"], publishYear: 2024 },
  ];
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async topic => topic === "Security threats" ? [{ bookId: "shared", bookTitle: books[0].title }, { bookId: "alternate", bookTitle: books[1].title }] : [{ bookId: "shared", bookTitle: books[0].title }], embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { book: { findMany: async ({ where }) => books.filter(book => where.id.in.includes(book.id)) } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const result = { suggested_references: "" };
  await repair(chunk, result, [], ["Computing basics", "Security threats"], null, null, entryByName);
  assert.match(result.suggested_references, /biblionumber=101/);
  assert.match(result.suggested_references, /biblionumber=102/);
});

test("comma-separated topic repair considers campus catalog descriptions", async () => {
  const book = { id: "numbers", title: "Number systems fundamentals", authors: [], sourceUrls: ["https://lib.local/?biblionumber=654"], publishYear: 2024 };
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async books => books };
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async (_topic, options) => { options.onStatus?.({ vectorFailed: false, keywordFailed: false }); return []; }, embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async () => [{ id: book.id, title: book.title }], book: { findMany: async ({ where }) => where.id.in.includes(book.id) ? [book] : [] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const result = { suggested_references: "" };
  await repair(chunk, result, [KOHA_TOOL_LINE], ["Binary, decimal, hexadecimal systems"], [{ text: "Binary, decimal, hexadecimal systems" }], null, entryByName);
  assert.match(result.suggested_references, /biblionumber=654/);
});

test("repair discovers an exact keyword in campus descriptions when the complete topic misses", async () => {
  const book = { id: "flow", title: "Introduction to computing", authors: [], sourceUrls: ["https://lib.local/?biblionumber=655"], publishYear: 2024 };
  const queries = [];
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async (_topic, options) => { options.onStatus?.({ vectorFailed: false, keywordFailed: false }); return []; }, embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async query => { queries.push(query.values); return queries.length === 1 ? [] : [{ id: book.id, title: book.title }]; }, book: { findMany: async ({ where }) => where.id.in.includes(book.id) ? [book] : [] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const result = { suggested_references: "" };
  await repair(chunk, result, [KOHA_TOOL_LINE], ["Flowchart creation and interpretation"], [{ text: "Flowchart creation and interpretation" }], null, entryByName);
  assert.ok(queries.some(values => values?.includes("Flowchart")));
  assert.match(result.suggested_references, /biblionumber=655/);
});

test("repair still discovers contextual descriptions when the exact description query fails", async () => {
  const book = { id: "formats", title: "Digital library preservation strategies", authors: [], sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://lib.local/?biblionumber=27200"], publishYear: 2024 };
  let eligible = true;
  const queries = [];
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async candidates => candidates.filter(candidate => eligible || candidate.title !== book.title) };
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async (_topic, options) => { options.onStatus?.({ vectorFailed: false, keywordFailed: false }); return [{ bookTitle: "Concepts of Database Management" }, ...Array.from({ length: 9 }, (_, i) => ({ bookTitle: `Database Systems Volume ${i + 1}` }))]; }, embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async query => { queries.push(query.values); if (query.values?.includes("File formats")) throw new Error("exact query failed"); return query.values?.includes("Data Representation and Storage formats") ? [book] : []; }, book: { findMany: async ({ where }) => where.id.in.includes(book.id) ? [book] : [] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const plan = [{ text: "<p>Data Representation and Storage</p><ul><li>File formats</li></ul>" }];
  const accepted = { suggested_references: "" };
  await repair(chunk, accepted, [KOHA_TOOL_LINE, ...ADDITIONAL_KOHA_LINES], ["File formats"], plan, subject, entryByName);
  assert.ok(queries.some(values => values?.includes("Data Representation and Storage formats")));
  assert.match(accepted.suggested_references, /biblionumber=27200/);
  eligible = false;
  const rejected = { suggested_references: "" };
  await repair(chunk, rejected, [KOHA_TOOL_LINE, ...ADDITIONAL_KOHA_LINES], ["File formats"], plan, subject, entryByName);
  assert.doesNotMatch(rejected.suggested_references, /biblionumber=27200/);
});

test("repair retries slash-separated terms before broad keyword search", async () => {
  const book = { id: "io", title: "Computer systems architecture", authors: [], sourceUrls: ["https://lib.local/?biblionumber=656"], publishYear: 2024 };
  const queries = [];
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async (_topic, options) => { options.onStatus?.({ vectorFailed: false, keywordFailed: false }); return []; }, embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async query => { queries.push(query.values); return query.values?.includes("Input output devices") ? [{ id: book.id, title: book.title }] : []; }, book: { findMany: async ({ where }) => where.id.in.includes(book.id) ? [book] : [] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const result = { suggested_references: "" };
  await repair(chunk, result, [KOHA_TOOL_LINE], ["Input/output devices"], [{ text: "Input/output devices" }], null, entryByName);
  assert.ok(queries.some(values => values?.includes("Input output devices")));
  assert.match(result.suggested_references, /biblionumber=656/);
});

test("repair searches slash-normalized topics even when a contextual description matches", async () => {
  const book = { id: "io", title: "Computer systems architecture", authors: [], sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://lib.local/?biblionumber=28074"], publishYear: 2024 };
  const other = { id: "other", title: "Unrelated contextual title", authors: [], sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://lib.local/?biblionumber=999"], publishYear: 2024 };
  let eligible = true;
  const queries = [];
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async candidates => candidates.filter(item => item.title !== other.title && (eligible || item.title !== book.title)) };
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async (_topic, options) => { options.onStatus?.({ vectorFailed: false, keywordFailed: false }); return []; }, embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async query => { queries.push(query.values); return query.values?.includes("Input output devices") ? [book] : query.values?.includes("Computer Hardware Components output") ? [other] : []; }, book: { findMany: async ({ where }) => [book, other].filter(item => where.id.in.includes(item.id)) } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const plan = [{ text: "<p>Computer Hardware Components</p><ul><li>Input/output devices</li></ul>" }];
  const accepted = { suggested_references: "" };
  await repair(chunk, accepted, [KOHA_TOOL_LINE, ...ADDITIONAL_KOHA_LINES], ["Input/output devices"], plan, null, entryByName);
  assert.ok(queries.some(values => values?.includes("Input output devices")));
  assert.match(accepted.suggested_references, /biblionumber=28074/);
  eligible = false;
  const rejected = { suggested_references: "" };
  await assert.rejects(repair(chunk, rejected, [KOHA_TOOL_LINE], ["Input/output devices"], plan, subject, entryByName), error => error.reasonCode === "REFERENCE_MINIMUM_NOT_MET");
  assert.doesNotMatch(rejected.suggested_references, /biblionumber=28074/);
});

test("repair considers a relevant description beyond the first five records", async () => {
  const book = { id: "sixth", title: "Internet and web technologies", authors: [], sourceUrls: ["https://lib.local/?biblionumber=31032"], publishYear: 2024 };
  const limits = [];
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async (_topic, options) => { options.onStatus?.({ vectorFailed: false, keywordFailed: false }); return []; }, embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async query => { const limit = query.values?.at(-1); limits.push(limit); return limit >= 6 ? [{ id: book.id, title: book.title }] : []; }, book: { findMany: async ({ where }) => where.id.in.includes(book.id) ? [book] : [] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const result = { suggested_references: "" };
  await repair(chunk, result, [KOHA_TOOL_LINE], ["Internet protocols"], [{ text: "Internet protocols" }], null, entryByName);
  assert.ok(limits.includes(10));
  assert.match(result.suggested_references, /biblionumber=31032/);
});

test("repair finds a topic candidate using its weekly heading and distinctive keyword", async () => {
  const book = { id: "conversion", title: "Computer systems and networking technology", authors: [], sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://lib.local/?biblionumber=28069"], publishYear: 2024 };
  const queries = [];
  let eligible = true;
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async books => eligible ? books : books.filter(item => item.title !== book.title) };
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async (_topic, options) => { options.onStatus?.({ vectorFailed: false, keywordFailed: false }); return []; }, embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async query => { queries.push(query.values); return query.values?.includes("Number Systems and Conversions Conversion") ? [{ id: book.id, title: book.title }] : []; }, book: { findMany: async ({ where }) => where.id.in.includes(book.id) ? [book] : [] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const plan = [{ text: "<p>Number Systems and Conversions</p><ul><li>Conversion methods</li></ul>" }];
  const result = { suggested_references: "" };
  await repair(chunk, result, [KOHA_TOOL_LINE], ["Conversion methods"], plan, null, entryByName);
  assert.ok(queries.some(values => values?.includes("Number Systems and Conversions Conversion")));
  assert.match(result.suggested_references, /biblionumber=28069/);
  eligible = false;
  const rejected = { suggested_references: "" };
  await assert.rejects(repair(chunk, rejected, [KOHA_TOOL_LINE], ["Conversion methods"], plan, subject, entryByName), error => error.reasonCode === "REFERENCE_MINIMUM_NOT_MET");
  assert.doesNotMatch(rejected.suggested_references, /biblionumber=28069/);
});

test("catalog description discovery survives chunk retrieval failure without bypassing relevance", async () => {
  const book = { id: "flow", title: "Introduction to computing", authors: [], sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://lib.local/?biblionumber=655"], publishYear: 2024 };
  let eligible = true;
  let searches = 0;
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === repairPath && request === "./catalog-relevance") return { selectRelevantCatalogBooks: async books => eligible ? books : books.filter(item => item.title !== book.title) };
    if (parent?.filename === repairPath && request === "../../book-lookup") return { searchChunks: async () => { searches++; throw new Error("embedding unavailable"); }, embedOne: async () => [], findBooksByVectorSimilarity: async () => [] };
    if (parent?.filename === repairPath && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async () => [{ id: book.id, title: book.title }], book: { findMany: async ({ where }) => where.id.in.includes(book.id) ? [book] : [] } } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let repair;
  try { delete require.cache[repairPath]; ({ repairReferencesFromCatalog: repair } = require(repairPath)); }
  finally { Module._load = originalLoad; delete require.cache[repairPath]; }
  const run = async () => {
    const result = { suggested_references: "" };
    await repair(chunk, result, [KOHA_TOOL_LINE], ["Flowchart creation"], [{ text: "Flowchart creation" }], null, entryByName);
    return result.suggested_references;
  };
  assert.match(await run(), /biblionumber=655/);
  assert.ok(searches >= 3, "an unavailable chunk search must not be cached as complete");
  eligible = false;
  // Subject gating is exercised separately using a subject: no candidates may
  // be authorized by the metadata search alone.
  const result = { suggested_references: "" };
  await assert.rejects(repair(chunk, result, [KOHA_TOOL_LINE], ["Flowchart creation"], [{ text: "Flowchart creation" }], subject, entryByName), error => error.reasonCode === "REFERENCE_MINIMUM_NOT_MET");
  assert.doesNotMatch(result.suggested_references, /biblionumber=655/);
});

test("outage backstop: institutional-entry exemption lives at the caller (generate-chunked), repair clears the rest", async () => {
  // The repair function itself fails closed for ALL keys when the catalog
  // delivered nothing. The caller (generate-chunked / ai.service) skips
  // example-carrying variables before invoking repair. Mirror that caller
  // logic here to prove the documented contract.
  const example = "https://example.com/portal — institutional portal\nDepartment of IT website, copied verbatim from the uploaded template for this section";
  const entries = new Map([
    ["suggested_references", { exampleContent: example }],
    ["other_refs", {}],
  ]);
  const result = {
    suggested_references: example,                       // institutional: caller exempts
    other_refs: "Fabricated Book. Ghost. 2030. Press.",  // no example: caller lets repair clear it
  };
  const keys = ["suggested_references", "other_refs"];
  const filtered = {};
  for (const key of keys) {
    const entry = entries.get(key);
    if (typeof entry?.exampleContent === "string" && entry.exampleContent.trim().length >= 40) continue; // caller-side exemption
    filtered[key] = result[key];
  }
  const r = await repairReferencesFromCatalog({ keys: Object.keys(filtered), name: "references" }, filtered, [], [], [], subject, entries);
  assert.ok(r && r.cleared === true, "non-exempt key cleared");
  assert.equal(filtered.other_refs, "");
  assert.ok(result.suggested_references.includes("institutional portal"), "exempt key keeps institutional entries");
});

test("categorized reference rebuild shortcuts at six campus books and repairs at five", async () => {
  assert.equal(KOHA_MIN_CITES, 6);
  const postprocessPath = require.resolve("../src/modules/ai/generation/reference-postprocess");
  const repairCalls = [];
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === postprocessPath && request === "../references") return {
      repairReferencesFromCatalog: async (...call) => { repairCalls.push(call); },
      parseCatalogEntries: () => [],
    };
    if (parent?.filename === postprocessPath && request === "../references/reference-repair") return { resolveRefIdSelection: () => null };
    if (parent?.filename === postprocessPath && request === "../references/reference-humanizer") return { humanizeReferenceEntries: value => value };
    return originalLoad.call(this, request, parent, ...args);
  };
  let rebuildCategorizedReferenceGroups;
  try { delete require.cache[postprocessPath]; ({ rebuildCategorizedReferenceGroups } = require(postprocessPath)); }
  finally { Module._load = originalLoad; delete require.cache[postprocessPath]; }

  const entries = new Map([["suggested_references", { resourceContent: "mixed" }]]);
  const categorizedSection = bookCount => [
    "<h4>Tools</h4><ul><li>Node.js</li></ul>",
    "<h4>References</h4><ul>",
    ...Array.from({ length: bookCount }, (_, index) => `<li>Author ${index}. 2025. Book ${index}. https://library.cspc.edu.ph/?biblionumber=${100 + index}</li>`),
    "</ul>",
  ].join("");
  const satisfied = { suggested_references: categorizedSection(6) };
  await rebuildCategorizedReferenceGroups(["suggested_references"], entries, satisfied, [], [], subject, {});
  assert.equal(repairCalls.length, 0, "six grouped campus-linked books skip categorized repair");

  const short = { suggested_references: categorizedSection(5) };
  assert.equal((short.suggested_references.match(/biblionumber=\d+/g) ?? []).length, 5);
  await rebuildCategorizedReferenceGroups(["suggested_references"], entries, short, [], [], subject, {});
  assert.equal(repairCalls.length, 1, "five grouped campus-linked books enter categorized repair");
  assert.deepEqual(repairCalls[0][0], { keys: ["suggested_references"], name: "references" });
  assert.equal(repairCalls[0][1], short);
});
