"use strict";

// Instructor-selected book outcome accounting: final validated uses are derived
// from the server-owned citation contract, never invented from progress events.

const test = require("node:test");
const assert = require("node:assert/strict");

const { collectBookUses, enrichSelectionSummary, buildSelectionSnapshot, selectionScopeApplicable, MAX_USES_PER_BOOK } = require("../src/modules/ai/references/selection-outcomes");

function mapping(overrides = {}) {
  return {
    rowIndex: 0,
    topicText: "Graph algorithms and shortest paths",
    renderedCitations: ["Author. 2024. Graph Algorithms. Publisher."],
    sources: [{ sourceId: "src1", bookId: "book-a", citationId: null, title: "Graph Algorithms",
      identityFingerprint: "fp", role: "credited", campus: true, inBibliography: true }],
    suitableReadings: [],
    ...overrides,
  };
}

function group(metadata) {
  return { targetSection: "plan", metadata };
}

test("a credited weekly catalog source is a final use, not merely a support decision", () => {
  const uses = collectBookUses([group({ referenceMapping: [mapping()] })]);
  assert.equal(uses.get("book-a").length, 1);
  assert.equal(uses.get("book-a")[0].kind, "weekly");
  assert.equal(uses.get("book-a")[0].role, "credited");
  assert.equal(uses.get("book-a")[0].inBibliography, true);
  assert.equal(uses.get("book-a")[0].renderedCitation, "Author. 2024. Graph Algorithms. Publisher.");
});

test("suitable readings and reference-list evidence are distinct from credited weekly citations", () => {
  const uses = collectBookUses([
    group({ referenceMapping: [mapping({ suitableReadings: [{ bookId: "book-b", phrase: "wide background" }] })] }),
  ], { referenceEvidenceByKey: { references: [{ bookId: "book-c", renderedCitation: "Author. 2023. C. Publisher." }] } });
  assert.equal(uses.get("book-b")[0].kind, "suitable_reading");
  assert.equal(uses.get("book-c")[0].kind, "reference_list");
  assert.equal(uses.get("book-c")[0].inBibliography, true);
  assert.equal(uses.get("book-a")[0].kind, "weekly");
});

test("planner suitability records key the book as sourceId and still derive suitable_reading", () => {
  // The planner's recordSuitability writes sourceId, not bookId; a reading
  // stored under either spelling must resolve, and a book refused for citation
  // but suitable as background reports the reading, not the refusal.
  const uses = collectBookUses([group({ referenceMapping: [mapping({
    suitableReadings: [{ sourceId: "book-s", title: "Suitable", componentId: "c1", phrase: "related background", verdict: "not_suitable" }],
  })] })]);
  assert.equal(uses.get("book-s")?.[0]?.kind, "suitable_reading");
  const summary = { exclusive: false, books: [{ id: "book-s", title: "Suitable", eligibility: "resolved",
    decisions: [{ verdict: "unsupported" }] }] };
  const enriched = enrichSelectionSummary(summary, [group({ referenceMapping: [mapping({
    suitableReadings: [{ sourceId: "book-s", phrase: "related background" }] })] })]);
  assert.equal(enriched.books[0].finalStatus, "suitable_reading");
});

test("authorized-operation reference evidence is a reference-list appearance", () => {
  const uses = collectBookUses([group({ referenceEvidence: [
    { bookId: "op-book", renderedCitation: "Author. 2024. Op Book. Publisher." },
    // A web addition must never be mistaken for a catalog book.
    { kind: "web", bookId: "fake", renderedCitation: "https://example.test" },
  ] })]);
  assert.equal(uses.get("op-book")[0].kind, "reference_list");
  assert.equal(uses.get("op-book")[0].inBibliography, true);
  assert.equal(uses.has("fake"), false);
});

test("web sources never produce a catalog book use", () => {
  const uses = collectBookUses([group({ referenceMapping: [mapping({
    sources: [{ kind: "web", sourceId: "w", citationId: "c", title: "SDG", identityFingerprint: "fp",
      role: "credited", campus: false, inBibliography: false, record: {} }],
  })] })]);
  assert.equal(uses.size, 0);
});

test("uses are bounded and topic text is truncated", () => {
  const many = Array.from({ length: MAX_USES_PER_BOOK + 5 }, (_, i) => mapping({
    rowIndex: i, topicText: "x".repeat(500), sources: [{ sourceId: `s${i}`, bookId: "book-a", citationId: null,
      title: "T", identityFingerprint: "fp", role: "credited", campus: true, inBibliography: false }],
  }));
  const uses = collectBookUses([group({ referenceMapping: many })]);
  assert.equal(uses.get("book-a").length, MAX_USES_PER_BOOK);
  assert.ok(uses.get("book-a").every(use => use.topic.length <= 120));
});

