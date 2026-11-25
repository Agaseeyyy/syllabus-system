"use strict";

// §145 — async citations as two immutable proposals. Fully offline: no
// provider, DB, draft or network access. The tests exercise the pure flag,
// the references-proposal builder, the additive REFINE/cells contract and the
// existing citation apply guards against the CONTENT proposal's rows.

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  PHASE,
  MARKER,
  asyncCitationsEnabled,
  shouldDeferCitations,
  isReferencesProposal,
  referencesMarker,
  buildProposedContents,
  buildReferencesProposal,
} = require("../src/modules/ai/generation/async-citations");
const proposalService = require("../src/modules/ai/generation/proposal-service");
const { applyGroupToContents } = require("../src/modules/ai/generation/delta-merger");
const jobStore = require("../src/modules/ai/jobStore");
const { materializeCitationState } = require("../src/modules/ai/references/topic-citation-state");
const { topicSnapshotHash } = require("../src/modules/ai/references/plan-topics");
const { citationCellHash, catalogSourceFingerprint } = require("../src/modules/ai/references/topic-citation-bindings");
const { extractCatalogLinkId } = require("../src/modules/ai/references/citation-matching");
const { composeCatalogCitation } = require("../src/modules/ai/references/catalog-format");
const { CITATION_MAPPING_VERSION, CITATION_POLICY_VERSION } = require("@syllabus-system/shared");

