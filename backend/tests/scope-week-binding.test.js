"use strict";

// §72 — deterministic, selection-aware week/section target binding.
//
// The user's bare "reword the topic for week 3" with learning_plan selected
// used to produce a scope_conflict on course_outline: the old W4 guard treated
// every week-bearing section as if the instructor had named it, then crossed
// that with the classifier's "topic → course_outline" guess. These pin the six
// required behaviors without a live model or a database.

const test = require("node:test");
const assert = require("node:assert/strict");

const { resolveRequestStrategy, narrowAutoRouteToNamedBinding } = require("../src/modules/ai/generation/request-strategy");

// Both a Course Outline and a Learning Plan carry mapped week columns, so a
// bare "week 3" resolves to rows in BOTH unless binding chooses one.
const structure = {
  sectionOrder: ["course_outline", "learning_plan", "course_outcomes"],
  variables: [{
    name: "course_outcomes", label: "IV. COURSE OUTCOMES", aiConfig: { enabled: true },
    semantic: { confirmed: true, role: "course_outcomes" },
    fields: [{ name: "outcome", binding: "course_outcome", semantic: { role: "course_outcome" } }],
  }],
  loops: [
    {
      name: "course_outline", label: "IV. COURSE OUTLINE", aiConfig: { enabled: true },
      semantic: { confirmed: true, role: "course_outline" },
      fields: [
        { name: "week", binding: "week_range", semantic: { role: "week_range" } },
        { name: "topic", binding: "learning_content", semantic: { role: "learning_content" } },
      ],
    },
    {
      name: "learning_plan", label: "V. LEARNING PLAN", aiConfig: { enabled: true },
      semantic: { confirmed: true, role: "learning_plan" },
      fields: [
        { name: "week", binding: "week_range", semantic: { role: "week_range" } },
        { name: "topic", binding: "learning_content", semantic: { role: "learning_content" } },
      ],
    },
  ],
};

const currentContents = {
  course_outline: [
    { week: "Week 1", topic: "Intro" },
    { week: "Week 3", topic: "Outline topic three" },
    { week: "Week 5", topic: "Outline topic five" },
  ],
  learning_plan: [
    { week: "Week 1", topic: "Plan week one" },
    { week: "Week 3", topic: "Plan topic three" },
    { week: "Week 5", topic: "Plan topic five" },
  ],
  course_outcomes: [{ outcome: "CO1. Explain networking fundamentals." }],
};

function classification(overrides = {}) {
  return {
    coverage: "targets",
    wholeDocumentEvidence: null,
    // The live misread: the word "topic" is mapped to the outline.
    targets: [{ phrase: "topic", keys: ["course_outline"], fieldKeys: [] }],
    namedEntities: [],
    excludedKeys: [],
    unresolvedTargets: [],
    action: "edit",
    requestedTermWeeks: null,
    referenceActions: [],
    referenceSourcePolicy: "catalog_verified",
    existingContentPolicy: "preserve_existing",
    fillMissingRequested: false,
    fillMissingScope: "targets",
    preserveExplicit: false,
    confidence: 0.9,
    ...overrides,
  };
}

async function resolve({ instruction, mode = "segment", includeKeys, strategyResponse,
  structureOverride = structure, contentsOverride = currentContents }) {
  return resolveRequestStrategy({
    instruction,
    mode,
    targetSection: undefined,
    includeKeys,
    currentContents: contentsOverride,
    structure: structureOverride,
    course: { title: "Networking 2", courseCode: "IT 316" },
    llmModel: {},
    callModel: async () => strategyResponse,
  });
}

test("week-only + selected learning_plan binds to the plan and its week-3 row, no outline conflict", async () => {
  const result = await resolve({
    instruction: "reword the topic for week 3",
    includeKeys: ["learning_plan"],
    strategyResponse: classification(),
  });
  assert.equal(result.requiresClarification ?? false, false, result.clarificationPrompt ?? "");
  assert.equal(result.effectiveBinding.basis, "week_selected");
  assert.deepEqual(result.effectiveBinding.keys, ["learning_plan"]);
  assert.deepEqual(result.scopeKeys, ["learning_plan"]);
  assert.equal(result.scopeKeys.includes("course_outline"), false);
  assert.deepEqual(result.scopedRowIndices, { learning_plan: [1] }, "only the week-3 row is writable");
  assert.equal(result.strategy, "operations");
});

