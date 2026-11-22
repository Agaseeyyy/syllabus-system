"use strict";

// §82 — scaled week-scope citation cap. Week scope combines the bibliography
// with every weekly citation cell; a 19-week term can legitimately hold up to
// 19 * 3 = 57 sources, so the old fixed 30 blocked a verified late-week citation
// once the bibliography had grown to ~30 entries. The allowance now scales with
// the target section's week-row count; bibliography scope keeps its 15 cap.
// Per-week fan-out, quotas, evidence rules and multi-book partial success are
// unchanged.

const test = require("node:test");
const assert = require("node:assert/strict");
const { effectiveCitationLimit, selectCitationSources } = require("../src/modules/ai/references/citation-selection");
const { catalogCitationId, canonicalCitation } = require("../src/modules/ai/references/citation-registry");
const { MAX_SOURCES_PER_WEEK, REFERENCE_TOTAL_ENTRIES, WEEK_SCOPE_BASE_CITATION_LIMIT } = require("../src/modules/ai/references/constants");

const base = { publisher: "Campus Press", publishYear: 2025, authors: [{ name: "Smith, Alice" }], sourceTags: ["CSPC_LIBRARY"] };
const catalogBook = (id, biblionumber, overrides = {}) => ({ ...base, id, title: `Topology ${biblionumber}`,
  sourceUrls: [`https://library.example.org/?biblionumber=${biblionumber}`], ...overrides });

test("the per-week fan-out constant is centralized at 3 and the floor at 30", () => {
  assert.equal(MAX_SOURCES_PER_WEEK, 3);
  assert.equal(WEEK_SCOPE_BASE_CITATION_LIMIT, 30);
  assert.equal(REFERENCE_TOTAL_ENTRIES, 15);
});

test("13 week rows scale the cap to 39 and 19 week rows to 57", () => {
  assert.equal(effectiveCitationLimit({ weekScope: true, weekRowCount: 13 }), 39);
  assert.equal(effectiveCitationLimit({ weekScope: true, weekRowCount: 19 }), 57);
});

test("bibliography scope keeps the 15-entry cap regardless of week rows", () => {
  assert.equal(effectiveCitationLimit({ referenceLimit: 15 }), 15);
  assert.equal(effectiveCitationLimit({ referenceLimit: 15, weekRowCount: 19 }), 15);
  assert.equal(effectiveCitationLimit({ referenceLimit: 40, weekRowCount: 19 }), 15);
});

test("a larger referenceLimit wins in week scope", () => {
  assert.equal(effectiveCitationLimit({ referenceLimit: 60, weekScope: true, weekRowCount: 13 }), 60);
  assert.equal(effectiveCitationLimit({ referenceLimit: 60, weekScope: true, weekRowCount: 19 }), 60);
  assert.equal(effectiveCitationLimit({ referenceLimit: 30, weekScope: true, weekRowCount: 13 }), 39);
});

test("the 30-entry floor still applies for short or unspecified plans", () => {
  assert.equal(effectiveCitationLimit({ weekScope: true }), 30);
  assert.equal(effectiveCitationLimit({ weekScope: true, weekRowCount: 1 }), 30);
  assert.equal(effectiveCitationLimit({ weekScope: true, weekRowCount: 9 }), 30);
});

function cappedRegistry(count) {
  const books = Array.from({ length: count }, (_, i) => catalogBook(`existing-${i}`, 1000 + i));
  return { books, lines: books.map(canonicalCitation), protectedIds: books.map(catalogCitationId) };
}

test("30 existing citations plus 3 new sources install under a 39 cap", () => {
  const { books, lines, protectedIds } = cappedRegistry(30);
  const newcomers = Array.from({ length: 3 }, (_, i) => catalogBook(`new-${i}`, 2000 + i));
  const result = selectCitationSources(newcomers.map((book, i) => ({ book, edges: [{ rowIndex: i, componentId: "cpu" }] })), {
    bibliographyLines: lines, bibliographyBooks: books, protectedCitationIds: protectedIds,
    referenceLimit: 15, weekScope: true, weekRowCount: 13, maxSourcesPerWeek: 3,
  });
  assert.deepEqual([...result.selected.keys()], newcomers.map(book => book.id));
  assert.deepEqual(result.additions, newcomers.map(canonicalCitation));
  assert.deepEqual(result.refusals, [], "no capacity refusal once the cap scales to 39");
});

test("30 existing citations plus 10 new sources stop at the 39 cap", () => {
  const { books, lines, protectedIds } = cappedRegistry(30);
  const newcomers = Array.from({ length: 10 }, (_, i) => catalogBook(`new-${i}`, 2000 + i));
  const result = selectCitationSources(newcomers.map((book, i) => ({ book, edges: [{ rowIndex: i, componentId: "cpu" }] })), {
    bibliographyLines: lines, bibliographyBooks: books, protectedCitationIds: protectedIds,
    referenceLimit: 15, weekScope: true, weekRowCount: 13, maxSourcesPerWeek: 3,
  });
  assert.equal(result.selected.size, 9, "only 9 additions fit under a 39-entry registry");
  assert.equal(result.additions.length, 9);
  assert.deepEqual(result.refusals.map(refusal => refusal.reason), ["at_limit_no_exchange"]);
  assert.equal(result.refusals[0].bookId, newcomers[9].id);
});

test("the same 30 + 10 registry is capped at 30 when the plan is short", () => {
  const { books, lines, protectedIds } = cappedRegistry(30);
  const newcomers = Array.from({ length: 3 }, (_, i) => catalogBook(`new-${i}`, 2000 + i));
  const result = selectCitationSources(newcomers.map((book, i) => ({ book, edges: [{ rowIndex: i, componentId: "cpu" }] })), {
    bibliographyLines: lines, bibliographyBooks: books, protectedCitationIds: protectedIds,
    referenceLimit: 15, weekScope: true, maxSourcesPerWeek: 3,
  });
  assert.equal(result.selected.size, 0, "the legacy fixed-30 floor still blocks additions on a short plan");
  assert.equal(result.additions.length, 0);
  assert.equal(result.refusals.length, 3);
  assert.ok(result.refusals.every(refusal => refusal.reason === "at_limit_no_exchange"));
});

test("bibliography scope still refuses an addition above 15 even with a long plan", () => {
  const { books, lines } = cappedRegistry(30);
  const newcomer = catalogBook("new", 2100);
  const result = selectCitationSources([{ book: newcomer, edges: [{ rowIndex: 0, componentId: "cpu" }] }], {
    bibliographyLines: lines, bibliographyBooks: books,
    referenceLimit: 15, weekRowCount: 19,
  });
  assert.deepEqual([...result.selected.keys()], []);
  assert.deepEqual(result.refusals.map(refusal => refusal.reason), ["additions_disallowed"]);
});
