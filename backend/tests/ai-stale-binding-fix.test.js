"use strict";

// §121 — a citation binding must be judged against the topic text the final
// proposal row actually carries. Two deterministic invariants are covered
// here: (1) final topics are assembled BEFORE the planner sees them, and
// (2) an internally-stale proposal (its own row disagrees with its mapping)
// drops atomically at apply instead of a 409, while a user-edited third text
// still conflicts. No DB/network.

const test = require("node:test");
const assert = require("node:assert/strict");
const { materializeCitationState } = require("../src/modules/ai/references/topic-citation-state");
const { topicSnapshotHash, buildTopicRequirements } = require("../src/modules/ai/references/plan-topics");
const { citationCellHash, catalogSourceFingerprint } = require("../src/modules/ai/references/topic-citation-bindings");
const { extractCatalogLinkId, citationLinesFromReferenceText } = require("../src/modules/ai/references/citation-matching");
const { composeCatalogCitation } = require("../src/modules/ai/references/catalog-format");
const { mergeMissingGeneratedContent } = require("../src/modules/ai/generation/request-strategy");
const { CITATION_MAPPING_VERSION, CITATION_POLICY_VERSION } = require("@syllabus-system/shared");

const STRUCTURE = {
  variables: [{ name: "references", semantic: { role: "references", confirmed: true } }],
  loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
    { name: "week", semantic: { role: "week_range", confirmed: true } },
    { name: "topic", semantic: { role: "learning_content", confirmed: true } },
    { name: "refs", semantic: { role: "references", confirmed: true } },
  ] }],
};

const book = (id, n, title) => ({ id, title, publishYear: 2024, publisher: "Test Press",
  authors: [{ name: `${title} Author` }], sourceTags: ["CSPC_LIBRARY"],
  sourceUrls: [`https://catalog.example/biblionumber=${n}`] });
const CITED = book("stale-book", 7101, "Stale Binding Book");
const CITED_LINE = composeCatalogCitation(CITED);
const OLD_LINE = "Old, Author. 2019. Pre-existing Book. Press.";

function mappingFor({ topic, cell, rowId = "row_1" }) {
  return {
    contractVersion: CITATION_MAPPING_VERSION, sourceMembership: "bibliography",
    rowId, rowIndex: 0, topicField: "topic", topicHash: topicSnapshotHash(topic), topicText: topic,
    classification: "instructional",
    topics: [{ id: "t1", text: topic, hash: topicSnapshotHash(topic), components: [{ id: "t1:c1", phrase: topic }] }],
    sources: [{ kind: "catalog", sourceId: CITED.id, bookId: CITED.id,
      citationId: extractCatalogLinkId(CITED_LINE), title: CITED.title,
      identityFingerprint: catalogSourceFingerprint(CITED), role: "credited", campus: true, inBibliography: true }],
    evidence: [{ evidenceId: `e:${CITED.id}`, sourceId: CITED.id, basis: "catalog_title",
      contentHash: "c".repeat(64), text: CITED.title, locator: null }],
    assignments: [{ componentId: "t1:c1", sourceId: CITED.id, evidenceId: `e:${CITED.id}`,
      basis: "catalog_title", method: "direct_phrase", quote: CITED.title }],
    gaps: [], status: "complete", citationCellHash: citationCellHash(cell),
    renderedCell: cell, renderedCitations: [CITED_LINE],
    policyVersion: CITATION_POLICY_VERSION, courseContextHash: null,
    retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false },
  };
}

function applyScenario({ candidateTopic, proposalTopic, mappingTopic }) {
  const baseline = { references: OLD_LINE, learning_plan: [{ _rowId: "row_1", topic: "Baseline topic", refs: "" }] };
  const candidate = structuredClone(baseline);
  candidate.references = [OLD_LINE, CITED_LINE].join("\n");
  candidate.learning_plan[0].topic = candidateTopic;
  candidate.learning_plan[0].refs = CITED_LINE;
  const group = { targetSection: "learning_plan", metadata: {
    referenceMapping: [mappingFor({ topic: mappingTopic, cell: CITED_LINE })],
  } };
  const proposalRows = { learning_plan: [{ _rowId: "row_1", topic: proposalTopic, refs: CITED_LINE }] };
  return { baseline, candidate, group, proposalRows };
}

// 1. Fill-missing with kept topics: the planner input is the merged (kept)
//    rows, so the binding hash equals the shipped row — not the LLM re-draft.
test("fill-missing kept topics are assembled before requirements are built", () => {
  const baselineTopic = "Kept baseline topic";
  const generatedTopic = "Freshly re-drafted topic";
  const currentContents = { learning_plan: [{ _rowId: "r1", topic: baselineTopic, refs: "" }] };
  const generated = { learning_plan: [{ _rowId: "r1", topic: generatedTopic, refs: "" }] };
  const merged = mergeMissingGeneratedContent({ generated, currentContents, structure: STRUCTURE,
    strategy: { fillMissingKeys: ["learning_plan"] } });
  assert.equal(merged.learning_plan[0].topic, baselineTopic, "non-empty topic survives from the baseline");
  const requirements = buildTopicRequirements(merged.learning_plan, { topicField: "topic" });
  assert.equal(requirements[0].topicHash, topicSnapshotHash(merged.learning_plan[0].topic));
  assert.notEqual(requirements[0].topicHash, topicSnapshotHash(generatedTopic),
    "planner never binds the discarded LLM re-draft");
});

