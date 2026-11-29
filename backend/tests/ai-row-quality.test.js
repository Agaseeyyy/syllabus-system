"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  activeLoopsFor,
  findPartialRowDefects,
  stripAllEmptyRows,
  isEmptyStr,
  findUndeclaredWeekRows,
  findScheduleContiguityDefects,
  findRowDefects,
  buildQualityFeedback,
} = require("../src/modules/ai/generation/output-quality");

const structure = {
  loops: [
    {
      name: "learning_plan",
      valueSource: "course",
      semantic: { confirmed: true, role: "learning_plan" },
      fields: [
        { name: "week", label: "Week", valueSource: "user", semantic: { confirmed: true, role: "week_range" } },
        { name: "content_area", label: "Content", valueSource: "user" },
        { name: "activities", label: "Activities", valueSource: "user" },
      ],
    },
    {
      // No declared role: the column name alone marks it as the week column.
      name: "course_outline",
      valueSource: "course",
      fields: [
        { name: "time_frame_contact_hours", label: "Time Frame", valueSource: "user" },
        { name: "topic", label: "Topic", valueSource: "user" },
      ],
    },
    {
      name: "grading_system",
      valueSource: "grading",
      fields: [
        { name: "category", label: "Category", valueSource: "user" },
        { name: "weight", label: "Weight", valueSource: "user" },
      ],
    },
  ],
};

const loops = activeLoopsFor(structure, {});
const plan = () => loops.find((loop) => loop.name === "learning_plan");

test("the week column is resolved from its role, its name, or not at all", () => {
  assert.equal(plan().weekField, "week");
  assert.equal(loops.find((loop) => loop.name === "course_outline").weekField, "time_frame_contact_hours");
  assert.equal(loops.find((loop) => loop.name === "grading_system").weekField, null);
});

test("an N/A shell row is a defect although no cell is blank", () => {
  const rows = { learning_plan: [{ week: "N/A", content_area: "N/A", activities: "N/A" }] };
  assert.deepEqual(findUndeclaredWeekRows(rows, loops), [
    { key: "learning_plan", rowIndex: 0, kind: "week" },
  ]);
});

test("a week mentioned outside the mapped week field is not a schedule", () => {
  const rows = {
    learning_plan: [
      { week: "Weeks 3-4", content_area: "Number systems", activities: "" },
      { week: "N/A", content_area: "Wrap-up of Week 9 before the exam", activities: "Review" },
    ],
  };
  assert.deepEqual(findUndeclaredWeekRows(rows, loops), [{ key: "learning_plan", rowIndex: 1, kind: "week" }]);
});

test("a CARE row keeps its N/A cells", () => {
  const rows = {
    learning_plan: [
      { week: "Week 10", content_area: "CARE WEEK", activities: "N/A" },
      { week: "N/A", content_area: "<p>Care Week</p>", activities: "N/A" },
    ],
  };
  assert.deepEqual(findUndeclaredWeekRows(rows, loops), []);
});

test("weeks declared with markup and contact hours still count", () => {
  const rows = { learning_plan: [{ week: "<p>Week 17<br>3 Hours</p>", content_area: "Graphs", activities: "Lab" }] };
  assert.deepEqual(findUndeclaredWeekRows(rows, loops), []);
});

test("only week-based loops are checked", () => {
  const rows = { grading_system: [{ category: "Exams", weight: "40%" }, { category: "N/A", weight: "N/A" }] };
  assert.deepEqual(findUndeclaredWeekRows(rows, loops), []);
});

test("a contiguous schedule from Week 1 has no order defect", () => {
  const rows = { learning_plan: [
    { week: "Week 1", content_area: "Intro", activities: "Lecture" },
    { week: "Weeks 2-3", content_area: "Foundations", activities: "Lab" },
    { week: "Week 4", content_area: "CARE WEEK", activities: "N/A" },
    { week: "Week 5", content_area: "Applications", activities: "Lab" },
  ] };
  assert.deepEqual(findScheduleContiguityDefects(rows, loops), []);
});

test("a gap, overlap or reversal in the generated schedule is an order defect", () => {
  const gap = { learning_plan: [{ week: "Week 1", content_area: "A", activities: "B" }, { week: "Week 3", content_area: "C", activities: "D" }] };
  assert.deepEqual(findScheduleContiguityDefects(gap, loops), [{ key: "learning_plan", rowIndex: 1, kind: "week_order" }]);
  const overlap = { learning_plan: [{ week: "Weeks 1-3", content_area: "A", activities: "B" }, { week: "Week 3", content_area: "C", activities: "D" }] };
  assert.equal(findScheduleContiguityDefects(overlap, loops).length, 1);
  const startsLate = { learning_plan: [{ week: "Week 5", content_area: "A", activities: "B" }] };
  assert.deepEqual(findScheduleContiguityDefects(startsLate, loops), [{ key: "learning_plan", rowIndex: 0, kind: "week_order" }]);
});

