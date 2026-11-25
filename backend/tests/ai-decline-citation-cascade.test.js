"use strict";

// Field-level topic rejection must drop its proposed citation AND that
// citation's new bibliography line together. A topic edited to a third value
// is a genuine divergence and must keep the 409. Deterministic, no DB/network.

const test = require("node:test");
const assert = require("node:assert/strict");
const { materializeCitationState } = require("../src/modules/ai/references/topic-citation-state");
const { topicSnapshotHash } = require("../src/modules/ai/references/plan-topics");
const { citationCellHash, catalogSourceFingerprint } = require("../src/modules/ai/references/topic-citation-bindings");
const { extractCatalogLinkId, citationLinesFromReferenceText } = require("../src/modules/ai/references/citation-matching");
const { composeCatalogCitation } = require("../src/modules/ai/references/catalog-format");
const { CITATION_MAPPING_VERSION, CITATION_POLICY_VERSION } = require("@syllabus-system/shared");

const STRUCTURE = {
  variables: [{ name: "references", semantic: { role: "references", confirmed: true } }],
  loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
    { name: "week", semantic: { role: "week_range", confirmed: true } },
    { name: "topic", semantic: { role: "learning_content", confirmed: true } },
    { name: "refs", semantic: { role: "references", confirmed: true } },
  ] }],
};

const book = (id, biblionumber, title) => ({ id, title, publishYear: 2024, publisher: "Test Press",
  authors: [{ name: `${title} Author` }], sourceTags: ["CSPC_LIBRARY"],
  sourceUrls: [`https://catalog.example/biblionumber=${biblionumber}`] });

const DROPPED_BOOK = book("drop-book", 7001, "Dropped Book");
const KEPT_BOOK = book("keep-book", 7002, "Kept Book");
const DROPPED_LINE = composeCatalogCitation(DROPPED_BOOK);
const KEPT_LINE = composeCatalogCitation(KEPT_BOOK);
const OLD_LINE = "Old, Author. 2019. Pre-existing Book. Press.";

function mappingFor({ topic, cell, books, rowId, rowIndex = 0 }) {
  const citations = books.map(composeCatalogCitation);
  return {
    contractVersion: CITATION_MAPPING_VERSION, sourceMembership: "bibliography",
    rowId, rowIndex, topicField: "topic", topicHash: topicSnapshotHash(topic), topicText: topic,
    classification: "instructional",
    topics: [{ id: "t1", text: topic, hash: "a".repeat(24), components: [{ id: "t1:c1", phrase: topic }] }],
    sources: books.map(item => ({ kind: "catalog", sourceId: item.id, bookId: item.id,
      citationId: extractCatalogLinkId(composeCatalogCitation(item)), title: item.title,
      identityFingerprint: catalogSourceFingerprint(item), role: "credited", campus: true, inBibliography: true })),
    evidence: books.map(item => ({ evidenceId: `e:${item.id}`, sourceId: item.id, basis: "catalog_title",
      contentHash: "c".repeat(64), text: item.title, locator: null })),
    assignments: books.map(item => ({ componentId: "t1:c1", sourceId: item.id, evidenceId: `e:${item.id}`,
      basis: "catalog_title", method: "direct_phrase", quote: item.title })),
    gaps: [], status: "complete", citationCellHash: citationCellHash(cell),
    renderedCell: cell, renderedCitations: citations,
    policyVersion: CITATION_POLICY_VERSION, courseContextHash: null,
    retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false },
  };
}

// Two cited rows: row 0 has its topic declined (kept at baseline), row 1 is a
// complete joint acceptance. Both bibliography lines were proposed together.
function scenario({ row0Topic, referencesText = [OLD_LINE, DROPPED_LINE, KEPT_LINE].join("\n"), assumed = false }) {
  const baselineTopic0 = "Baseline topic zero";
  const baselineTopic1 = "Baseline topic one";
  const proposedTopic0 = "Proposed topic zero";
  const proposedTopic1 = "Proposed topic one";
  const cell0 = DROPPED_LINE;
  const cell1 = KEPT_LINE;
  const baseline = {
    references: OLD_LINE,
    learning_plan: [
      { _rowId: "row_drop", topic: baselineTopic0, refs: "" },
      { _rowId: "row_keep", topic: baselineTopic1, refs: "" },
    ],
  };
  const candidate = structuredClone(baseline);
  candidate.references = referencesText;
  candidate.learning_plan[0].topic = row0Topic;
  candidate.learning_plan[0].refs = cell0;
  candidate.learning_plan[1].topic = proposedTopic1;
  candidate.learning_plan[1].refs = cell1;
  const group = { targetSection: "learning_plan", metadata: {
    referenceMapping: [
      mappingFor({ topic: proposedTopic0, cell: cell0, books: [DROPPED_BOOK], rowId: "row_drop", rowIndex: 0 }),
      mappingFor({ topic: proposedTopic1, cell: cell1, books: [KEPT_BOOK], rowId: "row_keep", rowIndex: 1 }),
    ],
    ...(assumed ? { citationDiagnostics: [{ rowIndex: 0, assumed: true, assumedReason: "assumed_context: matched term" }] } : {}),
  } };
  return { baseline, candidate, group, baselineTopic0, proposedTopic0, cell0, cell1 };
}

