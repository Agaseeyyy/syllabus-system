"use strict";

// §151 — compact per-week instructor override for exclusive full/auto runs.
// The question is derived only from the proposal's own evidence review, and
// the override gate is scoped to one answered (row, book set) target.

const test = require("node:test");
const assert = require("node:assert/strict");
const { prisma } = require("../src/shared/lib/db");
const { buildSelectedBookOverrideQuestion, scopedRowsFromOverrideWeek } = require("../src/modules/ai/generation/reference-postprocess");
const { validateOverrideEvidenceForBooks } = require("../src/modules/ai/ai.controller");
const {
  targetedSelectedBookOverride, freshSelectedBookOverride,
  composeIntentProposalGroups, attachSelectedBookOverrideQuestion,
} = require("../src/modules/ai/ai.service");
const { clarificationFromGroups } = require("../src/modules/ai/generation/proposal-service");

const OPTIONS = ["exclude", "move_to_additional", "include_anyway"];
const books = [
  { id: "html", title: "HTML" },
  { id: "git", title: "Beginning Git and GitHub" },
  { id: "js", title: "JavaScript" },
];

function review(rowIndex, readings) {
  return { rowIndex, rowStatus: "unsupported", status: "needs_review", suitableReadings: readings };
}
function reading(sourceId, title, verdict) {
  return { sourceId, title, verdict, reason: "reviewed as different instructional meaning" };
}
function group() {
  return {
    targetSection: "learning_plan",
    changes: [{ time_frame: "<p>Week 1 (5 hrs)</p>" }, {}, { time_frame: "<p>Weeks 13-14 (10 hrs)</p>" }],
    metadata: {
      referenceReview: [
        review(0, [reading("html", "HTML", "not_suitable"), reading("git", "Beginning Git", "suitable_reading")]),
        review(1, [reading("js", "JavaScript", "unavailable")]),
        review(2, [reading("html", "HTML", "not_suitable"), reading("js", "JavaScript", "not_suitable")]),
      ],
      referenceMapping: [
        { rowIndex: 0, sources: [{ bookId: "git", title: "Beginning Git" }] },
        { rowIndex: 1, sources: [] },
        { rowIndex: 2, sources: [] },
      ],
    },
  };
}

test("builder emits one target per unsupported week with only judged, unsupported selected books", () => {
  const question = buildSelectedBookOverrideQuestion({ exclusiveBooks: true, selectedBooks: books, groups: [group()] });
  assert.equal(question.kind, "unsupported_selection");
  assert.equal(question.reason, "requested_addition_count_unmet");
  assert.deepEqual(question.options, OPTIONS);
  assert.equal(question.selectionSource, "instructor");
  assert.deepEqual(question.targets.map(({ rowIndex, week, bookIds }) => ({ rowIndex, week, bookIds })), [
    { rowIndex: 0, week: "Week 1", bookIds: ["html"] },
    { rowIndex: 1, week: "Row 2", bookIds: ["js"] },
    { rowIndex: 2, week: "Weeks 13-14", bookIds: ["html", "js"] },
  ]);
  assert.equal(question.titles.html, "HTML");
  assert.deepEqual(question.supportedBookIds, ["git"], "a credited selected book is never a target");
  assert.deepEqual(question.bookIds, ["html", "js", "html", "js"].filter((id, i, all) => all.indexOf(id) === i));
});

test("week scoping follows the answered week across regenerated row shifts", () => {
  const rows = [
    { time_frame: "<p>Week 1</p>" }, { time_frame: "<p>Weeks 2-3</p>" },
    { time_frame: "<p>Week 13</p>" }, { time_frame: "<p>Weeks 14-15</p>" },
  ];
  assert.deepEqual(scopedRowsFromOverrideWeek({ week: "Week 13", rows, weekField: "time_frame" }), [2]);
  assert.deepEqual(scopedRowsFromOverrideWeek({ week: "Weeks 2-3", rows, weekField: "time_frame" }), [1]);
  assert.deepEqual(scopedRowsFromOverrideWeek({ week: "all weeks", rows, weekField: "time_frame" }), []);
});

test("builder is empty for non-exclusive runs, no selection, or no unsupported selected books", () => {
  assert.equal(buildSelectedBookOverrideQuestion({ exclusiveBooks: false, selectedBooks: books, groups: [group()] }), null);
  assert.equal(buildSelectedBookOverrideQuestion({ exclusiveBooks: true, selectedBooks: [], groups: [group()] }), null);
  const supportedOnly = { metadata: { referenceReview: [review(0, [reading("html", "HTML", "suitable_reading")])] } };
  assert.equal(buildSelectedBookOverrideQuestion({ exclusiveBooks: true, selectedBooks: books, groups: [supportedOnly] }), null);
  const candidateOnly = { metadata: { referenceReview: [review(0, [reading("catalog-candidate", "Other", "not_suitable")])] } };
  assert.equal(buildSelectedBookOverrideQuestion({ exclusiveBooks: true, selectedBooks: books, groups: [candidateOnly] }), null);
});

