"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createCatalogEvidenceStore } = require("../src/modules/ai/references/catalog-evidence-store");
const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");

test("request evidence retains exact records, unselected chunks and path status without exposing mutable state", () => {
  const store = createCatalogEvidenceStore();
  const subject = { title: "Computing", code: "IT101", description: "Computer systems" };
  const book = { id: "edition-a", title: "Computer Organization", sourceTags: ["CSPC_LIBRARY"], rawData: { edition: "2" } };
  const result = { candidates: [book], chunksByBookId: new Map([[book.id, [{ id: "page-a", bookId: book.id, content: "CPU architecture" }]]]), status: { title: "completed", chunks: "unavailable", selection: "truncated" } };
  store.retain({ query: "CPU", courseSubject: subject, sourceTags: ["CSPC_LIBRARY"], result });
  result.candidates[0].title = "Changed after retention";
  const first = store.read({ courseSubject: { ...subject, topicLines: ["New drafting context"] }, sourceTags: ["CSPC_LIBRARY"] });
  assert.equal(first.candidates[0].title, "Computer Organization");
  assert.equal(first.chunksByBookId.get(book.id)[0].content, "CPU architecture");
  assert.deepEqual(Object.values(first.status).sort(), ["completed", "truncated", "unavailable"]);
  assert.equal(first.queries[0].query, "CPU");
  first.chunksByBookId.clear();
  assert.equal(store.read({ courseSubject: subject }).chunksByBookId.size, 1);
  assert.equal(store.read({ courseSubject: { ...subject, description: "Changed curriculum" } }).candidates.length, 0);
  assert.equal(createCatalogEvidenceStore().read({ courseSubject: subject }).candidates.length, 0);
});

test("source, exclusion and publication constraints partition retained evidence", () => {
  const store = createCatalogEvidenceStore();
  const policy = defaultCitationRequest();
  const campus = { id: "campus", title: "CPU", publishYear: 2025, sourceTags: ["CSPC_LIBRARY"] };
  const backup = { id: "backup", title: "CPU", publishYear: 2024, sourceTags: ["OAPEN"] };
  store.retain({ query: "CPU", citationPolicy: policy, result: { candidates: [campus, backup], chunksByBookId: new Map(), status: { title: "completed" } } });
  assert.deepEqual(store.read({ citationPolicy: policy, sourceTags: ["CSPC_LIBRARY"] }).candidates.map(book => book.id), [campus.id]);
  assert.equal(store.read({ citationPolicy: { ...policy, allowedSourceTags: ["OAPEN"] } }).candidates.length, 0);
  assert.equal(store.read({ citationPolicy: { ...policy, excludedBookIds: [campus.id] } }).candidates.length, 0);
  assert.equal(store.read({ citationPolicy: { ...policy, excludedTitles: [campus.title] } }).candidates.length, 0);
  assert.equal(store.read({ citationPolicy: { ...policy, yearFloor: 2026 } }).candidates.length, 0);
});

test("changed catalog metadata does not inherit old retained chunks", () => {
  const store = createCatalogEvidenceStore();
  const book = { id: "book", title: "CPU", sourceTags: ["CSPC_LIBRARY"] };
  store.retain({ query: "CPU", result: { candidates: [book], chunksByBookId: new Map([[book.id, [{ id: "old", content: "CPU old edition" }]]]), status: {} } });
  store.retain({ query: "Hardware", result: { candidates: [{ ...book, title: "CPU revised" }], chunksByBookId: new Map(), status: {} } });
  assert.equal(store.read({}).candidates[0].title, "CPU revised");
  assert.deepEqual(store.read({}).chunksByBookId.get(book.id), []);
});