const STRUCTURE = {
  variables: [{ name: "additional_references", semantic: { role: "references", confirmed: true }, referencePurpose: "additional" }],
  loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
    { name: "week", semantic: { role: "week_range", confirmed: true } },
    { name: "topic", semantic: { role: "learning_content", confirmed: true } },
    { name: "refs", semantic: { role: "references", confirmed: true } },
  ] }],
};
const ROW_ID = "row_1";
const TOPIC = "Databases and relational design";
const EDITED_TOPIC = "Instructor-rewritten topic";
const BOOK = { id: "book-1", title: "Database Systems", publishYear: 2024, publisher: "Test Press",
  authors: [{ name: "Author" }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://catalog.example/biblionumber=7101"] };
const CITED_LINE = composeCatalogCitation(BOOK);
const OLD_LINE = "Old, Author. 2019. Pre-existing Book. Press.";

function mappingFor(topic, cell) {
  return {
    contractVersion: CITATION_MAPPING_VERSION, sourceMembership: "weekly",
    rowId: ROW_ID, rowIndex: 0, topicField: "topic", topicHash: topicSnapshotHash(topic), topicText: topic,
    classification: "instructional",
    topics: [{ id: "t1", text: topic, hash: topicSnapshotHash(topic), components: [{ id: "t1:c1", phrase: topic }] }],
    sources: [{ kind: "catalog", sourceId: BOOK.id, bookId: BOOK.id,
      citationId: extractCatalogLinkId(CITED_LINE), title: BOOK.title,
      identityFingerprint: catalogSourceFingerprint(BOOK), role: "credited", campus: true, inBibliography: true }],
    evidence: [{ evidenceId: `e:${BOOK.id}`, sourceId: BOOK.id, basis: "catalog_title",
      contentHash: "c".repeat(64), text: BOOK.title, locator: null }],
    assignments: [{ componentId: "t1:c1", sourceId: BOOK.id, evidenceId: `e:${BOOK.id}`,
      basis: "catalog_title", method: "direct_phrase", quote: BOOK.title }],
    gaps: [], status: "complete", citationCellHash: citationCellHash(cell),
    renderedCell: cell, renderedCitations: [CITED_LINE],
    policyVersion: CITATION_POLICY_VERSION, courseContextHash: null,
    retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false },
  };
}

function fixture() {
  const original = { additional_references: OLD_LINE, learning_plan: [
    { _rowId: ROW_ID, week: "Week 1", topic: "Original topic", refs: "" },
  ] };
  const proposed = structuredClone(original);
  proposed.learning_plan[0].topic = TOPIC;
  const contentProposal = proposalService.createProposal({
    syllabusId: "syllabus-1", actorId: "actor-1", baseUpdatedAt: new Date().toISOString(),
    requestId: "request-1", instruction: "Fill every empty cell", template: STRUCTURE,
    baselineContents: original,
    groups: [{ id: "group_1", operation: "REGENERATE", targetSection: "learning_plan",
      authorization: { mode: "section_rows", targetSection: "learning_plan", fields: ["week", "topic", "refs"] },
      metadata: {},
      changes: structuredClone(proposed.learning_plan) }],
  });
  const plannedRows = structuredClone(proposed);
  plannedRows.learning_plan[0].refs = CITED_LINE;
  plannedRows.learning_plan[0].referenceMapping = mappingFor(TOPIC, CITED_LINE);
  plannedRows.additional_references = [OLD_LINE, CITED_LINE].join("\n");
  return { original, proposed, contentProposal, plannedRows };
}

// --- 1. flag is byte-inert when off ---------------------------------------

test("AI_ASYNC_CITATIONS defaults false; only literal true enables", () => {
  assert.equal(asyncCitationsEnabled({}), false);
  assert.equal(asyncCitationsEnabled({ AI_ASYNC_CITATIONS: "" }), false);
  assert.equal(asyncCitationsEnabled({ AI_ASYNC_CITATIONS: "1" }), false);
  assert.equal(asyncCitationsEnabled({ AI_ASYNC_CITATIONS: "false" }), false);
  assert.equal(asyncCitationsEnabled({ AI_ASYNC_CITATIONS: "TRUE" }), true);
});

test("flag off defers nothing, even on the eligible fill route", () => {
  const { proposed } = fixture();
  const base = { proposedRows: proposed, structure: STRUCTURE, syllabusId: "syllabus-1", freshGeneration: true };
  assert.equal(shouldDeferCitations({ ...base, env: {} }), false);
  assert.equal(shouldDeferCitations({ ...base, env: { AI_ASYNC_CITATIONS: "false" } }), false);
  assert.equal(shouldDeferCitations({ ...base, env: { AI_ASYNC_CITATIONS: "true" } }), true);
  // Bounded edits stay on today's in-pass path even with the flag on.
  assert.equal(shouldDeferCitations({ ...base, env: { AI_ASYNC_CITATIONS: "true" }, freshGeneration: false }), false);
  assert.equal(shouldDeferCitations({ ...base, env: { AI_ASYNC_CITATIONS: "true" }, syllabusId: null }), false);
});

// --- 2. content proposal has no references --------------------------------

test("content proposal carries no citation bindings and empty references cells", () => {
  const { proposed, contentProposal } = fixture();
  assert.equal(proposed.learning_plan[0].refs, "");
  assert.equal(proposed.learning_plan[0].referenceMapping, undefined);
  const group = contentProposal.groups[0];
  assert.equal(group.metadata.referenceMapping, undefined, "no row bindings on the content proposal");
  assert.equal(isReferencesProposal(contentProposal), false);
  assert.equal(group.changes[0].refs, "", "references cell is empty");
});

// --- 3. references proposal built against proposed rows -------------------

test("references proposal is REFINE/cells, references-only, bound to proposed topic", () => {
  const { proposed, contentProposal, plannedRows } = fixture();
  const proposedContents = buildProposedContents(proposed, contentProposal);
  assert.equal(proposedContents.learning_plan[0].topic, TOPIC);
  const referencesProposal = buildReferencesProposal({
    plannedRows, contentProposal, structure: STRUCTURE,
    baselineContents: proposedContents,
  });
  assert.ok(referencesProposal);
  assert.equal(referencesProposal.requestId, undefined, "no requestId collision with the content proposal");
  assert.equal(referencesProposal.groups.length, 1);
  const group = referencesProposal.groups[0];
  assert.equal(group.operation, "REFINE");
  assert.equal(group.authorization.mode, "cells");
  assert.deepEqual(group.authorization.cells, ["0:refs"]);
  assert.deepEqual(Object.keys(group.changes), ["0"]);
  assert.deepEqual(Object.keys(group.changes["0"]), ["refs"], "only the references cell is written");
  assert.equal(group.changes["0"].refs, CITED_LINE);
  assert.equal(group.changes["0"].topic, undefined, "topic text is never rewritten by the references pass");
  assert.equal(group.metadata.referenceMapping[0].rowId, ROW_ID);
  assert.equal(group.metadata.referenceMapping[0].topicHash, topicSnapshotHash(TOPIC));
  assert.notEqual(group.metadata.referenceMapping[0].topicHash, topicSnapshotHash("Original topic"));
  const marker = referencesMarker(referencesProposal);
  assert.equal(marker.phase, PHASE.REFERENCES);
  assert.equal(marker.contentProposalId, contentProposal.proposalId);
  assert.equal(isReferencesProposal(referencesProposal), true);
  assert.notEqual(referencesProposal.proposalId, contentProposal.proposalId);
  assert.equal(group.metadata[MARKER].deferredFromRequestId, "request-1");
});

test("references proposal does not pin topic text but keeps dependency baselines", () => {
  const { original, contentProposal, plannedRows } = fixture();
  const proposedContents = buildProposedContents(original, contentProposal);
  const referencesProposal = buildReferencesProposal({
    plannedRows, contentProposal, structure: STRUCTURE, baselineContents: proposedContents,
  });
  // References-only groups write no topic text: pinning the whole section would
  // 409 before the stale-binding guard could drop an edited week's citation.
  assert.equal(referencesProposal.groups[0].baseline.targetHash, undefined);
  assert.ok(referencesProposal.groups[0].baseline.dependencyHashes,
    "non-target dependencies still participate in the drift guard");
});

// --- 4/5. two applies, then a stale edit between applies ------------------

function applyReferences(baseline, group, proposalRows) {
  const candidate = structuredClone(baseline);
  const { updatedContents } = applyGroupToContents({ contents: candidate, group, structure: STRUCTURE });
  const installed = materializeCitationState(updatedContents, [group], STRUCTURE, baseline, null,
    { dropped: [], proposalRows });
  return { candidate: updatedContents, installed };
}

test("content then references: both applies succeed and the binding installs", () => {
  const { original, contentProposal, plannedRows } = fixture();
  // Apply content first (REGENERATE) on a fresh draft baseline.
  const afterContent = applyGroupToContents({
    contents: structuredClone(original),
    group: contentProposal.groups[0],
    structure: STRUCTURE,
  }).updatedContents;
  assert.equal(afterContent.learning_plan[0].topic, TOPIC);

  const referencesProposal = buildReferencesProposal({
    plannedRows, contentProposal, structure: STRUCTURE,
    baselineContents: structuredClone(afterContent),
  });
  const validation = proposalService.validateProposal(referencesProposal, afterContent, { structure: STRUCTURE });
  assert.deepEqual(validation.errors, [], "second proposal validates against the content-applied draft");
  const { candidate, installed } = applyReferences(afterContent, referencesProposal.groups[0],
    { learning_plan: referencesProposal.groups[0].changes });
  assert.equal(candidate.learning_plan[0].topic, TOPIC, "references apply never rewrites the topic");
  assert.equal(candidate.learning_plan[0].refs, CITED_LINE);
  assert.equal(installed.length, 1, "the binding is installed honestly");
});

test("editing a topic between applies drops the stale citation, no 409", () => {
  const { original, contentProposal, plannedRows } = fixture();
  const afterContent = applyGroupToContents({
    contents: structuredClone(original),
    group: contentProposal.groups[0],
    structure: STRUCTURE,
  }).updatedContents;
  const referencesProposal = buildReferencesProposal({
    plannedRows, contentProposal, structure: STRUCTURE, baselineContents: afterContent,
  });
  // The instructor edits the topic after applying content, before the second apply.
  const edited = structuredClone(afterContent);
  edited.learning_plan[0].topic = EDITED_TOPIC;
  const dropped = [];
  const candidate = structuredClone(edited);
  const { updatedContents } = applyGroupToContents({ contents: candidate, group: referencesProposal.groups[0], structure: STRUCTURE });
  const installed = materializeCitationState(updatedContents, [referencesProposal.groups[0]], STRUCTURE, edited, null,
    { dropped, proposalRows: { learning_plan: referencesProposal.groups[0].changes } });
  assert.equal(installed.length, 0, "stale binding is not installed");
  assert.equal(dropped.length, 1, "the withdrawal is reported honestly");
  assert.equal(updatedContents.learning_plan[0].topic, EDITED_TOPIC, "the instructor's edit survives");
  assert.equal(updatedContents.learning_plan[0].refs, "", "the stale citation is withdrawn, not kept");
  assert.notEqual(updatedContents.learning_plan[0].refs, CITED_LINE);
});

// --- 6. failure path + retry safety ---------------------------------------

test("no citable cells leaves no second proposal; the content proposal stays valid", () => {
  const { proposed, contentProposal } = fixture();
  const referencesProposal = buildReferencesProposal({
    plannedRows: structuredClone(proposed), contentProposal, structure: STRUCTURE,
    baselineContents: structuredClone(proposed),
  });
  assert.equal(referencesProposal, null, "no bindings means no empty references proposal");
  assert.equal(isReferencesProposal(contentProposal), false, "content proposal is untouched and still valid");
});

test("the second proposal is separate on every build; no requestId replay", () => {
  const { proposed, contentProposal, plannedRows } = fixture();
  const proposedContents = buildProposedContents(proposed, contentProposal);
  const a = buildReferencesProposal({ plannedRows, contentProposal, structure: STRUCTURE, baselineContents: proposedContents });
  const b = buildReferencesProposal({ plannedRows, contentProposal, structure: STRUCTURE, baselineContents: proposedContents });
  assert.notEqual(a.proposalId, b.proposalId);
  assert.equal(a.requestId, undefined);
  assert.equal(b.requestId, undefined);
  // A manual retry is a NEW generation request: with no requestId the second
  // proposal can never be mistaken for the content proposal's one-request key.
  assert.notEqual(a.proposalId, contentProposal.proposalId);
  assert.notEqual(b.proposalId, contentProposal.proposalId);
});

test("job state keeps the two proposals separate and additive (off = absent)", () => {
  const legacy = jobStore.createJob({ syllabusId: "s" });
  const legacyView = jobStore.publicView(legacy);
  assert.equal(legacyView.citationsPending, undefined);
  assert.equal(legacyView.referencesProposal, undefined);
  assert.equal(legacyView.citationsError, undefined);

  const job = jobStore.createJob({ syllabusId: "s" });
  jobStore.markCitationsPending(job.id, "prop_content");
  assert.equal(jobStore.publicView(job).citationsPending, true);
  const refs = { proposalId: "prop_refs", groups: [{ id: "group_1" }] };
  jobStore.attachReferencesProposal(job.id, refs);
  const view = jobStore.publicView(job);
  assert.equal(view.citationsPending, undefined, "falsy flags are absent from the public contract");
  assert.equal(view.referencesProposal.proposalId, "prop_refs");
  // Re-attaching replaces; it never creates a second proposal on the job.
  jobStore.attachReferencesProposal(job.id, { ...refs, proposalId: "prop_refs_2" });
  assert.equal(jobStore.publicView(job).referencesProposal.proposalId, "prop_refs_2");
  jobStore.markCitationsFailed(job.id, "provider_error");
  assert.equal(jobStore.publicView(job).citationsError, "provider_error");
});
