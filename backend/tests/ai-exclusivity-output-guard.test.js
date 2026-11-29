"use strict";

// §150 — fail-closed exclusivity at the fresh-generation persistence boundary.
// Offline: durable proposal storage and catalog identity resolution are stubbed;
// every guard, merge and refusal path is real production code.

const test = require("node:test");
const assert = require("node:assert/strict");

const proposalService = require("../src/modules/ai/generation/proposal-service");
const bookLookup = require("../src/modules/book-lookup");
const { persistFreshGenerationProposal, verifyCoreCellOccupancy } = require("../src/modules/ai/generation/fresh-generation-proposal");

const realProposalService = {
  createProposal: proposalService.createProposal,
  validateProposal: proposalService.validateProposal,
  persistProposal: proposalService.persistProposal,
};
const realResolve = bookLookup.resolveCatalogCandidates;
const SELECTED_ID = "sel_1";
const OTHER_ID = "other_1";

function book(id, title, author, publisher, number) {
  return {
    id, title, publishYear: 2022, authors: [{ name: author }], publisher,
    sourceTags: ["CSPC_LIBRARY"],
    sourceUrls: [`https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=${number}`],
  };
}
const SELECTED = book(SELECTED_ID, "Foundations of Computing", "L. Oates", "Academic Press", "111");
const OTHER = book(OTHER_ID, "Operating system concepts", "A. Author", "Campus Press", "222");
const SELECTED_LINE = "Oates, L. 2022. Foundations of Computing. Academic Press. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=111.";
const OTHER_LINE = "Author, A. 2022. Operating system concepts. Campus Press. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=222.";
const RESTYLED_OTHER_LINE = "A. Author. 2022. Operating system concepts. Campus Press. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=222.";

const STRUCTURE = {
  variables: [{ name: "suggested_additional_references", valueSource: "user", resourceContent: "references",
    semantic: { role: "references", confirmed: true } }],
  loops: [{ name: "learning_plan", valueSource: "user", semantic: { role: "learning_plan", confirmed: true }, fields: [
    { name: "week", valueSource: "user", semantic: { role: "week_range", confirmed: true } },
    { name: "topic", valueSource: "user", semantic: { role: "learning_content", confirmed: true } },
    { name: "refs", valueSource: "user", semantic: { role: "references", confirmed: true } },
  ] }],
};

test.before(() => {
  proposalService.createProposal = args => ({ proposalId: "proposal_excl", ...args });
  proposalService.validateProposal = () => ({ valid: true, errors: [] });
  proposalService.persistProposal = async proposal => proposal;
  bookLookup.resolveCatalogCandidates = async ({ citationIds = [], citationTexts = [] } = {}) => {
    const found = new Map();
    for (const id of citationIds) {
      if (id === "b:111") found.set(SELECTED_ID, SELECTED);
      if (id === "b:222") found.set(OTHER_ID, OTHER);
    }
    for (const text of citationTexts) {
      if (/Foundations of Computing/i.test(text)) found.set(SELECTED_ID, SELECTED);
      else if (/Operating system concepts/i.test(text)) found.set(OTHER_ID, OTHER);
    }
    return [...found.values()];
  };
});
test.after(() => {
  Object.assign(proposalService, realProposalService);
  bookLookup.resolveCatalogCandidates = realResolve;
});

function baseline() {
  return {
    suggested_additional_references: "",
    learning_plan: [{ week: "Week 1", topic: "Orientation", refs: "" }],
  };
}

async function persist({ suggestion, currentContents = baseline(), exclusiveBooks = true, priorityBooks = [SELECTED], attachSelectedBookOverride = false, events = [] } = {}) {
  return persistFreshGenerationProposal({
    suggestion, structure: STRUCTURE, currentContents, instruction: "",
    syllabusId: "syl_test", actorId: "user_instructor", exclusiveBooks, priorityBooks,
    attachSelectedBookOverride,
    onEvent: (type, message) => events.push({ type, message }),
  });
}

test("§150: a new non-selected line in suggested_additional_references is refused with a named-line 422", async () => {
  const saved = baseline();
  saved.suggested_additional_references = SELECTED_LINE;
  const suggestion = { suggested_additional_references: `${SELECTED_LINE}\n${OTHER_LINE}`, learning_plan: saved.learning_plan };
  const events = [];
  await assert.rejects(persist({ suggestion, currentContents: saved, events }), error => {
    assert.equal(error.status, 422);
    assert.match(error.message, /suggested_additional_references/);
    assert.match(error.message, /Operating system concepts/);
    assert.match(error.message, /not in the instructor-selected books/);
    assert.equal(events.some(event => event.type === "guard_rejected"), true);
    return true;
  });
});

