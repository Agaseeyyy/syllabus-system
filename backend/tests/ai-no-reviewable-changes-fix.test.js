"use strict";

// Regression gate for the "no reviewable changes" defect on every-week
// citation instructions. Offline: the durable proposal boundary is stubbed,
// every drop/reason/merge decision is the real production code.

const test = require("node:test");
const assert = require("node:assert/strict");

const proposalService = require("../src/modules/ai/generation/proposal-service");
const {
  persistFreshGenerationProposal, mergeRegeneratedRow, verifyCoreCellOccupancy,
  effectiveExcludeSections, retainExistingCitationLines, DROP_REASONS,
} = require("../src/modules/ai/generation/fresh-generation-proposal");
const { NO_CHANGE_MESSAGE } = require("../src/modules/ai/generation/no-op");

const realProposalService = {
  createProposal: proposalService.createProposal,
  validateProposal: proposalService.validateProposal,
  persistProposal: proposalService.persistProposal,
};
test.before(() => {
  proposalService.createProposal = (args) => ({ proposalId: "proposal_test", ...args });
  proposalService.validateProposal = () => ({ valid: true, errors: [] });
  proposalService.persistProposal = async (proposal) => proposal;
});
test.after(() => Object.assign(proposalService, realProposalService));

const STRUCTURE = {
  variables: [],
  loops: [{
    name: "learning_plan",
    semantic: { role: "learning_plan", confirmed: true },
    binding: "table_instruction",
    minRows: 1,
    fields: [
      { name: "week", binding: "week_range" },
      { name: "topic", binding: "learning_content" },
      { name: "row_type", binding: "care_week_flag" },
      { name: "references", binding: "references" },
    ],
  }],
};
const WEEK17 = "Łukasz Sułkowski et al. 2026. Research Ethics, Integrity, and Transparency. Routledge eBooks. https://api.taylorfrancis.com/content/books/mono/download?identifierName=doi&identifierValue=10.4324/9781003790280&type=googlepdf.";
const OATES = "Oates, L. 2022. Foundations of Computing. Academic Press.";
const FLORES = "Flores, R. 2023. Research Methods in Practice. Campus Press.";

function baseline({ withWeek17 = true } = {}) {
  return {
    learning_plan: [
      { week: "Week 6-7", topic: "Algorithms", row_type: "normal", references: "" },
      { week: "Week 13-14", topic: "Databases", row_type: "normal", references: OATES },
      { ...(withWeek17 ? { week: "Week 17", topic: "Concept paper", row_type: "normal", references: WEEK17 } : {}) },
      { week: "Week 18", topic: "Capstone", row_type: "normal", references: FLORES },
    ].filter(Boolean),
  };
}

function candidate({ unavailableWeek17 = false, allCited = false } = {}) {
  const saved = baseline();
  return { learning_plan: saved.learning_plan.map((row, index) => ({
    ...row,
    // The planner materialized new citations into previously empty weeks and
    // appended to populated ones; an "unavailable" Week 17 round emitted "".
    references: allCited ? row.references
      : index === 0 ? OATES
        : index === 1 ? `${OATES}\n\n${FLORES}`
          : row.week === "Week 17" && unavailableWeek17 ? ""
            : row.references,
  })) };
}

async function persist(overrides = {}) {
  return persistFreshGenerationProposal({
    suggestion: candidate(), structure: STRUCTURE, currentContents: baseline(),
    instruction: "Add reference citations for every week in the learning plan.",
    syllabusId: "syl_test", actorId: "user_instructor",
    ...overrides,
  });
}

// ---------------------------------------------------------------------------
// FIX 1 — exclusion derived from emitted groups, not the ownership constraint
// ---------------------------------------------------------------------------

test("effectiveExcludeSections: regenerate-only run excludes nothing", () => {
  assert.deepEqual(effectiveExcludeSections({ excludeSections: ["learning_plan"], priorGroups: [] }), []);
  assert.deepEqual(effectiveExcludeSections({ excludeSections: ["learning_plan", "notes"], priorGroups: [] }), []);
});