test("a CARE row without an explicit week advances the contiguous run", () => {
  const rows = { learning_plan: [
    { week: "Week 1", content_area: "Intro", activities: "Lecture" },
    { week: "N/A", content_area: "Care Week", activities: "N/A" },
    { week: "Week 3", content_area: "Continues", activities: "Lab" },
  ] };
  assert.deepEqual(findScheduleContiguityDefects(rows, loops), []);
});

test("schedule order defects produce targeted retry feedback, not an empty-cell message", () => {
  const feedback = buildQualityFeedback({ partialDefects: [{ key: "learning_plan", rowIndex: 1, kind: "week_order" }] });
  assert.match(feedback, /SCHEDULE ORDER DEFECTS/);
  assert.doesNotMatch(feedback, /MOSTLY EMPTY/);
});

test("row defects report empty and undeclared-week rows together", () => {
  const rows = {
    learning_plan: [
      { week: "Week 1", content_area: "Orientation", activities: "Icebreaker" },
      { week: "Week 2", content_area: "", activities: "" },
      { week: "N/A", content_area: "N/A", activities: "N/A" },
    ],
  };
  assert.deepEqual(findRowDefects(rows, loops), [
    { key: "learning_plan", rowIndex: 1 },
    { key: "learning_plan", rowIndex: 2, kind: "week" },
  ]);
});

test("feedback names each defect kind and keeps whole-loop wording", () => {
  const feedback = buildQualityFeedback({
    partialDefects: [
      { key: "learning_plan", rowIndex: -1 },
      { key: "course_outline", rowIndex: 3, kind: "week" },
    ],
  });
  assert.match(feedback, /MOSTLY EMPTY cells: "learning_plan" \(entire rows\)/);
  assert.match(feedback, /name no week at all in the mapped Week column: "course_outline" rows \[3\]/);
  assert.equal(buildQualityFeedback({ partialDefects: [] }), "");
});

// Wiring proof: the undeclared-week row must reach the generator's real retry,
// not just the checker. output-quality stays unstubbed so the real rules run.
test("the chunked generator retries an N/A shell row and names the week rule", async () => {
  const Module = require("node:module");
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const planLoop = {
    name: "plan",
    valueSource: "course",
    semantic: { id: "plan", role: "learning_plan", confirmed: true },
    fields: [
      { name: "week", valueSource: "user", semantic: { role: "week_range", confirmed: true } },
      { name: "topic", valueSource: "user", semantic: { role: "learning_content", confirmed: true } },
    ],
  };
  const prompts = [];
  let planCalls = 0;
  const shell = [{ week: "N/A", topic: "N/A" }];
  const filled = [{ week: "Week 1", topic: "Course orientation" }];
  const stubs = {
    "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
    "../llm/llm-call": { generateChunkWithRetry: async (options) => {
      const keys = options.schemaOptions.includeKeys;
      prompts.push(options.syllabusPrompt);
      if (keys.includes("plan")) { planCalls += 1; return { plan: planCalls === 1 ? shell : filled }; }
      return Object.fromEntries(keys.map(key => [key, "Generated content"]));
    } },
    "../../templates": {
      learningPlanColumnRoles: require("../src/modules/templates").learningPlanColumnRoles,
      buildZodSchema: () => ({}),
      buildJsonShapeGuide: () => "",
      editableVariableNames: s => s.variables.map(v => v.name),
      editableLoops: s => s.loops,
      lockedFieldNames: () => new Set(),
    },
    "../../../shared/lib/llm-client": { setTtfbTimeoutOverride: () => {} },
    "../references": { createLookupBookTool: () => ({ execute: async () => "" }), parseCatalogEntries: () => [], verifyReferencesCoverage: async () => "", repairReferencesFromCatalog: async () => ({ kept: 0, restored: 0 }), anchoredTopicTexts: async topics => topics },
    "./reference-postprocess": { resolveReferenceSelections: () => {}, rebuildCategorizedReferenceGroups: async () => {}, clearUnverifiableReferencesOnOutage: () => false, planSectionReferenceCitations: async () => null },
    "../references/topic-citation-planner": { planWeeklyCitations: async () => null },
    "./document-context": { createDocumentContext: () => ({ prompt: "", tools: {}, validate: () => {} }) },
  };
  const originalLoad = Module._load;
  const loadWithStubs = function (request, parent, ...args) {
    if (parent?.filename === generationPath && Object.hasOwn(stubs, request)) return stubs[request];
    return originalLoad.call(this, request, parent, ...args);
  };
  const previousThinking = process.env.AI_THINKING_CHUNKS;
  delete process.env.AI_THINKING_CHUNKS;
  let generateFullChunked;
  let result;
  try {
    Module._load = loadWithStubs;
    delete require.cache[generationPath];
    ({ generateFullChunked } = require(generationPath));
    result = await generateFullChunked({
      structure: { variables: [], loops: [planLoop] }, coordinateSchedule: false,
      basePromptArgs: {}, schemaOptions: {}, contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 },
    });
  } finally {
    Module._load = originalLoad;
    delete require.cache[generationPath];
    if (previousThinking === undefined) delete process.env.AI_THINKING_CHUNKS;
    else process.env.AI_THINKING_CHUNKS = previousThinking;
  }

  assert.equal(planCalls, 2, "the defective chunk is retried once");
  assert.match(prompts[1], /WEEK DEFECTS/);
  assert.equal(result.plan[0].topic, "Course orientation", "the corrected rows are kept");
});