// 2. Explicit Week-1 topics are final content: they survive the fill merge
//    byte-for-byte, and the planned binding describes that shipped row.
test("explicit Week-1 topics survive fill-missing and the binding matches the shipped row", () => {
  const week1 = "<p><strong>Course Orientation; GAD Policy; Responsible Use of AI</strong></p>" +
    "<ul><li>Gender and Development (GAD) policy</li><li>Responsible use of AI</li></ul>";
  const currentContents = { learning_plan: [
    { _rowId: "w1", week: "Week 1", topic: "", refs: "" },
    { _rowId: "w2", week: "Week 2", topic: "Research ethics", refs: "" },
  ] };
  const generated = { learning_plan: [
    { _rowId: "w1", week: "Week 1", topic: week1, refs: "" },
    { _rowId: "w2", week: "Week 2", topic: "Research ethics", refs: "" },
  ] };
  const merged = mergeMissingGeneratedContent({ generated, currentContents, structure: STRUCTURE,
    strategy: { fillMissingKeys: ["learning_plan"] } });
  assert.equal(merged.learning_plan[0].topic, week1, "the explicit Week-1 topics are not relocated or repaired");
  assert.match(merged.learning_plan[0].topic, /Responsible Use of AI/);
  const requirements = buildTopicRequirements(merged.learning_plan, { topicField: "topic" });
  assert.equal(requirements[0].topicHash, topicSnapshotHash(week1),
    "planned topic hash describes the explicit Week-1 row that ships");
  assert.equal(requirements[1].topicHash, topicSnapshotHash("Research ethics"),
    "later-week rows are not rewritten or spread into Week 1");
});

// 3. Apply safety net: the proposal's own row disagrees with its mapping.
test("internally-stale proposal drops the citation atomically, no 409", () => {
  const rewrittenTopic = "Course Overview and Orientation";
  const { baseline, candidate, group, proposalRows } = applyScenario({
    candidateTopic: rewrittenTopic, proposalTopic: rewrittenTopic, mappingTopic: "Pre-Assessment",
  });
  const dropped = [];
  const installed = materializeCitationState(candidate, [group], STRUCTURE, baseline, null, { dropped, proposalRows });
  assert.equal(installed.length, 0, "stale binding is not installed");
  assert.equal(candidate.learning_plan[0].refs, "", "citation cell reverts to baseline");
  assert.equal(candidate.learning_plan[0]._referenceMapping, undefined);
  assert.deepEqual(citationLinesFromReferenceText(candidate.references), [OLD_LINE], "the new bibliography line is withdrawn");
  assert.deepEqual(dropped.map(item => item.rowId), ["row_1"]);
  assert.deepEqual(dropped[0].citations, [CITED_LINE]);
});

test("internally-stale proposal still 409s when no proposal rows are supplied", () => {
  const { baseline, candidate, group } = applyScenario({
    candidateTopic: "Course Overview and Orientation", proposalTopic: "Course Overview and Orientation", mappingTopic: "Pre-Assessment",
  });
  assert.throws(() => materializeCitationState(candidate, [group], STRUCTURE, baseline, null, { dropped: [] }),
    error => error.status === 409 && /selected topic differs from the cited topic/.test(error.message));
});

// 4. A user-edited third text is never mistaken for internal staleness.
test("user-edited third text keeps the 409 even with proposal rows present", () => {
  const { baseline, candidate, group, proposalRows } = applyScenario({
    candidateTopic: "Third value chosen by the instructor", proposalTopic: "Proposed topic", mappingTopic: "Proposed topic",
  });
  const before = candidate.references;
  assert.throws(() => materializeCitationState(candidate, [group], STRUCTURE, baseline, null, { dropped: [], proposalRows }),
    error => error.status === 409 && /selected topic differs from the cited topic/.test(error.message));
  assert.equal(candidate.references, before, "no bibliography line is withdrawn on a genuine divergence");
});

// 5. Historic decline cascade and full acceptance stay byte-identical when
//    proposalRows is provided.
test("declined topic cascade and full acceptance are unchanged with proposalRows", () => {
  const declined = applyScenario({ candidateTopic: "Baseline topic", proposalTopic: "Proposed topic", mappingTopic: "Proposed topic" });
  const dropped = [];
  assert.equal(materializeCitationState(declined.candidate, [declined.group], STRUCTURE, declined.baseline, null,
    { dropped, proposalRows: declined.proposalRows }).length, 0);
  assert.deepEqual(citationLinesFromReferenceText(declined.candidate.references), [OLD_LINE]);

  const accepted = applyScenario({ candidateTopic: "Proposed topic", proposalTopic: "Proposed topic", mappingTopic: "Proposed topic" });
  const before = accepted.candidate.references;
  assert.equal(materializeCitationState(accepted.candidate, [accepted.group], STRUCTURE, accepted.baseline, null,
    { dropped: [], proposalRows: accepted.proposalRows }).length, 1);
  assert.equal(accepted.candidate.references, before);
});