test("declined topic drops its citation cell and bibliography line atomically", () => {
  const { baseline, candidate, group, baselineTopic0 } = scenario({ row0Topic: "Baseline topic zero" });
  const dropped = [];
  const installed = materializeCitationState(candidate, [group], STRUCTURE, baseline, null, { dropped });

  assert.equal(installed.length, 1, "only the jointly-accepted row installs");
  assert.equal(installed[0].rowId, "row_keep");
  assert.equal(candidate.learning_plan[0].refs, "", "declined row's citation cell reverts to baseline");
  assert.equal(candidate.learning_plan[0].topic, baselineTopic0, "declined topic stays at baseline");
  assert.equal(candidate.learning_plan[0]._referenceMapping, undefined, "no mapping is installed on the declined row");
  assert.ok(candidate.learning_plan[1]._referenceMapping, "the accepted row keeps its mapping");
  assert.deepEqual(dropped.map(item => item.rowId), ["row_drop"], "the withdrawal is reported once");
  assert.deepEqual(dropped[0].citations, [DROPPED_LINE]);
  assert.deepEqual(citationLinesFromReferenceText(candidate.references), [OLD_LINE, KEPT_LINE],
    "only the dropped citation's line is removed; pre-existing and kept lines survive");
  assert.equal(candidate.references, [OLD_LINE, KEPT_LINE].join("\n"), "the surviving bibliography text is byte-exact");
});

test("a topic edited to a third value still conflicts 409 and leaves everything untouched", () => {
  const { baseline, candidate, group, cell0 } = scenario({ row0Topic: "Third-party edited topic" });
  const referencesBefore = candidate.references;
  const dropped = [];
  assert.throws(() => materializeCitationState(candidate, [group], STRUCTURE, baseline, null, { dropped }),
    error => error.status === 409 && /selected topic differs from the cited topic/.test(error.message));
  assert.equal(candidate.learning_plan[0].refs, cell0, "the divergent row's citation is not silently dropped");
  assert.equal(candidate.references, referencesBefore, "no bibliography line is withdrawn on a genuine divergence");
  assert.equal(dropped.length, 0);
});

test("a fully accepted row installs unchanged", () => {
  const { baseline, candidate, group } = scenario({ row0Topic: "Proposed topic zero" });
  const referencesBefore = candidate.references;
  const dropped = [];
  const installed = materializeCitationState(candidate, [group], STRUCTURE, baseline, null, { dropped });
  assert.equal(installed.length, 2);
  assert.ok(candidate.learning_plan[0]._referenceMapping && candidate.learning_plan[1]._referenceMapping);
  assert.equal(candidate.learning_plan[0].refs, DROPPED_LINE);
  assert.equal(candidate.references, referencesBefore, "no line is removed when both topics are accepted");
  assert.equal(dropped.length, 0);
});

test("assumed:true diagnostic rows cascade identically (fix does not depend on the flag)", () => {
  const { baseline, candidate, group } = scenario({ row0Topic: "Baseline topic zero", assumed: true });
  const dropped = [];
  const installed = materializeCitationState(candidate, [group], STRUCTURE, baseline, null, { dropped });
  assert.equal(installed.length, 1);
  assert.equal(candidate.learning_plan[0].refs, "");
  assert.equal(candidate.learning_plan[0]._referenceMapping, undefined);
  assert.deepEqual(citationLinesFromReferenceText(candidate.references), [OLD_LINE, KEPT_LINE]);
  assert.deepEqual(dropped.map(item => item.rowId), ["row_drop"]);
});

test("formatted bibliography removal is exact: only the dropped <li> is spliced", () => {
  const html = `<h4>References</h4><ul><li>${OLD_LINE}</li><li>${DROPPED_LINE}</li><li>${KEPT_LINE}</li></ul><h4>Tools</h4><p>Zotero</p>`;
  const { baseline, candidate, group } = scenario({ row0Topic: "Baseline topic zero", referencesText: html });
  materializeCitationState(candidate, [group], STRUCTURE, baseline, null, { dropped: [] });
  assert.deepEqual(citationLinesFromReferenceText(candidate.references), [OLD_LINE, KEPT_LINE]);
  assert.ok(candidate.references.includes("<h4>Tools</h4>") && candidate.references.includes("Zotero"),
    "the neighbouring Tools group is byte-preserved");
  assert.equal(candidate.references.includes(DROPPED_LINE), false);
});