test("week-only + selected course_outline binds to the outline, not the plan", async () => {
  const result = await resolve({
    instruction: "reword the topic for week 3",
    includeKeys: ["course_outline"],
    strategyResponse: classification(),
  });
  assert.equal(result.requiresClarification ?? false, false, result.clarificationPrompt ?? "");
  assert.equal(result.effectiveBinding.basis, "week_selected");
  assert.deepEqual(result.scopeKeys, ["course_outline"]);
  assert.deepEqual(result.scopedRowIndices, { course_outline: [1] });
});

test("week-only + no selection with two mapped candidates asks a named section_choice, never defaults to learning_plan", async () => {
  const result = await resolve({
    instruction: "reword the topic for week 3",
    mode: "full",
    strategyResponse: classification(),
  });
  assert.equal(result.requiresClarification, true);
  assert.equal(result.reasonCode, "SECTION_CHOICE");
  assert.equal(result.clarificationKind, "section_choice");
  assert.equal(result.clarificationAction.type, "section_choice");
  assert.equal(result.clarificationAction.instruction, "reword the topic for week 3");
  // §73 — the question names the peer sections and says what the choice writes,
  // instead of showing bare section labels. The learning plan owns the detailed
  // week row, so it leads and is marked recommended; the outline is the summary
  // projection and its linked update is offered after the edit, never written
  // by this rerun.
  assert.equal(
    result.clarificationPrompt,
    "Week 3 appears in the Learning Plan and the Course Outline. Which should I update?",
  );
  assert.deepEqual(result.clarificationAction.options, [
    { key: "learning_plan", label: "Learning Plan only (outline can sync)", recommended: true },
    { key: "course_outline", label: "Course Outline only" },
  ]);
  assert.equal(result.clarificationAction.message, result.clarificationPrompt);
  assert.equal(result.effectiveBinding, undefined, "an ask has no bound proposal scope");
});

test("week-only + two selected week sections is also a neutral section_choice (no silent learning_plan)", async () => {
  const result = await resolve({
    instruction: "reword the topic for week 3",
    includeKeys: ["course_outline", "learning_plan"],
    strategyResponse: classification(),
  });
  assert.equal(result.requiresClarification, true);
  assert.equal(result.clarificationKind, "section_choice");
  assert.deepEqual(result.clarificationAction.options.map(option => option.key), ["learning_plan", "course_outline"]);
});

test("exactly one mapped week candidate binds directly with no ask", async () => {
  const onlyPlan = {
    ...structure,
    sectionOrder: ["learning_plan", "course_outcomes"],
    loops: structure.loops.filter(entry => entry.name === "learning_plan"),
  };
  const result = await resolve({
    instruction: "reword the topic for week 3",
    mode: "full",
    structureOverride: onlyPlan,
    strategyResponse: classification(),
  });
  assert.equal(result.requiresClarification ?? false, false, result.clarificationPrompt ?? "");
  assert.equal(result.effectiveBinding.basis, "week_default");
  assert.deepEqual(result.scopeKeys, ["learning_plan"]);
  assert.deepEqual(result.scopedRowIndices, { learning_plan: [1] });
});

test("course_requirements is excluded from week binding: it has requirement_timeframe, not a mapped week field", async () => {
  const withRequirements = {
    ...structure,
    loops: [
      ...structure.loops,
      {
        name: "course_requirements", label: "VI. COURSE REQUIREMENTS", aiConfig: { enabled: true },
        semantic: { confirmed: true, role: "course_requirements" },
        fields: [{
          name: "requirement_timeframe", binding: "requirement_timeframe",
          semantic: { confirmed: true, role: "requirement_timeframe" },
        }],
      },
    ],
  };
  const withContents = {
    ...currentContents,
    course_requirements: [{ requirement_timeframe: "Week 3" }, { requirement_timeframe: "Week 5" }],
  };
  const result = await resolve({
    instruction: "reword the topic for week 3",
    mode: "full",
    structureOverride: withRequirements,
    contentsOverride: withContents,
    strategyResponse: classification(),
  });
  assert.equal(result.clarificationKind, "section_choice");
  assert.deepEqual(result.clarificationAction.options, [
    { key: "learning_plan", label: "Learning Plan only (outline can sync)", recommended: true },
    { key: "course_outline", label: "Course Outline only" },
  ], "requirement_timeframe prose must not nominate a third candidate");
});