test("supported-but-not-installed, cited, refused and missing records get distinct statuses", () => {
  const summary = { exclusive: false, books: [
    { id: "cited", title: "Cited", eligibility: "resolved", decisions: [{ verdict: "supported" }] },
    { id: "supported-only", title: "Supported", eligibility: "resolved", decisions: [{ verdict: "supported" }] },
    { id: "refused", title: "Refused", eligibility: "resolved", decisions: [{ verdict: "unsupported" }] },
    { id: "missing", title: "Missing", eligibility: "not_found", decisions: [] },
    { id: "unassessed", title: "Unassessed", eligibility: "resolved", decisions: [] },
  ] };
  const groups = [group({ referenceMapping: [mapping({ sources: [{ sourceId: "s", bookId: "cited", citationId: null,
    title: "T", identityFingerprint: "fp", role: "credited", campus: true, inBibliography: false }] })] })];
  const enriched = enrichSelectionSummary(summary, groups);
  const status = id => enriched.books.find(book => book.id === id).finalStatus;
  assert.equal(status("cited"), "cited_weekly");
  assert.equal(status("supported-only"), "supported_not_installed");
  assert.equal(status("refused"), "refused");
  assert.equal(status("missing"), "not_found");
  assert.equal(status("unassessed"), "no_weekly_assessment");
  // The input summary is not mutated.
  assert.equal(summary.books[0].uses, undefined);
});

test("reference-list-only books report appearance without a weekly citation", () => {
  const summary = { exclusive: false, books: [{ id: "listed", title: "Listed", eligibility: "resolved", decisions: [] }] };
  const enriched = enrichSelectionSummary(summary, [], { referenceEvidenceByKey: {
    references: [{ bookId: "listed", renderedCitation: "Author. 2022. L. Publisher." }],
  } });
  assert.equal(enriched.books[0].finalStatus, "in_reference_list");
  assert.equal(enriched.books[0].uses[0].kind, "reference_list");
});

test("a null or malformed summary stays null", () => {
  assert.equal(enrichSelectionSummary(null, []), null);
  assert.equal(enrichSelectionSummary({}, []), null);
});

test("buildSelectionSnapshot reports over-limit and missing IDs distinctly", () => {
  const { bookMeetsCitationPolicy } = require("../src/modules/ai/references/citation-policy");
  const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
  const records = [{ id: "resolved", title: "R", sourceTags: ["CSPC_LIBRARY"], publishYear: 2023 },
    { id: "excluded", title: "E", sourceTags: ["OPEN_ALEX"], publishYear: 2020 }];
  const policy = { ...defaultCitationRequest(), allowedSourceTags: ["CSPC_LIBRARY"] };
  const snapshot = buildSelectionSnapshot({ normalizedIds: ["resolved", "missing", "excluded", "over"],
    requestedIds: ["resolved", "missing", "excluded"], records, exclusiveBooks: true, policy,
    assessmentRun: { selectionDecisions: [{ bookId: "resolved", verdict: "supported" }] }, bookMeetsCitationPolicy });
  assert.equal(snapshot.exclusive, true);
  const byId = Object.fromEntries(snapshot.books.map(book => [book.id, book]));
  assert.equal(byId.resolved.eligibility, "resolved");
  assert.equal(byId.resolved.decisions.length, 1);
  assert.equal(byId.missing.eligibility, "not_found");
  assert.equal(byId.excluded.eligibility, "policy_excluded");
  assert.equal(byId.over.eligibility, "limit_exceeded");
  assert.equal(buildSelectionSnapshot({ normalizedIds: [], requestedIds: [] }), null);
});

const APPLICABLE_STRUCTURE = {
  variables: [
    { name: "references", semantic: { confirmed: true, role: "references" } },
    { name: "policies", semantic: { confirmed: true, role: "generic" } },
  ],
  loops: [
    { name: "plan", semantic: { confirmed: true, role: "learning_plan" }, fields: [
      { name: "topic", semantic: { confirmed: true, role: "learning_content" } },
      { name: "refs", semantic: { confirmed: true, role: "references" } },
    ] },
    { name: "outcomes", semantic: { confirmed: true, role: "course_outcomes" }, fields: [
      { name: "code", semantic: { confirmed: true, role: "generic" } },
    ] },
  ],
};

test("selection applies only to authorized citation-bearing scopes", () => {
  const base = { structure: APPLICABLE_STRUCTURE, includesReferences: true };
  assert.equal(selectionScopeApplicable({ ...base, requestedScope: ["references"] }).applies, true);
  assert.equal(selectionScopeApplicable({ ...base, requestedScope: ["plan"] }).applies, true);
  assert.equal(selectionScopeApplicable({ ...base, requestedScope: ["policies", "outcomes"] }).applies, false,
    "an outline/policies-only edit has nowhere to cite a book");
  assert.equal(selectionScopeApplicable({ ...base, requestedScope: null }).applies, true, "whole generation uses the template");
  assert.equal(selectionScopeApplicable({ ...base, requestedScope: null, includesReferences: false }).applies, false);
});

test("formatting-only edits keep selection inert even when a reference section is in scope", () => {
  const result = selectionScopeApplicable({ structure: APPLICABLE_STRUCTURE, includesReferences: true,
    requestedScope: ["references"], referenceAction: "reformat" });
  assert.equal(result.applies, false);
  assert.equal(result.reason, "formatting_only");
});
