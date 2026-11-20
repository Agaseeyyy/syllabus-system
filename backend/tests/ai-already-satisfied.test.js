"use strict";

// §63 — "already satisfied" terminal outcome. All identity decisions are made
// by the real citation registry + dual-format extractor; only the catalog
// client is doubled out. No model, DB or live write is reachable here.

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  REASON_CODE,
  alreadySatisfiedError,
  detectAlreadySatisfied,
} = require("../src/modules/ai/generation/already-satisfied");
const { canonicalCitation } = require("../src/modules/ai/references/citation-registry");
const { publicView } = require("../src/modules/ai/jobStore");

const SECTION = "suggested_additional_references";

function book(id, title, year) {
  return {
    id, title, publishYear: year, publisher: "Test Press",
    authors: [{ name: "Doe, Jane" }],
    sourceUrls: [`https://library.example/biblionumber=${id}`],
    rawData: {},
  };
}

const books = [book("b1", "Networking Fundamentals", 2020), book("b2", "Python for Security", 2021), book("b3", "Computer Networks", 2019)];
const ids = books.map(entry => entry.id);
const canon = Object.fromEntries(books.map(entry => [entry.id, canonicalCitation(entry)]));

// A prisma-compatible client for resolveCatalogCandidates: $queryRaw returns the
// candidate ids, book.findMany returns the matching records. Identity matching
// itself still runs through the REAL registry/matcher.
function fakeClient(candidates) {
  const byId = new Map(candidates.map(entry => [entry.id, entry]));
  return {
    async $queryRaw() { return candidates.map(entry => ({ id: entry.id })); },
    book: { async findMany({ where }) { return (where?.id?.in ?? candidates.map(entry => entry.id)).map(id => byId.get(id)).filter(Boolean); } },
  };
}

function htmlCell(lines) {
  return `<p><strong>Books</strong></p><ul data-list-style="disc">${lines.map(line => `<li>${line}</li>`).join("")}</ul>`;
}

test("all requested books already cited (canonical HTML) → ALREADY_SATISFIED with count + section", async () => {
  const outcome = await detectAlreadySatisfied({
    selectedBookIds: ids,
    targetSections: [SECTION],
    currentContents: { [SECTION]: htmlCell(ids.map(id => canon[id])) },
    books,
    client: fakeClient(books),
  });
  assert.deepEqual(outcome, { count: 3, section: SECTION });
  const error = alreadySatisfiedError(outcome);
  assert.equal(error.reasonCode, REASON_CODE);
  assert.match(error.message, /^Already satisfied:/);
  assert.match(error.message, /3 requested books/);
  assert.match(error.message, new RegExp(SECTION));
  assert.match(error.message, /No changes were needed\./);
});

test("dual-format: legacy plain-line cell is detected by the same helper", async () => {
  const outcome = await detectAlreadySatisfied({
    selectedBookIds: ids,
    targetSections: [SECTION],
    currentContents: { [SECTION]: ids.map(id => canon[id]).join("\n") },
    books,
    client: fakeClient(books),
  });
  assert.deepEqual(outcome, { count: 3, section: SECTION });
});

test("partial (only some already cited) → no outcome; remainder keeps the normal proposal path", async () => {
  const outcome = await detectAlreadySatisfied({
    selectedBookIds: ids,
    targetSections: [SECTION],
    currentContents: { [SECTION]: htmlCell([canon.b1, canon.b2]) },
    books,
    client: fakeClient(books),
  });
  assert.equal(outcome, null);
});

test("no requested book cited → no outcome (legacy path unchanged)", async () => {
  const outcome = await detectAlreadySatisfied({
    selectedBookIds: ids,
    targetSections: [SECTION],
    currentContents: { [SECTION]: htmlCell(["Some entirely different reference text that is long enough to count as a line."]) },
    books,
    client: fakeClient([]),
  });
  assert.equal(outcome, null);
});

test("no selected books or no target section → no outcome", async () => {
  assert.equal(await detectAlreadySatisfied({ selectedBookIds: [], targetSections: [SECTION], books, client: fakeClient(books) }), null);
  assert.equal(await detectAlreadySatisfied({ selectedBookIds: ids, targetSections: [], books, client: fakeClient(books) }), null);
});

test("registry/identity failure is swallowed — never a new failure mode", async () => {
  const broken = {
    async $queryRaw() { throw new Error("catalog unavailable"); },
    book: { async findMany() { throw new Error("catalog unavailable"); } },
  };
  const outcome = await detectAlreadySatisfied({
    selectedBookIds: ids, targetSections: [SECTION],
    currentContents: { [SECTION]: htmlCell(ids.map(id => canon[id])) },
    books, client: broken,
  });
  assert.equal(outcome, null);
});

test("no-proposal invariant: ALREADY_SATISFIED terminal exposes no proposal or result", () => {
  const error = alreadySatisfiedError({ count: 3, section: SECTION });
  const view = publicView({
    id: "job1", status: "failed", error: error.message, reasonCode: error.reasonCode,
    events: [{ type: "failed", message: error.message }], params: { currentContents: {} },
  });
  assert.equal(view.reasonCode, REASON_CODE);
  assert.equal(view.proposal, undefined);
  assert.equal(view.result, undefined);
  assert.equal(view.error, error.message);
  assert.equal(view.requiresClarification, false);
});