test("no mapped week candidate leaves the classifier in charge", async () => {
  const noWeeks = {
    sectionOrder: ["course_outcomes"],
    variables: structure.variables,
    loops: [],
  };
  const result = await resolve({
    instruction: "reword the topic for week 3",
    mode: "full",
    structureOverride: noWeeks,
    strategyResponse: classification({
      targets: [{ phrase: "course outcomes", keys: ["course_outcomes"], fieldKeys: [] }],
    }),
  });
  assert.equal(result.requiresClarification ?? false, false, result.clarificationPrompt ?? "");
  assert.equal(result.effectiveBinding.basis, "classifier");
  assert.deepEqual(result.scopeKeys, ["course_outcomes"]);
});

test("explicit course outline while learning_plan is selected stays a genuine scope conflict with buttons", async () => {
  const result = await resolve({
    instruction: "reword the course outline topic for week 3",
    includeKeys: ["learning_plan"],
    strategyResponse: classification(),
  });
  assert.equal(result.requiresClarification, true);
  assert.equal(result.clarificationKind, "scope_conflict");
  assert.equal(result.clarificationAction.type, "scope_conflict");
  assert.deepEqual(result.clarificationAction.requestedKeys, ["course_outline"]);
  assert.deepEqual(result.clarificationAction.currentSelection, ["learning_plan"]);
  assert.match(result.clarificationPrompt, /course_outline/);
});

test("a named section plus a content-type phrase is not a false second target (live L5b)", async () => {
  // "course outcomes topics in the learning plan" — the dedicated pattern
  // already named the plan. Generic label matching must not also name the
  // outcomes section just because "course outcomes" appears as content.
  const result = await resolve({
    instruction: "Improve the wording of the course outcomes topics in the learning plan.",
    includeKeys: ["learning_plan"],
    strategyResponse: classification({
      targets: [{ phrase: "course outcomes", keys: ["course_outcomes"], fieldKeys: [] }],
    }),
  });
  assert.equal(result.requiresClarification ?? false, false, result.clarificationPrompt ?? "");
  assert.deepEqual(result.effectiveBinding.keys, ["learning_plan"]);
  assert.deepEqual(result.scopeKeys, ["learning_plan"]);
});

test("an explicit whole-document instruction in full mode still routes to regenerate_full", async () => {
  const result = await resolve({
    instruction: "Regenerate the complete syllabus.",
    mode: "full",
    strategyResponse: classification({
      coverage: "whole",
      wholeDocumentEvidence: "complete syllabus",
      action: "regenerate_full",
      targets: [],
    }),
  });
  assert.equal(result.requiresClarification ?? false, false, result.clarificationPrompt ?? "");
  assert.equal(result.strategy, "regenerate_full");
  assert.equal(result.coverage, "whole");
  assert.equal(result.effectiveBinding.basis, "classifier", "no named section, no week");
});

test("an ambiguous no-target instruction in full mode still clarifies instead of widening", async () => {
  const result = await resolve({
    instruction: "Improve the thing.",
    mode: "full",
    strategyResponse: classification({ targets: [], unresolvedTargets: ["the thing"] }),
  });
  assert.equal(result.requiresClarification, true);
  assert.match(result.clarificationPrompt, /could not map|could not determine/i);
  // A vague instruction has no deterministic effective binding to suppress the
  // full-mode guard: the clarification is the correct terminal outcome.
  assert.equal(result.effectiveBinding, undefined);
});

// ---------------------------------------------------------------------------
// §85 live e6920a51e9ac626154915544 — Auto asked a neutral section_choice even
// though the instruction literally named the Learning Plan. The classifier's
// multi-key route is a guess; a deterministically named single section is a
// fact and must narrow the ONE route the strategy executes before the service
// considers asking. A compound instruction that really names two sections
// still asks, and a named key the classifier did not route is never invented.
// ---------------------------------------------------------------------------

const LIVE_INSTRUCTION = "Create the learning plan for this course. For Week 1, explicitly include GAD policy (Gender and Development) and Responsible Use of AI as topics. Add measurable outcomes for gender-responsive and inclusive research practices and for responsible AI use. Use a formal academic tone and concise topic phrasing.";
const MULTI_ROUTE = [
  { phrase: "learning plan", keys: ["learning_plan"], fieldKeys: [] },
  { phrase: "course outline", keys: ["course_outline"], fieldKeys: [] },
  { phrase: "course outcomes", keys: ["course_outcomes"], fieldKeys: [] },
];