test("effectiveExcludeSections: a genuine multi-engine run keeps its exclusions", () => {
  const priorGroups = [{ id: "group_1", targetSection: "learning_plan" }];
  assert.deepEqual(effectiveExcludeSections({ excludeSections: ["learning_plan"], priorGroups }), ["learning_plan"]);
  // Only the section an ops group actually emitted is excluded; an unwritten
  // ownership entry is not silently dropped from the fresh proposal.
  assert.deepEqual(effectiveExcludeSections({ excludeSections: ["learning_plan", "notes"], priorGroups }), ["learning_plan"]);
});

test("the building block: an ops-owned section with no ops group still produces a reviewable group", async () => {
  // Mirrors the service: the ownership constraint is narrowed by the groups
  // the bounded engine emitted before it is handed to this builder.
  const priorGroups = [];
  const excludeSections = effectiveExcludeSections({ excludeSections: ["learning_plan"], priorGroups });
  const proposal = await persist({ excludeSections, priorGroups });
  assert.ok(proposal.groups?.length === 1, "the generated learning_plan group survives");
  assert.equal(proposal.groups[0].targetSection, "learning_plan");
  assert.equal(proposal.groups[0].operation, "REGENERATE");
  assert.equal(proposal.groups[0].authorization.mode, "section_rows");
  assert.ok(proposal.groups[0].metadata.referenceMapping === undefined || Array.isArray(proposal.groups[0].metadata.referenceMapping));
});

test("multi-engine regression: an ops-owned section WITH an ops group is still excluded", async () => {
  const priorGroups = [{ id: "group_ops", targetSection: "learning_plan", operation: "REFINE",
    authorization: { mode: "semantic_update" }, changes: [], metadata: {} }];
  const proposal = await persist({ excludeSections: ["learning_plan"], priorGroups });
  assert.equal(proposal.groups.length, 1, "only the ops group survives");
  assert.equal(proposal.groups[0].operation, "REFINE", "no second fresh group double-writes the section");
  assert.equal(proposal.groups[0].metadata?.freshGeneration, undefined);
});

// ---------------------------------------------------------------------------
// FIX 2 — §79 line-level retention, including the Week-17 deletion
// ---------------------------------------------------------------------------

test("§79: a blanked Week-17 citation is restored byte-for-byte in the proposal", async () => {
  const proposal = await persist({
    suggestion: candidate({ unavailableWeek17: true }),
    excludeSections: [], priorGroups: [],
  });
  const week17 = proposal.groups[0].changes.find(row => row.week === "Week 17");
  assert.equal(week17.references, WEEK17, "the saved 224-char citation is byte-identical");
  assert.equal(week17.references.length, 224);
  // Genuine additions to other weeks still land.
  assert.equal(proposal.groups[0].changes.find(row => row.week === "Week 6-7").references, OATES);
  assert.match(proposal.groups[0].changes.find(row => row.week === "Week 13-14").references, /Flores/);
});

test("§79: partial drops retain saved lines and keep newly added lines", () => {
  const saved = `${WEEK17}\n\n${OATES}`;
  const generated = `${OATES}\n\n${FLORES}`;
  const retained = retainExistingCitationLines({ candidate: generated, saved });
  assert.ok(retained.includes(WEEK17), "the saved Week-17 line survives a partial candidate drop");
  assert.ok(retained.includes(OATES), "a shared line is not duplicated");
  assert.ok(retained.includes(FLORES), "the new line is still added");
});

test("§79: explicit removal still permits clearing a populated reference cell", async () => {
  const merged = mergeRegeneratedRow({
    row: { week: "Week 17", topic: "Concept paper", row_type: "normal", references: "" },
    baseline: { week: "Week 17", topic: "Concept paper", row_type: "normal", references: WEEK17 },
    fields: STRUCTURE.loops[0].fields, referencesField: "references", explicitRemoval: true,
  });
  assert.equal(merged.references, "");
  assert.equal(retainExistingCitationLines({ candidate: "", saved: WEEK17, explicitRemoval: true }), "");
});