test("§150: a new non-selected LP cell line is refused with section and row in the 422", async () => {
  const suggestion = { suggested_additional_references: "", learning_plan: [
    { week: "Week 1", topic: "Orientation", refs: OTHER_LINE },
  ] };
  await assert.rejects(persist({ suggestion }), error => {
    assert.equal(error.status, 422);
    assert.match(error.message, /learning_plan/);
    assert.match(error.message, /row 1/);
    assert.match(error.message, /Operating system concepts/);
    assert.equal(error.data.section, "learning_plan");
    assert.equal(error.data.rowIndex, 0);
    assert.equal(error.data.field, "refs");
    return true;
  });
});

test("§150: selected lines persist and prior non-selected lines are retained when restyled", async () => {
  const saved = baseline();
  saved.learning_plan[0].refs = OTHER_LINE;
  const suggestion = {
    suggested_additional_references: SELECTED_LINE,
    learning_plan: [{ week: "Week 1", topic: "Orientation", refs: RESTYLED_OTHER_LINE }],
  };
  const proposal = await persist({ suggestion, currentContents: saved });
  const group = proposal.groups.find(item => item.targetSection === "learning_plan");
  assert.match(group.changes[0].refs, /Operating system concepts/, "a prior identity is kept through a restyle");
  assert.match(group.changes[0].refs, /A\. Author\./, "the restyled line survives");
  assert.match(proposal.groups.find(item => item.targetSection === "suggested_additional_references").changes,
    /Foundations of Computing/);
});

test("§150: exclusive false leaves the same output untouched", async () => {
  const suggestion = { suggested_additional_references: OTHER_LINE, learning_plan: baseline().learning_plan };
  const proposal = await persist({ suggestion, exclusiveBooks: false });
  assert.match(proposal.groups.find(item => item.targetSection === "suggested_additional_references").changes,
    /Operating system concepts/);
});

test("§150: populated-baseline protection is unchanged (field-specific guard is commit 2)", () => {
  const newRow = [{ week: "Week 1", topic: "", refs: "" }];
  assert.throws(() => verifyCoreCellOccupancy({ changes: newRow, baselineRows: [],
    fields: STRUCTURE.loops[0].fields, referencesField: "refs", section: "learning_plan" }), /empty required cells/);
  const savedRow = [{ week: "Week 1", topic: "", refs: "" }];
  verifyCoreCellOccupancy({ changes: savedRow, baselineRows: [{ topic: "Saved topic" }],
    fields: STRUCTURE.loops[0].fields, referencesField: "refs", section: "learning_plan" });
  assert.equal(savedRow[0].topic, "Saved topic", "a blank generated cell still repairs from a populated baseline");
});

test("§151: the live fresh proposal carries the per-week override at proposal level", async () => {
  // The generation job returns the in-memory proposal, not the DB record. A
  // question attached only to group metadata would therefore be invisible to
  // the live card until a reload re-read the row (fromRecord derives it).
  const row = {
    week: "Week 1", topic: "Course Orientation and Responsible AI Use", refs: "",
    referenceReview: {
      rowIndex: 0, rowStatus: "unsupported", status: "needs_review",
      suitableReadings: [{ sourceId: SELECTED_ID, title: SELECTED.title, verdict: "not_suitable", reason: "different instructional meaning" }],
    },
  };
  const stubbedCreate = proposalService.createProposal;
  proposalService.createProposal = realProposalService.createProposal;
  let proposal;
  try {
    proposal = await persist({
      suggestion: { suggested_additional_references: "", learning_plan: [row] },
      attachSelectedBookOverride: true,
    });
  } finally {
    proposalService.createProposal = stubbedCreate;
  }
  assert.equal(proposal.clarification?.kind, "unsupported_selection");
  assert.deepEqual(proposal.clarification?.targets?.map(target => target.bookIds), [[SELECTED_ID]]);
  const group = proposal.groups.find(item => item.targetSection === "learning_plan");
  assert.equal(group.metadata.clarification?.kind, "unsupported_selection", "the durable group metadata still carries it");
});