test("auto: a single named Learning Plan outranks a multi-key regenerate route", async () => {
  const result = await resolve({
    instruction: LIVE_INSTRUCTION,
    mode: "full",
    strategyResponse: classification({ action: "rewrite_sections", targets: MULTI_ROUTE }),
  });
  assert.equal(result.requiresClarification ?? false, false, result.clarificationPrompt ?? "");
  assert.equal(result.effectiveBinding.basis, "named_section");
  assert.deepEqual(result.effectiveBinding.keys, ["learning_plan"]);
  assert.deepEqual(result.sectionKeys, ["learning_plan", "course_outline", "course_outcomes"],
    "the classifier really did route several keys");
  const narrowed = narrowAutoRouteToNamedBinding({ requestStrategy: result, instruction: LIVE_INSTRUCTION, structure });
  assert.ok(narrowed, "the named binding narrows the multi-key route");
  assert.deepEqual(narrowed.sectionKeys, ["learning_plan"]);
  assert.deepEqual([...new Set([...(narrowed.sectionKeys ?? []), ...(narrowed.scopeKeys ?? [])])], ["learning_plan"],
    "the service's multi-key section_choice predicate no longer fires");
});

test("auto: a single named Learning Plan also narrows a multi-key operations route", async () => {
  const result = await resolve({
    instruction: LIVE_INSTRUCTION,
    mode: "full",
    strategyResponse: classification({ targets: MULTI_ROUTE }),
  });
  assert.equal(result.strategy, "operations");
  assert.deepEqual(result.scopeKeys, ["learning_plan", "course_outline", "course_outcomes"]);
  const narrowed = narrowAutoRouteToNamedBinding({ requestStrategy: result, instruction: LIVE_INSTRUCTION, structure });
  assert.ok(narrowed);
  assert.deepEqual(narrowed.scopeKeys, ["learning_plan"]);
  assert.deepEqual(narrowed.sectionKeys, [], "the operations route stays the only route");
});

test("auto: an instruction naming the Learning Plan and Course Outline keeps the multi-key ask", async () => {
  const instruction = "Update the learning plan and course outline for week 1.";
  const result = await resolve({
    instruction,
    mode: "full",
    strategyResponse: classification({ action: "rewrite_sections", targets: MULTI_ROUTE }),
  });
  // The dedicated Learning Plan spelling currently owns effectiveBinding; the
  // narrowing rule must still read the compound instruction and stand down.
  assert.equal(result.effectiveBinding.basis, "named_section");
  assert.equal(narrowAutoRouteToNamedBinding({ requestStrategy: result, instruction, structure }), null);
  assert.ok([...new Set([...(result.sectionKeys ?? []), ...(result.scopeKeys ?? [])])].length > 1,
    "the section_choice ask remains correct for two named sections");
});

test("auto: no named section keeps the multi-key ask", async () => {
  const instruction = "Add SDGs across the syllabus sections.";
  const result = await resolve({
    instruction,
    mode: "full",
    strategyResponse: classification({
      targets: MULTI_ROUTE.map(target => ({ ...target, phrase: "syllabus sections" })),
    }),
  });
  assert.equal(result.effectiveBinding.basis, "classifier");
  assert.equal(narrowAutoRouteToNamedBinding({ requestStrategy: result, instruction, structure }), null);
  assert.ok([...new Set([...(result.sectionKeys ?? []), ...(result.scopeKeys ?? [])])].length > 1);
});

test("auto: a named key the classifier did not route is not authoritative", async () => {
  const instruction = "Create the learning plan for this course.";
  const result = await resolve({
    instruction,
    mode: "full",
    strategyResponse: classification({
      targets: [
        { phrase: "course outline", keys: ["course_outline"], fieldKeys: [] },
        { phrase: "course outcomes", keys: ["course_outcomes"], fieldKeys: [] },
      ],
    }),
  });
  assert.equal(result.effectiveBinding.basis, "named_section");
  assert.deepEqual(result.effectiveBinding.keys, ["learning_plan"]);
  assert.deepEqual(result.scopeKeys, ["course_outline", "course_outcomes"],
    "the named key is absent from the classifier's route");
  assert.equal(narrowAutoRouteToNamedBinding({ requestStrategy: result, instruction, structure }), null);
  assert.ok([...new Set([...(result.sectionKeys ?? []), ...(result.scopeKeys ?? [])])].length > 1,
    "an absent named key must not be invented into the route");
});