test("§79: a new/empty week keeps blank references; no content is invented", () => {
  const changes = [{ week: "Week 1", references: "" }];
  verifyCoreCellOccupancy({ changes, baselineRows: [{ week: "Week 1", references: "" }],
    fields: STRUCTURE.loops[0].fields, referencesField: "references", section: "learning_plan" });
  assert.equal(changes[0].references, "");
});

// ---------------------------------------------------------------------------
// FIX 3 — named drop reasons and the honest no-op terminal
// ---------------------------------------------------------------------------

test("named drop reasons are a stable enum", () => {
  assert.deepEqual({ ...DROP_REASONS }, {
    SECTION_EXCLUDED_FOR_OPS_ENGINE: "section_excluded_for_ops_engine",
    SECTION_UNCHANGED_VS_BASELINE: "section_unchanged_vs_baseline",
    NO_SECTIONS_GENERATED: "no_sections_generated",
    NO_REVIEWABLE_CHANGES: "no_reviewable_changes",
    NO_CHANGES: "no_changes",
  });
});

test("fully-cited baseline: honest no_changes naming what was checked, not a 422", async () => {
  const saved = baseline();
  const outcome = await persist({
    suggestion: structuredClone(saved), currentContents: saved,
    excludeSections: [], priorGroups: [],
  });
  assert.equal(outcome.noChanges, true);
  assert.match(outcome.message, /^No changes were requested/);
  assert.ok(outcome.message.startsWith(NO_CHANGE_MESSAGE));
  assert.match(outcome.message, /learning_plan/);
  assert.match(outcome.message, /section_unchanged_vs_baseline/);
});

test("no generated section: named no_sections_generated reason, never the bare generic copy", async () => {
  await assert.rejects(persist({ suggestion: {}, excludeSections: [], priorGroups: [] }), error => {
    assert.equal(error.dropReason, DROP_REASONS.NO_SECTIONS_GENERATED);
    assert.match(error.message, /no_sections_generated/);
    return true;
  });
});

test("a selected-book add with no reviewable group keeps its named refusal", async () => {
  const saved = baseline();
  await assert.rejects(persist({
    suggestion: structuredClone(saved), currentContents: saved,
    excludeSections: [], priorGroups: [],
    selectionIntent: { referenceAction: "add", selectedBookIds: ["b1"], targetSections: ["learning_plan"] },
  }), error => {
    assert.match(error.message, /selected book was not added/);
    assert.match(error.message, /learning_plan/);
    return true;
  });
});

test("mixed drop reasons (unchanged LP + untouched template section) give the honest no_changes terminal", async () => {
  const saved = baseline();
  const mixedStructure = {
    variables: [{ name: "course_outline", semantic: { role: "course_outline", confirmed: true }, binding: "section_text" }],
    loops: STRUCTURE.loops,
  };
  const outcome = await persist({
    structure: mixedStructure, suggestion: structuredClone(saved), currentContents: saved,
    excludeSections: [], priorGroups: [],
    instruction: "Add reference citations for every week in the learning plan.",
  });
  assert.equal(outcome.noChanges, true);
  assert.equal(outcome.message, "No additional references could be verified for the remaining weeks; existing citations were preserved.");
  assert.equal(outcome.reasonCode, DROP_REASONS.NO_CHANGES);
  assert.doesNotMatch(outcome.message, /made no edits/);
});

test("an excluded section in the mixed reasons still keeps the original 422 semantics", async () => {
  const saved = baseline();
  const mixedStructure = {
    variables: [{ name: "course_outline", semantic: { role: "course_outline", confirmed: true }, binding: "section_text" }],
    loops: STRUCTURE.loops,
  };
  await assert.rejects(persist({
    structure: mixedStructure, suggestion: { ...structuredClone(saved), course_outline: "unchanged" },
    currentContents: saved, excludeSections: ["course_outline"], priorGroups: [],
  }), error => {
    assert.match(error.message, /made no edits/);
    return true;
  });
});