function targetQuestion(answers = []) {
  return {
    kind: "unsupported_selection",
    bookIds: ["html", "js"],
    supportedBookIds: ["git"],
    reason: "requested_addition_count_unmet",
    options: OPTIONS,
    targets: [
      { rowIndex: 0, week: "Week 1", bookIds: ["html"], titles: { html: "HTML" } },
      { rowIndex: 2, week: "Weeks 13-14", bookIds: ["js"], titles: { js: "JavaScript" } },
    ],
    answers,
    resolved: false,
    resolvedOption: null,
  };
}

function mockPending(question, seen = {}) {
  const original = prisma.syllabusAiUpdate.findMany;
  prisma.syllabusAiUpdate.findMany = async (args) => {
    seen.where = args.where;
    return question
      ? [{ id: "prop_pending", syllabusId: "draft", actorId: "instructor", status: "PROPOSED", groups: [{ metadata: { clarification: question } }] }]
      : [];
  };
  return () => { prisma.syllabusAiUpdate.findMany = original; };
}

const includeAnswer = { rowIndex: 0, bookIds: ["html"], option: "include_anyway", resolvedAt: "2026-11-27T00:00:00.000Z" };

test("a valid answered target lifts the gate only for its exact books and row", async () => {
  const restore = mockPending(targetQuestion([includeAnswer]));
  try {
    assert.deepEqual(
      await validateOverrideEvidenceForBooks({
        syllabusId: "draft", actorId: "instructor", requested: ["html"],
        target: { rowIndex: 0, bookIds: ["html"] },
      }),
      ["html"],
    );
  } finally { restore(); }
});

test("wrong week, wrong book, partial set, or a global request are all refused", async () => {
  const restore = mockPending(targetQuestion([includeAnswer]));
  const cases = [
    { requested: ["js"], target: { rowIndex: 0, bookIds: ["js"] }, label: "unflagged book on the answered row" },
    { requested: ["html"], target: { rowIndex: 2, bookIds: ["html"] }, label: "book on a different row" },
    { requested: ["html"], target: { rowIndex: 0, bookIds: ["html", "js"] }, label: "widened target" },
    { requested: ["html"], target: null, label: "global request" },
  ];
  try {
    for (const item of cases) {
      await assert.rejects(
        validateOverrideEvidenceForBooks({ syllabusId: "draft", actorId: "instructor", requested: item.requested, target: item.target }),
        (error) => {
          assert.equal(error.status, 400, item.label);
          assert.equal(error.data.reasonCode, "OVERRIDE_OUT_OF_SCOPE", item.label);
          return true;
        },
      );
    }
  } finally { restore(); }
});

test("an override requires the current proposal of this draft and instructor", async () => {
  const seen = {};
  const restore = mockPending(targetQuestion([includeAnswer]), seen);
  try {
    await validateOverrideEvidenceForBooks({
      syllabusId: "draft", actorId: "instructor", requested: ["html"],
      target: { rowIndex: 0, bookIds: ["html"] },
    });
    assert.deepEqual(seen.where, { syllabusId: "draft", status: "PROPOSED", actorId: "instructor" });
    await assert.rejects(
      validateOverrideEvidenceForBooks({
        syllabusId: undefined, actorId: "instructor", requested: ["html"],
        target: { rowIndex: 0, bookIds: ["html"] },
      }),
      /no pending clarification answered with include_anyway/,
    );
  } finally { restore(); }
});