test("a whole-schedule gap reaches the chunk retry before the strict schedule build", async () => {
  const Module = require("node:module");
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const planLoop = {
    name: "plan", valueSource: "course",
    semantic: { id: "plan", role: "learning_plan", confirmed: true },
    fields: [
      { name: "week", valueSource: "user", semantic: { role: "week_range", confirmed: true } },
      { name: "topic", valueSource: "user", semantic: { role: "learning_content", confirmed: true } },
      { name: "refs", valueSource: "user", semantic: { role: "references", confirmed: true } },
    ],
  };
  const prompts = [];
  let planCalls = 0;
  const gapped = [{ week: "Week 1", topic: "Intro", refs: "" }, { week: "Week 3", topic: "Skipped a week", refs: "" }];
  const contiguous = [{ week: "Week 1", topic: "Intro", refs: "" }, { week: "Week 2", topic: "Foundations", refs: "" }];
  const stubs = {
    "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
    "../llm/llm-call": { generateChunkWithRetry: async (options) => {
      const keys = options.schemaOptions.includeKeys;
      prompts.push(options.syllabusPrompt);
      if (keys.includes("plan")) { planCalls += 1; return { plan: planCalls === 1 ? gapped : contiguous }; }
      return Object.fromEntries(keys.map(key => [key, "Generated content"]));
    } },
    "../../templates": {
      ...require("../src/modules/templates"),
      buildZodSchema: () => ({}), buildJsonShapeGuide: () => "",
      editableVariableNames: s => s.variables.map(v => v.name),
      editableLoops: s => s.loops, lockedFieldNames: () => new Set(),
    },
    "../../../shared/lib/llm-client": { setTtfbTimeoutOverride: () => {} },
    "../references": { createLookupBookTool: () => ({ execute: async () => "" }), parseCatalogEntries: () => [], verifyReferencesCoverage: async () => "", repairReferencesFromCatalog: async () => ({ kept: 0, restored: 0 }), anchoredTopicTexts: async topics => topics },
    "./reference-postprocess": { resolveReferenceSelections: () => {}, rebuildCategorizedReferenceGroups: async () => {}, clearUnverifiableReferencesOnOutage: () => false, planSectionReferenceCitations: async () => null },
    "../references/topic-citation-planner": { planWeeklyCitations: async () => null },
    "./document-context": { createDocumentContext: () => ({ prompt: "", tools: {}, validate: () => {} }) },
  };
  const originalLoad = Module._load;
  const loadWithStubs = function (request, parent, ...args) {
    if (parent?.filename === generationPath && Object.hasOwn(stubs, request)) return stubs[request];
    return originalLoad.call(this, request, parent, ...args);
  };
  const previousThinking = process.env.AI_THINKING_CHUNKS;
  delete process.env.AI_THINKING_CHUNKS;
  try {
    Module._load = loadWithStubs;
    delete require.cache[generationPath];
    const { generateFullChunked } = require(generationPath);
    // coordinateSchedule true = a whole generated schedule, which must be contiguous.
    await generateFullChunked({ structure: { variables: [], loops: [planLoop] }, coordinateSchedule: true,
      basePromptArgs: {}, schemaOptions: {}, contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 } });
  } finally {
    Module._load = originalLoad;
    delete require.cache[generationPath];
    if (previousThinking === undefined) delete process.env.AI_THINKING_CHUNKS;
    else process.env.AI_THINKING_CHUNKS = previousThinking;
  }
  assert.equal(planCalls, 2, "the gapped whole schedule is retried once before the strict build");
  assert.match(prompts[1], /SCHEDULE ORDER DEFECTS/);
});

test("numeric-only rows are content, not empty", () => {
  assert.equal(isEmptyStr(null), true);
  assert.equal(isEmptyStr(undefined), true);
  assert.equal(isEmptyStr("  "), true);
  assert.equal(isEmptyStr(0), false);
  assert.equal(isEmptyStr(25), false);
  const loop = { name: "weights", fields: ["score", "label"], preserveEmptyRows: false };
  const result = { weights: [{ score: 25, label: "" }, { score: 75, label: "" }] };
  stripAllEmptyRows(result, [loop]);
  assert.equal(result.weights.length, 2, "numeric-only rows are not stripped");
  assert.deepEqual(findPartialRowDefects(result, [loop]), [],
    "one blank text cell beside a numeric value is not a mostly-empty row");
});
