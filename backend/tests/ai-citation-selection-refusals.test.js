"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { selectCitationSources } = require("../src/modules/ai/references/citation-selection");
const { catalogCitationId, canonicalCitation } = require("../src/modules/ai/references/citation-registry");

const base = { publisher: "Campus Press", publishYear: 2025, authors: [{ name: "Smith, Alice" }], sourceTags: ["CSPC_LIBRARY"] };
const catalogBook = (id, biblionumber, overrides = {}) => ({ ...base, id, title: `Topology ${biblionumber}`,
  sourceUrls: [`https://library.example.org/?biblionumber=${biblionumber}`], ...overrides });

test("a supported candidate sharing an alias with an already selected book is refused as alias_conflict", () => {
  const first = catalogBook("first", 10, { isbn13: "9781682859452" });
  const second = catalogBook("second", 11, { isbn13: "9781682859452" });
  const result = selectCitationSources([
    { book: first, edges: [{ rowIndex: 0, componentId: "cpu" }] },
    { book: second, edges: [{ rowIndex: 3, componentId: "board" }] },
  ], { bibliographyLines: [], bibliographyBooks: [] });
  assert.deepEqual([...result.selected.keys()], [first.id], "second must stay unselected exactly as before");
  assert.deepEqual(result.additions, [canonicalCitation(first)]);
  assert.deepEqual(result.removals, []);
  assert.deepEqual(result.refusals, [
    { bookId: "second", title: second.title, reason: "alias_conflict", edges: ["3:board"], conflictWith: "first" },
  ]);
});

test("a supported book at a full protected bibliography is refused as at_limit_no_exchange", () => {
  const anchor = catalogBook("anchor", 20);
  const line = canonicalCitation(anchor);
  const result = selectCitationSources([{ book: catalogBook("newcomer", 21),
    edges: [{ rowIndex: 1, componentId: "cpu" }, { rowIndex: 5, componentId: "memory" }] }],
  { bibliographyLines: [line], bibliographyBooks: [anchor], referenceLimit: 1, protectedCitationIds: [catalogCitationId(anchor)] });
  assert.deepEqual([...result.selected.keys()], []);
  assert.deepEqual(result.additions, []);
  assert.deepEqual(result.removals, []);
  assert.deepEqual(result.refusals, [
    { bookId: "newcomer", title: "Topology 21", reason: "at_limit_no_exchange", edges: ["1:cpu", "5:memory"] },
  ]);
});

test("a supplementary book blocked by the supplementary cap with no removable book is refused as supplementary_cap", () => {
  const supplements = [1, 2, 3, 4, 5].map(n => catalogBook(`supp${n}`, 30 + n, { sourceTags: ["OAPEN"] }));
  const lines = supplements.map(canonicalCitation);
  const result = selectCitationSources([{ book: catalogBook("webby", 40, { sourceTags: ["OAPEN"] }),
    edges: [{ rowIndex: 2, componentId: "stats" }] }],
  { bibliographyLines: lines, bibliographyBooks: supplements, protectedCitationIds: supplements.map(catalogCitationId) });
  assert.deepEqual([...result.selected.keys()], []);
  assert.deepEqual(result.additions, []);
  assert.deepEqual(result.removals, []);
  assert.deepEqual(result.refusals, [
    { bookId: "webby", title: "Topology 40", reason: "supplementary_cap", edges: ["2:stats"] },
  ]);
});

test("a supported book after the addition quota is spent is refused as additions_disallowed", () => {
  const first = catalogBook("first", 50);
  const second = catalogBook("second", 51);
  const result = selectCitationSources([
    { book: first, edges: [{ rowIndex: 0, componentId: "cpu" }] },
    { book: second, edges: [{ rowIndex: 1, componentId: "board" }] },
  ], { bibliographyLines: [], bibliographyBooks: [], maxAdditions: 1 });
  assert.deepEqual([...result.selected.keys()], [first.id]);
  assert.deepEqual(result.additions, [canonicalCitation(first)]);
  assert.deepEqual(result.removals, []);
  assert.deepEqual(result.refusals, [
    { bookId: "second", title: "Topology 51", reason: "additions_disallowed", edges: ["1:board"] },
  ]);
});