test("a per-target answer is persisted without resolving the other weeks", async () => {
  const { resolveProposalClarification } = require("../src/modules/ai/generation/proposal-service");
  const record = {
    id: "prop_answer", syllabusId: "draft", actorId: "instructor", status: "PROPOSED",
    groups: [{ id: "g", targetSection: "learning_plan", metadata: { clarification: targetQuestion() } }],
  };
  let written;
  const originalFind = prisma.syllabusAiUpdate.findUnique;
  const originalUpdate = prisma.syllabusAiUpdate.update;
  prisma.syllabusAiUpdate.findUnique = async () => record;
  prisma.syllabusAiUpdate.update = async (args) => { written = args; return { ...record, groups: args.data.groups }; };
  try {
    const result = await resolveProposalClarification({
      syllabusId: "draft", proposalId: "prop_answer", actorId: "instructor", option: "include_anyway",
      target: { rowIndex: 0, bookIds: ["html"] },
    });
    assert.equal(result.targetResolved, true);
    const stored = written.data.groups[0].metadata.clarification;
    assert.notEqual(stored.resolved, true, "other targets stay answerable");
    assert.equal(stored.answers.length, 1);
    assert.equal(stored.answers[0].option, "include_anyway");
    assert.deepEqual(stored.answers[0].bookIds, ["html"]);
    assert.equal(stored.targets.length, 2);
    await assert.rejects(
      resolveProposalClarification({
        syllabusId: "draft", proposalId: "prop_answer", actorId: "instructor", option: "exclude",
        target: { rowIndex: 8, bookIds: ["html"] },
      }),
      (error) => error.data?.reasonCode === "OVERRIDE_OUT_OF_SCOPE",
    );
  } finally {
    prisma.syllabusAiUpdate.findUnique = originalFind;
    prisma.syllabusAiUpdate.update = originalUpdate;
  }
});

test("targeted scope attaches the override question only for exclusive runs with no follow-up target", () => {
  assert.equal(targetedSelectedBookOverride({ exclusiveBooks: true, overrideTarget: null }), true);
  assert.equal(
    targetedSelectedBookOverride({ exclusiveBooks: true, overrideTarget: { rowIndex: 0, bookIds: ["html"] } }),
    false,
    "an override follow-up must not re-ask the card it is answering",
  );
  assert.equal(targetedSelectedBookOverride({ exclusiveBooks: false, overrideTarget: null }), false);
  assert.equal(targetedSelectedBookOverride(), false);
});

test("targeted persistence forwards the override inputs, repaired suggestion, and reference review", async () => {
  const freshModule = require("../src/modules/ai/generation/fresh-generation-proposal");
  const repairModule = require("../src/modules/ai/generation/blank-cell-repair");
  const originalPersist = freshModule.persistFreshGenerationProposal;
  const originalRepair = repairModule.repairBlankGeneratedCells;
  const servicePath = require.resolve("../src/modules/ai/ai.service");
  const cachedService = require.cache[servicePath];
  const suggestion = {
    learning_plan: [{
      week: "Week 1", topic: "Orientation", desired_learning_outcomes: "",
      assessment_tasks: "Quiz",
      referenceReview: [review(0, [reading("html", "HTML", "not_suitable")])],
      referenceMapping: [{ rowIndex: 0, sources: [] }],
    }],
  };
  const missing = [{ section: "learning_plan", rowIndex: 0, field: "desired_learning_outcomes" }];
  const repairedSuggestion = repairModule.applyRepairValues({
    suggestion, missing,
    repairs: [{ section: "learning_plan", rowIndex: 0, field: "desired_learning_outcomes", value: "Repaired outcome." }],
  }).suggestion;
  let captured = null;
  freshModule.persistFreshGenerationProposal = async args => {
    captured = args;
    return { groups: [] };
  };
  repairModule.repairBlankGeneratedCells = async () => ({
    suggestion: repairedSuggestion, missing,
    applied: ["learning_plan\u00000\u0000desired_learning_outcomes"], unresolved: [],
  });
  delete require.cache[servicePath];
  try {
    const { persistWithBlankCellRepair } = require(servicePath);
    await persistWithBlankCellRepair({
      persistArgs: {
        suggestion, structure: { variables: [], loops: [] }, currentContents: {},
        exclusiveBooks: true, priorityBooks: books,
        attachSelectedBookOverride: targetedSelectedBookOverride({ exclusiveBooks: true, overrideTarget: null }),
      },
      modelArgs: {},
    });
    assert.equal(captured.attachSelectedBookOverride, true);
    assert.equal(captured.exclusiveBooks, true);
    assert.deepEqual(captured.priorityBooks, books);
    assert.equal(captured.suggestion, repairedSuggestion, "the repaired suggestion reaches persistence");
    assert.equal(captured.suggestion.learning_plan[0].desired_learning_outcomes, "Repaired outcome.");
    assert.deepEqual(
      captured.suggestion.learning_plan[0].referenceReview,
      suggestion.learning_plan[0].referenceReview,
      "referenceReview survives the repair handoff",
    );
    assert.deepEqual(captured.suggestion.learning_plan[0].referenceMapping,
      suggestion.learning_plan[0].referenceMapping);
  } finally {
    freshModule.persistFreshGenerationProposal = originalPersist;
    repairModule.repairBlankGeneratedCells = originalRepair;
    if (cachedService) require.cache[servicePath] = cachedService;
    else delete require.cache[servicePath];
  }
});

test("P0: coordinated chunked runs opt into the per-week card; full/auto and targeted helpers keep their contracts", () => {
  assert.equal(freshSelectedBookOverride({ wholeFullGeneration: true, exclusiveBooks: true }), true);
  assert.equal(freshSelectedBookOverride({ coordinatedGeneration: true, exclusiveBooks: true }), true);
  assert.equal(freshSelectedBookOverride({ wholeFullGeneration: true, coordinatedGeneration: true, exclusiveBooks: true }), true);
  assert.equal(freshSelectedBookOverride({ coordinatedGeneration: true, exclusiveBooks: false }), false);
  assert.equal(freshSelectedBookOverride({ wholeFullGeneration: true, exclusiveBooks: false }), false);
  assert.equal(freshSelectedBookOverride({
    coordinatedGeneration: true, exclusiveBooks: true,
    overrideTarget: { rowIndex: 0, bookIds: ["html"] },
  }), false);
  assert.equal(targetedSelectedBookOverride({ exclusiveBooks: true }), true);
  assert.equal(targetedSelectedBookOverride({
    exclusiveBooks: true, overrideTarget: { rowIndex: 0, bookIds: ["html"] },
  }), false);
});

test("P3: a later target question outranks an earlier set-level question; two target questions keep the first", () => {
  const setLevel = { ...targetQuestion(), targets: undefined };
  const target = targetQuestion();
  const laterTarget = {
    ...targetQuestion(),
    targets: [{ rowIndex: 9, week: "Week 9", bookIds: ["html"], titles: { html: "HTML" } }],
  };
  const chosen = clarificationFromGroups([
    { metadata: { clarification: setLevel } },
    { metadata: { clarification: target } },
  ]);
  assert.deepEqual(chosen.targets, target.targets, "the later target question wins");
  const firstTargetWins = clarificationFromGroups([
    { metadata: { clarification: target } },
    { metadata: { clarification: laterTarget } },
  ]);
  assert.deepEqual(firstTargetWins.targets, target.targets, "the first target question wins, without merging duplicates");
  const onlySetLevel = clarificationFromGroups([{ metadata: { clarification: setLevel } }]);
  assert.equal(onlySetLevel.targets, undefined, "without a target question, the set-level question is unchanged");
  assert.deepEqual(onlySetLevel.bookIds, setLevel.bookIds);
});

test("P1: intent composition rebuilds finalized groups and attaches the per-week question", () => {
  const reviewable = [group()];
  const prior = { id: "prior", targetSection: "assessment_tasks", operation: "REFINE", changes: {}, metadata: {} };
  // The finalizer mutates reviewable metadata after the old snapshot point.
  reviewable[0].metadata = { ...reviewable[0].metadata, contextReadKeys: ["course_outline"] };
  const composed = composeIntentProposalGroups({
    priorGroups: [prior], reviewable, groups: reviewable, semanticPlan: true,
  });
  assert.deepEqual(composed.map(item => item.id), ["group_1", "group_2"]);
  assert.deepEqual(composed.map(item => item.targetSection), ["assessment_tasks", "learning_plan"]);
  assert.deepEqual(composed[1].metadata.contextReadKeys, ["course_outline"],
    "the rebuilt group carries the post-finalize metadata");
  const question = attachSelectedBookOverrideQuestion({
    groups: composed, selectedBooks: books, exclusiveBooks: true, enabled: true,
  });
  assert.ok(question?.targets?.length > 0);
  assert.deepEqual(composed[1].metadata.clarification, question,
    "the target question is attached to the review-bearing group actually persisted");
  assert.deepEqual(clarificationFromGroups(composed).targets, question.targets,
    "the attached target question hydrates from the persisted groups");
  assert.equal(attachSelectedBookOverrideQuestion({
    groups: composed, selectedBooks: books, exclusiveBooks: true, enabled: false,
  }), null, "a targeted override follow-up attaches nothing");
  assert.equal(attachSelectedBookOverrideQuestion({
    groups: composed, selectedBooks: books, exclusiveBooks: false, enabled: true,
  }), null, "non-exclusive runs attach nothing");
});

test("P1: a target question replaces an existing set-level question on the review-bearing owner", () => {
  const owner = group();
  owner.metadata = {
    ...owner.metadata,
    clarification: { ...targetQuestion(), targets: undefined },
  };
  const question = attachSelectedBookOverrideQuestion({
    groups: [owner], selectedBooks: books, exclusiveBooks: true, enabled: true,
  });
  assert.ok(question?.targets?.length > 0);
  assert.deepEqual(owner.metadata.clarification, question);
  assert.ok(owner.metadata.clarification.targets.length > 0);
});