test("refusal capture leaves mixed-scenario selection outcomes identical to the frozen algorithm expectation", () => {
  const anchor = catalogBook("anchor", 60, { isbn13: "9781682859452" });
  const alpha = catalogBook("alpha", 61);
  const beta = catalogBook("beta", 62);
  const gamma = catalogBook("gamma", 63, { isbn13: "9781682859452" });
  const delta = catalogBook("delta", 64);
  const anchorLine = canonicalCitation(anchor);
  const result = selectCitationSources([
    { book: alpha, edges: [{ rowIndex: 0, componentId: "cpu" }] },
    { book: beta, edges: [{ rowIndex: 1, componentId: "board" }] },
    { book: gamma, edges: [{ rowIndex: 2, componentId: "stats" }] },
    { book: delta, edges: [{ rowIndex: 0, componentId: "cpu" }] },
  ], { bibliographyLines: [anchorLine], bibliographyBooks: [anchor], referenceLimit: 2, protectedCitationIds: [catalogCitationId(anchor)] });
  assert.deepEqual([...result.selected.keys()], [alpha.id]);
  assert.deepEqual(result.additions, [canonicalCitation(alpha)]);
  assert.deepEqual(result.removals, []);
  assert.deepEqual(result.refusals, [
    { bookId: "beta", title: beta.title, reason: "at_limit_no_exchange", edges: ["1:board"] },
    { bookId: "gamma", title: gamma.title, reason: "alias_conflict", edges: ["2:stats"], conflictWith: "anchor" },
  ]);
});

test("gain-zero candidates are skipped without refusal entries", () => {
  const cover = catalogBook("cover", 70);
  const zextra = catalogBook("zextra", 71);
  const result = selectCitationSources([
    { book: zextra, edges: [{ rowIndex: 0, componentId: "cpu" }] },
    { book: cover, edges: [{ rowIndex: 0, componentId: "cpu" }] },
  ], { bibliographyLines: [], bibliographyBooks: [] });
  assert.deepEqual([...result.selected.keys()], [cover.id]);
  assert.deepEqual(result.refusals, []);
});

test("week scope accepts an addition into a combined registry below the 30-entry allowance", () => {
  // 16 combined registry lines: a bibliography-derived limit of 9 must not
  // refuse a supported addition that the week-scope allowance (30) admits.
  const anchor = catalogBook("anchor", 80);
  const others = Array.from({ length: 15 }, (_, i) => catalogBook(`other${i}`, 100 + i));
  const lines = [anchor, ...others].map(canonicalCitation);
  const newcomer = catalogBook("newcomer", 90);
  const result = selectCitationSources([{ book: newcomer, edges: [{ rowIndex: 0, componentId: "cpu" }] }],
    { bibliographyLines: lines, bibliographyBooks: [anchor, ...others], referenceLimit: 9, weekScope: true });
  assert.deepEqual([...result.selected.keys()], [newcomer.id]);
  assert.deepEqual(result.additions, [canonicalCitation(newcomer)]);
  assert.deepEqual(result.refusals, []);
});

test("bibliography scope still refuses an addition above the 15-entry cap", () => {
  const books = Array.from({ length: 16 }, (_, i) => catalogBook(`full${i}`, 120 + i));
  const lines = books.map(canonicalCitation);
  const newcomer = catalogBook("newcomer2", 140);
  const result = selectCitationSources([{ book: newcomer, edges: [{ rowIndex: 0, componentId: "cpu" }] }],
    { bibliographyLines: lines, bibliographyBooks: books, referenceLimit: 15 });
  assert.deepEqual([...result.selected.keys()], []);
  assert.deepEqual(result.refusals.map(refusal => refusal.reason), ["additions_disallowed"]);
});
