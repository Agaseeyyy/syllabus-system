"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

test("full outline and assessment drafting consume the same completed scheduled blocks", async () => {
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const calls = [];
  const contextReadKeysByKey = {};
  const loop = (name, role) => ({ name, valueSource: "user", semantic: { role, confirmed: true }, fields: [
    { name: "week", valueSource: "user", semantic: { role: "week_range", confirmed: true } },
    { name: "topic", valueSource: "user", semantic: { role: "learning_content", confirmed: true } },
  ] });
  const structure = { loops: [loop("plan", "learning_plan"), loop("outline", "course_outline")],
    variables: [{ name: "assessment", valueSource: "user", semantic: { role: "rubric", confirmed: true } }] };
  structure.loops[1].fields.push({ name: "hours", valueSource: "user", semantic: { role: "generic", confirmed: true } });
  const plan = [{ week: "Weeks 1-2", topic: "Computing history", deliverable: "Recorded portfolio presentation" }, { week: "Week 3", topic: "CARE Week" }];
  const outline = [{ week: "Week 1", topic: "Computing history" }, { week: "Week 2", topic: "Computing history" }, { week: "Week 3", topic: "CARE Week" }];
  const stubs = {
    "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
    "../llm/llm-call": { generateChunkWithRetry: async options => {
      const key = options.schemaOptions.includeKeys[0];
      calls.push({ key, prompt: options.syllabusPrompt });
      if (key === "plan") await options.tools.readSyllabusSection.execute({ sectionId: "supporting-notes" });
      return { [key]: key === "plan" ? structuredClone(plan) : key === "outline" ? structuredClone(outline) : "Recorded portfolio rubric" };
    } },
    "./output-quality": { activeLoopsFor: () => [], findRowDefects: () => [], findRubricStructureErrors: () => [], buildQualityFeedback: () => "" },
    "../../templates": { learningPlanColumnRoles: require("../src/modules/templates").learningPlanColumnRoles, allowsIndependentWeeklySources: require("../src/modules/templates").allowsIndependentWeeklySources, buildZodSchema: () => ({}), buildJsonShapeGuide: () => "", editableVariableNames: s => s.variables.map(v => v.name), editableLoops: s => s.loops, lockedFieldNames: () => new Set() },
    "../../../shared/lib/llm-client": { setTtfbTimeoutOverride: () => {} },
    "./reference-postprocess": { planSectionReferenceCitations: async () => null },
  };
  const originalLoad = Module._load;
  const cached = require.cache[generationPath];
  try {
    Module._load = function(request, parent, ...args) {
      if (parent?.filename === generationPath && Object.hasOwn(stubs, request)) return stubs[request];
      return originalLoad.call(this, request, parent, ...args);
    };
    delete require.cache[generationPath];
    const { generateFullChunked } = require(generationPath);
    Module._load = originalLoad;
    structure.variables.push({ name: "notes", locked: true, semantic: { id: "supporting-notes", role: "generic", confirmed: true } });
    // Keep the supporting note readable but outside the generation key set.
    structure.sectionOrder = ["plan", "outline", "assessment"];
    const result = await generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing", currentContents: { notes: "Verified teaching constraints",
      plan: [{ week: "Weeks 7-8", topic: "Current partial schedule" }] } }, schemaOptions: {},
      contextSections: { plan: [{ week: "Week 1", topic: "Stale supplied schedule" }] }, lockedFields: {}, tools: {}, lookupBudget: { count: 0 }, contextReadKeysByKey });
    assert.equal(calls[0].key, "plan");
    assert.match(calls[0].prompt, /Current partial schedule/);
    assert.doesNotMatch(calls[0].prompt, /Stale supplied schedule/);
    assert.equal(calls.length, 3);
    for (const call of calls.slice(1)) {
      assert.match(call.prompt, /SHARED SYLLABUS CONTEXT/);
      assert.match(call.prompt, /"scheduledBlocks":/);
      assert.match(call.prompt, /Recorded portfolio presentation/);
      assert.match(call.prompt, /"startWeek":1,"endWeek":2/);
      assert.ok(call.prompt.includes(result.plan[0]._rowId));
      assert.ok(contextReadKeysByKey[call.key].includes("plan"));
      assert.ok(contextReadKeysByKey[call.key].includes("notes"));
    }
    assert.equal(result.plan.length, 2);
    assert.equal(result.outline.length, 3);
    calls.length = 0;
    const simpleStructure = { ...structure, loops: [structure.loops[0], { ...structure.loops[1], fields: structure.loops[1].fields.slice(0, 2), minRows: 3 }] };
    const projected = await generateFullChunked({ structure: simpleStructure, basePromptArgs: { courseTitle: "Computing" }, schemaOptions: {},
      contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 }, contextReadKeysByKey });
    assert.deepEqual(calls.map(call => call.key), ["plan", "assessment"], "a simple outline does not make an independent model call");
    assert.deepEqual(projected.outline.map(row => row.week), ["Week 1", "Week 2", "Week 3"]);
    assert.deepEqual(projected.outline.map(row => row.topic), ["Computing history", "Computing history", "CARE Week"]);
    assert.ok(contextReadKeysByKey.outline.includes("notes"), "projected outlines preserve transitive context reads");
    calls.length = 0;
    const scoped = await generateFullChunked({ structure: simpleStructure, includeKeys: ["plan", "outline"],
      basePromptArgs: { courseTitle: "Computing", currentContents: { assessment: "Instructor-owned rubric" } }, schemaOptions: {},
      contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 } });
    assert.deepEqual(calls.map(call => call.key), ["plan"]);
    assert.deepEqual(Object.keys(scoped).sort(), ["outline", "plan"], "coordinated section drafting cannot widen selected writes");
  } finally {
    Module._load = originalLoad;
    if (cached) require.cache[generationPath] = cached;
    else delete require.cache[generationPath];
  }
});

test("full generation assigns scheduled citations before dependent output and only validates them at the end", async () => {
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const calls = [];
  let requirements;
  let assessmentRun;
  const structure = { loops: [{ name: "plan", valueSource: "user", semantic: { role: "learning_plan", confirmed: true }, fields: [
    { name: "week", valueSource: "user", semantic: { role: "week_range", confirmed: true } },
    { name: "topic", valueSource: "user", semantic: { role: "learning_content", confirmed: true } },
    { name: "refs", valueSource: "user", semantic: { role: "references", confirmed: true } },
  ] }], variables: [
    { name: "bibliography", resourceContent: "references", valueSource: "user", semantic: { role: "references", confirmed: true } },
    { name: "assessment", valueSource: "user", semantic: { role: "rubric", confirmed: true } },
  ] };
  const citation = "Author. (2026). CPU handbook. Press.";
  const stubs = {
    "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: args => JSON.stringify(args.contextSections), getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
    "../llm/llm-call": { generateChunkWithRetry: async options => {
      const key = options.schemaOptions.includeKeys[0];
      calls.push(key);
      if (key === "plan") return { plan: [{ week: "Weeks 1-2", topic: "CPU", refs: "model memory" }] };
      assert.equal(key, "assessment", "fresh book references are derived, not independently selected");
      assert.match(options.syllabusPrompt, /CPU handbook/);
      assert.match(options.syllabusPrompt, /"assignments":/);
      return { assessment: "Hardware rubric" };
    } },
    "./output-quality": { activeLoopsFor: () => [], findRowDefects: () => [], findRubricStructureErrors: () => [], buildQualityFeedback: () => "" },
    "../../templates": { learningPlanColumnRoles: require("../src/modules/templates").learningPlanColumnRoles, allowsIndependentWeeklySources: require("../src/modules/templates").allowsIndependentWeeklySources, buildZodSchema: () => ({}), buildJsonShapeGuide: () => "", editableVariableNames: s => s.variables.map(v => v.name), editableLoops: s => s.loops, lockedFieldNames: () => new Set() },
    "../../../shared/lib/llm-client": { setTtfbTimeoutOverride: () => {} },
    "./reference-postprocess": { planSectionReferenceCitations: async (result, _structure, options) => {
      calls.push("citations");
      const current = options.scheduledBlocks[0].requirements;
      assert.equal(current[0].rowId, result.plan[0]._rowId);
      if (requirements) {
        assert.equal(current, requirements);
        assert.equal(options.assessmentRun, assessmentRun);
        assert.equal(result.plan[0].refs, citation);
        return null;
      }
      requirements = current;
      assessmentRun = options.assessmentRun;
      result.plan[0].refs = citation;
      result.plan[0].referenceMapping = { assignments: [{ componentId: "t1:c1", sourceId: "cpu" }] };
      result.bibliography = citation;
      return null;
    } },
  };
  const originalLoad = Module._load;
  const cached = require.cache[generationPath];
  try {
    Module._load = function(request, parent, ...args) {
      if (parent?.filename === generationPath && Object.hasOwn(stubs, request)) return stubs[request];
      return originalLoad.call(this, request, parent, ...args);
    };
    delete require.cache[generationPath];
    const { generateFullChunked } = require(generationPath);
    Module._load = originalLoad;
    const result = await generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing" }, schemaOptions: {},
      contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 } });
    assert.deepEqual(calls, ["plan", "citations", "assessment", "citations"]);
    assert.equal(result.bibliography, citation);
    calls.length = 0;
    requirements = undefined;
    await generateFullChunked({ structure, includeKeys: ["plan", "bibliography", "assessment"], coordinateSchedule: true,
      basePromptArgs: { courseTitle: "Computing", instruction: "Emphasize CPU fundamentals" }, schemaOptions: {},
      contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 } });
    assert.deepEqual(calls, ["plan", "citations", "assessment", "citations"], "instructed whole-section generation uses the same assignment-first path");
    calls.length = 0;
    const unsupported = structuredClone(structure);
    unsupported.loops.push({ name: "reference_table", semantic: { role: "references", confirmed: true }, fields: [] });
    await assert.rejects(generateFullChunked({ structure: unsupported, basePromptArgs: { courseTitle: "Computing" }, schemaOptions: {},
      contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 } }), /cannot be rendered safely/);
    assert.deepEqual(calls, [], "unsupported reference layouts fail before model calls");
  } finally {
    Module._load = originalLoad;
    if (cached) require.cache[generationPath] = cached;
    else delete require.cache[generationPath];
  }
});

test("full generation renders plan detail after assignments and removes the independent reference call for legacy template metadata", async () => {
  const templates = require("../src/modules/templates");
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const calls = [];
  const field = (name, role) => ({ name, locked: false, valueSource: "user", semantic: { role, confirmed: true } });
  const structure = { variables: [
    { name: "section_vi", locked: false, valueSource: "user", semantic: { role: "references", confirmed: true } },
    { name: "rubric", locked: false, valueSource: "user", semantic: { role: "rubric", confirmed: true } },
  ], loops: [{ name: "plan", valueSource: "user", minRows: 1, semantic: { role: "learning_plan", confirmed: true }, fields: [
    field("when", "week_range"), field("content", "learning_content"), field("outcome", "learning_outcome"),
    field("tasks", "assessment"), field("materials", "resources"), field("activities", "learning_activity"), field("readings", "references"),
  ] }] };
  const citation = "Author. 2025. Computer hardware. Campus Press.";
  let established;
  let establishedRows;
  let secondEstablishedRows;
  let invalidPlanKey;
  const stubs = {
    "./output-quality": { ...require("../src/modules/ai/generation/output-quality"), findRubricStructureErrors: () => [] },
    "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: args => JSON.stringify(args.contextSections), getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
    "../llm/llm-call": { generateChunkWithRetry: async options => {
      const key = options.schemaOptions.includeKeys[0];
      if (key === "rubric") { calls.push("rubric"); return { rubric: "Hardware lab rubric" }; }
      assert.equal(key, "plan", "Section VI must not independently select sources");
      const fields = options.structure.loops[0].fields.map(field => field.name);
      if (fields.includes("content")) {
        calls.push("blocks");
        assert.deepEqual(fields, ["when", "content", "outcome", "tasks"]);
        assert.match(options.syllabusPrompt, /SCHEDULED TEACHING BLOCKS/);
        const rows = [
          { when: "Weeks 1-2", content: "CPU", outcome: "Explain CPU operation", tasks: "Hardware lab", _sdgIds: "[]" },
          { when: "Week 3", content: "RAM", outcome: "Explain RAM operation", tasks: "Memory lab", _sdgIds: "[]" },
        ];
        return options.zodSchema.parse(Object.fromEntries(options.schemaOptions.includeKeys.map(key => [key, structuredClone(rows)])));
      }
      calls.push("detail");
      assert.deepEqual(fields, ["materials", "activities"]);
      assert.match(options.syllabusPrompt, /Computer hardware/);
      assert.match(options.syllabusPrompt, /FINAL LEARNING-PLAN DETAIL/);
      // Model output identifies read-only blocks, never authors stored UUIDs.
      assert.equal(options.schemaOptions.noCoercion, true);
      assert.match(options.syllabusPrompt, /"_blockKey":"block_1"/);
      assert.match(options.syllabusPrompt, /"_blockKey":"block_2"/);
      const details = [
        { _blockKey: "block_2", materials: "Memory module", activities: "Inspect RAM allocation" },
        { _blockKey: "block_1", materials: "Lab workstation", activities: "Inspect CPU execution" },
      ];
      assert.equal(options.zodSchema.safeParse({ plan: [{ ...details[0], content: "Networking" }, details[1]] }).success, false);
      assert.equal(options.zodSchema.safeParse({ plan: [{ ...details[0], _rowId: established[0].rowId }, details[1]] }).success, false);
      assert.equal(options.zodSchema.safeParse({ plan: [] }).success, false);
      assert.equal(options.zodSchema.safeParse({ plan: [details[0], { ...details[1], _blockKey: "block_999" }] }).success, false);
      assert.equal(options.zodSchema.safeParse({ plan: [details[0], { ...details[1], _blockKey: "block_2" }] }).success, false);
      assert.equal(options.zodSchema.safeParse({ plan: [details[0]] }).success, false);
      assert.equal(options.zodSchema.safeParse({ plan: [...details, details[0]] }).success, false);
      // Also exercise the merge backstop independently of transport validation.
      const payload = Object.fromEntries(options.schemaOptions.includeKeys.map(key => [key, details.map(row => ({ ...row,
        materials: key === "plan" ? row.materials : `Second plan: ${row.materials}` }))]));
      if (invalidPlanKey) return { ...payload, [invalidPlanKey]: [details[0], { ...details[1], _blockKey: "block_2" }] };
      return options.zodSchema.parse(payload);
    } },
    "./reference-postprocess": { planSectionReferenceCitations: async (result, _structure, options) => {
      if (options.validationOnly) {
        calls.push("validate");
        require("../src/modules/ai/references/plan-topics").assertTopicRequirementsCurrent(established, result.plan, templates.learningPlanColumnRoles(structure.loops[0]));
        assert.equal(result.plan[0].readings, citation);
        return;
      }
      calls.push("assign");
      established = options.scheduledBlocks[0].requirements;
      establishedRows = result.plan;
      secondEstablishedRows = result.second_plan;
      assert.equal(result.plan[0].readings, "");
      assert.equal(result.plan[0].materials, undefined);
      assert.equal(established[0].rowContext.tasks, "Hardware lab");
      result.plan[0].readings = citation;
      result.plan[0].referenceMapping = { assignments: [{ sourceId: "hardware" }] };
      result.section_vi = citation;
    } },
    "../../../shared/lib/llm-client": { setTtfbTimeoutOverride: () => {} },
  };
  const originalLoad = Module._load;
  const cached = require.cache[generationPath];
  try {
    Module._load = function(request, parent, ...args) {
      return parent?.filename === generationPath && Object.hasOwn(stubs, request) ? stubs[request] : originalLoad.call(this, request, parent, ...args);
    };
    delete require.cache[generationPath];
    const { generateFullChunked } = require(generationPath);
    Module._load = originalLoad;
    const result = await generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing" }, schemaOptions: {},
      contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 } });
    assert.deepEqual(calls, ["blocks", "assign", "detail", "rubric", "validate"]);
    assert.equal(result.plan[0].content, "CPU");
    assert.equal(result.plan[0].tasks, "Hardware lab");
    assert.equal(result.plan[0].materials, "Lab workstation");
    assert.equal(result.plan[0].activities, "Inspect CPU execution");
    assert.equal(result.plan[1].content, "RAM");
    assert.equal(result.plan[1].when, "Week 3");
    assert.equal(result.plan[1].materials, "Memory module");
    assert.equal(result.plan[1].activities, "Inspect RAM allocation");
    assert.deepEqual(result.plan.map(row => row._rowId), established.map(requirement => requirement.rowId));
    assert.ok(result.plan.every(row => !Object.hasOwn(row, "_blockKey")));
    assert.equal(result.section_vi, citation);
    invalidPlanKey = "plan";
    await assert.rejects(generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing" }, schemaOptions: {},
      contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 } }), /missing, duplicate or unknown block keys/);
    assert.ok(establishedRows.every(row => row.materials === undefined && row.activities === undefined), "reject invalid identities before merging any detail cells");
    invalidPlanKey = undefined;
    structure.loops.push({ ...structuredClone(structure.loops[0]), name: "second_plan",
      semantic: { ...structure.loops[0].semantic, id: "second-plan" } });
    const multiple = await generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing" }, schemaOptions: {},
      contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 } });
    assert.deepEqual(multiple.plan.map(row => row.materials), ["Lab workstation", "Memory module"]);
    assert.deepEqual(multiple.second_plan.map(row => row.materials), ["Second plan: Lab workstation", "Second plan: Memory module"],
      "the same short block keys in separate plans cannot cross-merge detail cells");
    assert.ok(multiple.second_plan.every(row => !Object.hasOwn(row, "_blockKey")));
    invalidPlanKey = "second_plan";
    await assert.rejects(generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing" }, schemaOptions: {},
      contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 } }), /missing, duplicate or unknown block keys/);
    assert.ok([...establishedRows, ...secondEstablishedRows].every(row => row.materials === undefined && row.activities === undefined),
      "an invalid later plan must reject before any earlier plan receives detail cells");
  } finally {
    Module._load = originalLoad;
    if (cached) require.cache[generationPath] = cached;
    else delete require.cache[generationPath];
  }
});

test("mixed additional-reference full generation selects a view after assignments without legacy lookup or repair", async () => {
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const templates = require("../src/modules/templates");
  const { canonicalCitation } = require("../src/modules/ai/references/citation-registry");
  const calls = [];
  const books = ["CPU", "RAM"].map((title, index) => ({ id: `source-${index}`, title, publisher: "Campus Press", publishYear: 2026,
    authors: [], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] }));
  const additional = "<h4>Organizations</h4><ul><li>Institutional research office</li></ul><h4>Tools</h4><ul><li>Zotero</li></ul>";
  const structure = { variables: [{ name: "additional", valueSource: "user", resourceContent: "mixed", referencePurpose: "additional",
    semantic: { role: "references", confirmed: true } }], loops: [{ name: "plan", valueSource: "user", minRows: 1,
    semantic: { role: "learning_plan", confirmed: true }, fields: [
      { name: "week", valueSource: "user", semantic: { role: "week_range", confirmed: true } },
      { name: "topic", valueSource: "user", semantic: { role: "learning_content", confirmed: true } },
      { name: "refs", valueSource: "user", semantic: { role: "references", confirmed: true } },
    ] }] };
  const evidence = {};
  const stubs = {
    "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
    "../llm/llm-call": {
      generateChunkWithRetry: async options => {
        calls.push("blocks");
        assert.deepEqual(options.schemaOptions.includeKeys, ["plan"], "mixed references must not enter a legacy generation call");
        return { plan: [{ week: "Weeks 1-2", topic: "CPU and RAM" }] };
      },
      generateOnce: async options => {
        calls.push("additional-view");
        assert.deepEqual(options.tools, {});
        assert.equal(JSON.parse(options.syllabusPrompt).candidates.length, 2);
        return require("../src/modules/ai/llm/parse-validate").parseAndValidate(
          JSON.stringify({ selections: [{ key: "additional", bookIds: [books[1].id] }] }),
          options.zodSchema, options.structure, options.schemaOptions);
      },
    },
    "./reference-postprocess": { planSectionReferenceCitations: async (result, _structure, options) => {
      if (options.validationOnly) { calls.push("validate"); assert.equal(result.plan[0].refs, books.map(canonicalCitation).join("\n")); return; }
      calls.push("assign");
      assert.equal(result.additional, additional);
      result.plan[0].refs = books.map(canonicalCitation).join("\n");
      options.citationPlans.set("plan", { selectedBooks: books, mappings: [] });
    } },
    "./output-quality": { activeLoopsFor: () => [], findRowDefects: () => [], findRubricStructureErrors: () => [], buildQualityFeedback: () => "" },
    "../../templates": { ...templates, buildZodSchema: () => ({}), buildJsonShapeGuide: () => "" },
    "../../../shared/lib/llm-client": { setTtfbTimeoutOverride: () => {} },
  };
  const originalLoad = Module._load;
  const cached = require.cache[generationPath];
  try {
    Module._load = function(request, parent, ...args) {
      return parent?.filename === generationPath && Object.hasOwn(stubs, request) ? stubs[request] : originalLoad.call(this, request, parent, ...args);
    };
    delete require.cache[generationPath];
    const { generateFullChunked } = require(generationPath);
    Module._load = originalLoad;
    const result = await generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing", currentContents: { additional } },
      schemaOptions: {}, contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 }, referenceEvidenceByKey: evidence });
    assert.deepEqual(calls, ["blocks", "assign", "additional-view", "validate"]);
    assert.ok(result.additional.startsWith(additional));
    assert.ok(result.additional.includes(canonicalCitation(books[1])));
    assert.ok(!result.additional.includes(canonicalCitation(books[0])), "additional view is not the weekly-source union");
    assert.equal(evidence.additional[0].bookId, books[1].id);
  } finally {
    Module._load = originalLoad;
    if (cached) require.cache[generationPath] = cached;
    else delete require.cache[generationPath];
  }
});

test("full generation keeps active-step progress details across transitions", async () => {
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const field = (name, role) => ({ name, locked: false, valueSource: "user", semantic: { role, confirmed: true } });
  const structure = { variables: [
    { name: "section_vi", locked: false, valueSource: "user", semantic: { role: "references", confirmed: true } },
    { name: "rubric", locked: false, valueSource: "user", semantic: { role: "rubric", confirmed: true } },
  ], loops: [{ name: "plan", valueSource: "user", minRows: 1, semantic: { role: "learning_plan", confirmed: true }, fields: [
    field("when", "week_range"), field("content", "learning_content"), field("outcome", "learning_outcome"),
    field("tasks", "assessment"), field("materials", "resources"), field("activities", "learning_activity"),
    field("readings", "references"),
  ] }] };
  const stubs = {
    "./output-quality": { ...require("../src/modules/ai/generation/output-quality"), findRubricStructureErrors: () => [] },
    "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
    "../llm/llm-call": { generateChunkWithRetry: async (options) => {
      const key = options.schemaOptions.includeKeys[0];
      if (key === "rubric") return { rubric: "Hardware lab rubric" };
      const fields = options.structure.loops[0].fields.map(item => item.name);
      if (fields.includes("content")) {
        return options.zodSchema.parse({ plan: [{ when: "Week 1", content: "CPU", outcome: "Explain CPU", tasks: "Lab", _sdgIds: "[]" }] });
      }
      return options.zodSchema.parse({ plan: [{ _blockKey: "block_1", materials: "Workstation", activities: "Inspect CPU" }] });
    } },
    "./reference-postprocess": { planSectionReferenceCitations: async (result) => {
      if (result.plan?.[0]) result.plan[0].readings = "Author. 2025. CPU. Press.";
      return null;
    } },
    "../../../shared/lib/llm-client": { setTtfbTimeoutOverride: () => {} },
  };
  const originalLoad = Module._load;
  const cached = require.cache[generationPath];
  try {
    Module._load = function (request, parent, ...args) {
      return parent?.filename === generationPath && Object.hasOwn(stubs, request)
        ? stubs[request]
        : originalLoad.call(this, request, parent, ...args);
    };
    delete require.cache[generationPath];
    const { generateFullChunked } = require(generationPath);
    Module._load = originalLoad;
    const progress = [];
    const result = await generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing" }, schemaOptions: {},
      contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 },
      onProgress: (entry) => progress.push(entry) });
    assert.ok(progress.length > 0, "progress was emitted");
    for (const entry of progress) {
      assert.deepEqual(Object.keys(entry).sort(), ["current", "detail", "detailHistory", "done", "steps", "total"]);
      assert.ok(entry.steps.includes("learning_plan"), "the five-step contract still carries learning_plan");
      assert.equal(entry.total, entry.steps.length);
      assert.ok(Array.isArray(entry.done));
    }
    const details = progress.map(entry => entry.detail);
    assert.ok(details.includes("Drafting weekly topics and schedule"), "scheduled-blocks narration");
    assert.ok(details.includes("Reviewing library evidence"), "citation-review narration");
    assert.ok(details.includes("Rendering weekly plan details"), "detail-render narration");
    for (const entry of progress) {
      if (entry.current) {
        assert.ok(entry.detail, `the active step "${entry.current}" always publishes a detail`);
      }
    }
    const planDetails = new Set([
      "Drafting weekly topics and schedule",
      "Reviewing library evidence",
      "Rendering weekly plan details",
    ]);
    // The references sibling finishes while learning_plan is current. Its
    // post-merge progress call must not blank the plan's explicit narration.
    assert.ok(progress.some((entry, index) =>
      entry.current === "learning_plan" && planDetails.has(entry.detail) &&
      progress[index + 1]?.current === "learning_plan" &&
      progress[index + 1]?.detail === entry.detail),
    "a sibling merge preserves the active plan detail");
    const assessmentEntries = progress.filter(entry => entry.current === "assessment");
    assert.ok(assessmentEntries.length > 0, "assessment became current");
    assert.ok(assessmentEntries.every(entry => entry.detail === "Generating assessment tasks"),
      "the later step gets its own default detail when it becomes current");

    const history = progress.at(-1).detailHistory;
    assert.ok(Array.isArray(history), "detailHistory is carried on every payload");
    for (const entry of progress) assert.deepEqual(entry.detailHistory, history.slice(0, entry.detailHistory.length));
    const pairs = history.map(entry => `${entry.step}:${entry.detail}`);
    for (const detail of planDetails) assert.ok(pairs.includes(`learning_plan:${detail}`), `history keeps ${detail}`);
    assert.ok(pairs.includes("assessment:Generating assessment tasks"), "history keeps a later step's narration");
    assert.equal(new Set(pairs).size, pairs.length, "exact step/detail pairs are not duplicated");
    assert.ok(history.length <= 20, "history is bounded to 20 entries");
    assert.equal(result.plan.length, 1, "the generation itself is unchanged");
    assert.equal(result.plan[0].materials, "Workstation");
  } finally {
    Module._load = originalLoad;
    if (cached) require.cache[generationPath] = cached;
    else delete require.cache[generationPath];
  }
});

// M1: the outcomes chunk repeats the CO/CI clause requirement as its own
// directive with a submit-time self-check, not only in the shared policy.
test("the outcomes chunk prompt carries the dedicated CO/CI clause requirement", async () => {
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const calls = [];
  const structure = { loops: [{ name: "course_outcomes", valueSource: "user", semantic: { role: "course_outcomes", confirmed: true }, fields: [
    { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
    { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
  ] }], variables: [] };
  const stubs = {
    "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
    "../llm/llm-call": { generateChunkWithRetry: async options => {
      const key = options.schemaOptions.includeKeys[0];
      calls.push({ key, prompt: options.syllabusPrompt });
      return { [key]: [{ course_outcome: "Generated outcome", course_indicator: "Generated indicator" }] };
    } },
    "./output-quality": { activeLoopsFor: () => [], findRowDefects: () => [], findRubricStructureErrors: () => [], buildQualityFeedback: () => "" },
    "../../templates": { learningPlanColumnRoles: require("../src/modules/templates").learningPlanColumnRoles, allowsIndependentWeeklySources: require("../src/modules/templates").allowsIndependentWeeklySources, buildZodSchema: () => ({}), buildJsonShapeGuide: () => "", editableVariableNames: s => s.variables.map(v => v.name), editableLoops: s => s.loops, lockedFieldNames: () => new Set() },
    "../../../shared/lib/llm-client": { setTtfbTimeoutOverride: () => {} },
    "./reference-postprocess": { planSectionReferenceCitations: async () => null },
  };
  const originalLoad = Module._load;
  const cached = require.cache[generationPath];
  try {
    Module._load = function(request, parent, ...args) {
      if (parent?.filename === generationPath && Object.hasOwn(stubs, request)) return stubs[request];
      return originalLoad.call(this, request, parent, ...args);
    };
    delete require.cache[generationPath];
    const { generateFullChunked } = require(generationPath);
    Module._load = originalLoad;
    await generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing" }, schemaOptions: {},
      contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 }, contextReadKeysByKey: {} });
  } finally {
    Module._load = originalLoad;
    if (cached) require.cache[generationPath] = cached;
    else delete require.cache[generationPath];
  }
  const outcomesCall = calls.find(call => call.key === "course_outcomes");
  assert.ok(outcomesCall, "the outcomes chunk ran");
  assert.match(outcomesCall.prompt, /OUTCOMES REQUIREMENT \(apply in this chunk before submitting\)/);
  assert.match(outcomesCall.prompt, /when one or more selected program outcomes cover ethics, professional responsibility, societal impact or inclusivity, copy both canonical clauses verbatim into the single course outcome and the single course indicator that serve that program outcome/);
  assert.match(outcomesCall.prompt, /When no selected program outcome covers those topics, add neither clause and keep every course outcome aligned to the selected program outcomes/);
  assert.match(outcomesCall.prompt, /ethical, inclusive and gender-responsive practice/);
  assert.match(outcomesCall.prompt, /responsible use of artificial intelligence in this field/);
  assert.doesNotMatch(outcomesCall.prompt, /for example "ethical, inclusive/, "canonical wording is required verbatim, not an example to paraphrase");
  assert.match(outcomesCall.prompt, /in a construction where the dimension is the requirement — never appended as a trailing participle/);
  assert.match(outcomesCall.prompt, /not a generic integration\/consolidation outcome/);
  assert.doesNotMatch(outcomesCall.prompt, /copy these canonical clauses verbatim into at least one generated course outcome/, "the old unconditional placement is gone");
});

// M1 clause scan (no model call): both clauses present → present note;
// neither clause anywhere → judged not applicable (no event); only one
// clause present → one incomplete note naming what is missing. The draft
// ships unchanged in every case and the stub model is called exactly once.
test("M1: outcomes clause scan emits present/incomplete notes with no extra model call, and stays silent when neither clause appears", async () => {
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const structure = { loops: [{ name: "course_outcomes", valueSource: "user", semantic: { role: "course_outcomes", confirmed: true }, fields: [
    { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
    { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
  ] }], variables: [] };
  const plainRows = [{ course_outcome: "Analyze data sets.", course_indicator: "Identifies variables." }];
  const clauseRows = [{
    course_outcome: "Demonstrate ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.",
    course_indicator: "Applies ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.",
  }];
  async function runWith(sequence) {
    const calls = [];
    const events = [];
    const stubs = {
      "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
      "../llm/llm-call": { generateChunkWithRetry: async options => {
        const key = options.schemaOptions.includeKeys[0];
        calls.push(key);
        return { [key]: structuredClone(sequence[Math.min(calls.length - 1, sequence.length - 1)]) };
      } },
      "./output-quality": { activeLoopsFor: () => [], findRowDefects: () => [], findRubricStructureErrors: () => [], buildQualityFeedback: () => "" },
      "../../templates": { learningPlanColumnRoles: require("../src/modules/templates").learningPlanColumnRoles, allowsIndependentWeeklySources: require("../src/modules/templates").allowsIndependentWeeklySources, buildZodSchema: () => ({}), buildJsonShapeGuide: () => "", editableVariableNames: s => s.variables.map(v => v.name), editableLoops: s => s.loops, lockedFieldNames: () => new Set() },
      "../../../shared/lib/llm-client": { setTtfbTimeoutOverride: () => {} },
      "./reference-postprocess": { planSectionReferenceCitations: async () => null },
    };
    const originalLoad = Module._load;
    const cached = require.cache[generationPath];
    let result;
    try {
      Module._load = function(request, parent, ...args) {
        if (parent?.filename === generationPath && Object.hasOwn(stubs, request)) return stubs[request];
        return originalLoad.call(this, request, parent, ...args);
      };
      delete require.cache[generationPath];
      const { generateFullChunked } = require(generationPath);
      Module._load = originalLoad;
      result = await generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing" }, schemaOptions: {},
        contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 }, contextReadKeysByKey: {},
        onEvent: (type, message) => events.push({ type, message }) });
    } finally {
      Module._load = originalLoad;
      if (cached) require.cache[generationPath] = cached;
      else delete require.cache[generationPath];
    }
    return { calls, events, result };
  }

  const present = await runWith([clauseRows]);
  assert.equal(present.calls.length, 1, "clauses already present: no retry");
  assert.deepEqual(present.result.course_outcomes, clauseRows);
  assert.equal(present.events.filter(e => e.type === "policy_clauses_incomplete").length, 0);
  assert.equal(present.events.filter(e => e.type === "policy_clauses_present").length, 1,
    "first-pass success is recorded so a clean run is distinguishable from a detector that never fired");

  const inapplicable = await runWith([plainRows, clauseRows]);
  assert.equal(inapplicable.calls.length, 1, "neither clause present: no repair retry");
  assert.deepEqual(inapplicable.result.course_outcomes, plainRows, "neither clause present: draft ships as generated");
  assert.equal(inapplicable.events.filter(e => e.type.startsWith("policy_clause")).length, 0,
    "neither clause present: no policy_clauses_* event");

  const gadOnlyRows = [{
    course_outcome: "Demonstrate ethical, inclusive and gender-responsive practice in all reporting.",
    course_indicator: "Applies ethical, inclusive and gender-responsive practice in all reporting.",
  }];
  const gadOnly = await runWith([gadOnlyRows, clauseRows]);
  assert.equal(gadOnly.calls.length, 1, "only the gad clause present: no repair call");
  assert.deepEqual(gadOnly.result.course_outcomes, gadOnlyRows, "incomplete pair: draft ships unchanged");
  assert.equal(gadOnly.events.filter(e => e.type === "policy_clauses_incomplete").length, 1, "one incomplete note");
  assert.equal(gadOnly.events.filter(e => e.type === "policy_clauses_present").length, 0);
  const gadOnlyNote = gadOnly.events.find(e => e.type === "policy_clauses_incomplete");
  assert.match(gadOnlyNote.message, /^Institutional clause incomplete: /);
  assert.match(gadOnlyNote.message, /course outcome \(course_outcomes\.course_outcome\) missing canonical ai clause "responsible use of artificial intelligence in this field"/);
  assert.match(gadOnlyNote.message, /course indicator \(course_outcomes\.course_indicator\) missing canonical ai clause "responsible use of artificial intelligence in this field"/);
  assert.match(gadOnlyNote.message, /\. The draft is unchanged\.$/);
});

// Round 21 gap 1: mandated-clause presence is ROW-scoped — one row must
// carry BOTH clauses. A field-wide hit split across rows no longer passes
// (QA-ADV-183330: CI12 carried neither clause while a sibling row did).
test("round 21: clause presence is row-scoped — field-wide split hits emit an incomplete note naming row and missing dimension, a both-clauses row passes", async () => {
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const structure = { loops: [{ name: "course_outcomes", valueSource: "user", semantic: { role: "course_outcomes", confirmed: true }, fields: [
    { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
    { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
  ] }], variables: [] };
  const validIndicator = "Applies ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.";
  const bothRows = [{ course_outcome: "Demonstrate ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.", course_indicator: validIndicator }];
  const fieldWideRows = [
    { course_outcome: "Demonstrate ethical, inclusive and gender-responsive practice.", course_indicator: validIndicator },
    { course_outcome: "Apply responsible use of artificial intelligence in reporting.", course_indicator: validIndicator },
  ];
  const aiOnlyRows = [{ course_outcome: "Apply responsible use of artificial intelligence in fieldwork and reporting.", course_indicator: validIndicator }];
  async function runWith(sequence) {
    const calls = [];
    const events = [];
    const stubs = {
      "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
      "../llm/llm-call": { generateChunkWithRetry: async options => {
        const key = options.schemaOptions.includeKeys[0];
        calls.push({ key, prompt: options.syllabusPrompt });
        return { [key]: structuredClone(sequence[Math.min(calls.length - 1, sequence.length - 1)]) };
      } },
      "./output-quality": { activeLoopsFor: () => [], findRowDefects: () => [], findRubricStructureErrors: () => [], buildQualityFeedback: () => "" },
      "../../templates": { learningPlanColumnRoles: require("../src/modules/templates").learningPlanColumnRoles, allowsIndependentWeeklySources: require("../src/modules/templates").allowsIndependentWeeklySources, buildZodSchema: () => ({}), buildJsonShapeGuide: () => "", editableVariableNames: s => s.variables.map(v => v.name), editableLoops: s => s.loops, lockedFieldNames: () => new Set() },
      "../../../shared/lib/llm-client": { setTtfbTimeoutOverride: () => {} },
      "./reference-postprocess": { planSectionReferenceCitations: async () => null },
    };
    const originalLoad = Module._load;
    const cached = require.cache[generationPath];
    let result;
    try {
      Module._load = function(request, parent, ...args) {
        if (parent?.filename === generationPath && Object.hasOwn(stubs, request)) return stubs[request];
        return originalLoad.call(this, request, parent, ...args);
      };
      delete require.cache[generationPath];
      const { generateFullChunked } = require(generationPath);
      Module._load = originalLoad;
      result = await generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing" }, schemaOptions: {},
        contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 }, contextReadKeysByKey: {},
        onEvent: (type, message) => events.push({ type, message }) });
    } finally {
      Module._load = originalLoad;
      if (cached) require.cache[generationPath] = cached;
      else delete require.cache[generationPath];
    }
    return { calls, events, result };
  }

  const bothPass = await runWith([bothRows]);
  assert.equal(bothPass.calls.length, 1, "round 21: a row carrying both clauses passes first pass");
  assert.equal(bothPass.events.filter(e => e.type === "policy_clauses_present").length, 1);
  assert.equal(bothPass.events.filter(e => e.type === "policy_clauses_incomplete").length, 0);

  const split = await runWith([fieldWideRows, bothRows]);
  assert.equal(split.calls.length, 1, "round 21: field-wide hit split across rows no longer passes — incomplete note, no repair call");
  assert.deepEqual(split.result.course_outcomes, fieldWideRows, "round 21: incomplete draft ships unchanged");
  assert.equal(split.events.filter(e => e.type === "policy_clauses_incomplete").length, 1);
  assert.equal(split.events.filter(e => e.type === "policy_clauses_present").length, 0);
  assert.match(split.events.find(e => e.type === "policy_clauses_incomplete").message, /course outcome \(course_outcomes\.course_outcome\) missing canonical ai clause "responsible use of artificial intelligence in this field"/, "round 21: incomplete note names the field and missing canonical dimension text");

  const aiOnly = await runWith([aiOnlyRows, bothRows]);
  assert.equal(aiOnly.calls.length, 1, "round 21: AI-only row emits an incomplete note, no repair call");
  assert.match(aiOnly.events.find(e => e.type === "policy_clauses_incomplete").message, /course outcome \(course_outcomes\.course_outcome\) missing canonical gad clause "ethical, inclusive and gender-responsive practice"/, "round 21/24: note names the field and the missing canonical dimension text");
  assert.deepEqual(aiOnly.result.course_outcomes, aiOnlyRows);

  const plainOutcome = { course_outcome: "Analyze data sets and report findings.", course_indicator: validIndicator };
  const middleBothRows = [plainOutcome, bothRows[0], plainOutcome];
  const middleBoth = await runWith([middleBothRows]);
  assert.equal(middleBoth.calls.length, 1, "round 22: only the middle row carries both clauses — row-scoped presence passes");
  assert.equal(middleBoth.events.filter(e => e.type === "policy_clauses_present").length, 1);
  assert.equal(middleBoth.events.filter(e => e.type === "policy_clauses_incomplete").length, 0);

  const splitThreeRows = [
    { course_outcome: "Demonstrate ethical, inclusive and gender-responsive practice.", course_indicator: validIndicator },
    plainOutcome,
    { course_outcome: "Apply responsible use of artificial intelligence in reporting.", course_indicator: validIndicator },
  ];
  const splitThree = await runWith([splitThreeRows, bothRows]);
  assert.equal(splitThree.calls.length, 1, "round 22: clauses split across rows 1 and 3 — incomplete note, no repair call");
  assert.deepEqual(splitThree.result.course_outcomes, splitThreeRows, "round 22: incomplete draft ships unchanged");
  assert.equal(splitThree.events.filter(e => e.type === "policy_clauses_incomplete").length, 1);
});

// Round 12 (§3.4): F1 scoped CQI line + course_requirements clause-bleed check.
test("F1: the CQI chunk receives the scoped containment line, not the full policy", async () => {
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const calls = [];
  const structure = {
    variables: [{ name: "continuous_quality_improvement_measures", valueSource: "user", semantic: { role: "cqi_measures", confirmed: true } }],
    loops: [{ name: "course_outcomes", valueSource: "user", semantic: { role: "course_outcomes", confirmed: true }, fields: [
      { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
      { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
    ] }],
  };
  const stubs = {
    "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
    "../llm/llm-call": { generateChunkWithRetry: async options => {
      const key = options.schemaOptions.includeKeys[0];
      calls.push({ key, prompt: options.syllabusPrompt });
      return key === "course_outcomes"
        ? { course_outcomes: [{ course_outcome: "Outcome", course_indicator: "Indicator" }] }
        : { [key]: "<p>Quality review text.</p>" };
    } },
    "./output-quality": { activeLoopsFor: () => [], findRowDefects: () => [], findRubricStructureErrors: () => [], buildQualityFeedback: () => "" },
    "../../templates": { learningPlanColumnRoles: require("../src/modules/templates").learningPlanColumnRoles, allowsIndependentWeeklySources: require("../src/modules/templates").allowsIndependentWeeklySources, buildZodSchema: () => ({}), buildJsonShapeGuide: () => "", editableVariableNames: s => s.variables.map(v => v.name), editableLoops: s => s.loops, lockedFieldNames: () => new Set() },
    "../../../shared/lib/llm-client": { setTtfbTimeoutOverride: () => {} },
    "./reference-postprocess": { planSectionReferenceCitations: async () => null },
  };
  const originalLoad = Module._load;
  const cached = require.cache[generationPath];
  try {
    Module._load = function(request, parent, ...args) {
      if (parent?.filename === generationPath && Object.hasOwn(stubs, request)) return stubs[request];
      return originalLoad.call(this, request, parent, ...args);
    };
    delete require.cache[generationPath];
    const { generateFullChunked } = require(generationPath);
    Module._load = originalLoad;
    await generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing" }, schemaOptions: {},
      contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 }, contextReadKeysByKey: {} });
  } finally {
    Module._load = originalLoad;
    if (cached) require.cache[generationPath] = cached;
    else delete require.cache[generationPath];
  }
  const cqiCall = calls.find(call => call.key === "continuous_quality_improvement_measures");
  assert.ok(cqiCall, "the CQI chunk ran");
  assert.match(cqiCall.prompt, /QUALITY-MECHANISMS CONTAINMENT: this cell describes the course's own quality mechanisms in course terms and does not name the institutional dimensions or the mandated clauses; institutional dimension prose belongs only to the orientation row and the mandated course-outcome\/course-indicator clauses\./);
  assert.doesNotMatch(cqiCall.prompt, /only when its own content genuinely does/, "the old permission the bleed sweep cannot honour is gone");
  assert.doesNotMatch(cqiCall.prompt, /INSTITUTIONAL CONTENT POLICY:/, "the full six-rule policy is not delivered to the CQI chunk");
  assert.doesNotMatch(cqiCall.prompt, /orientation week \(Week 1\) of the learning plan opens with/);
});

// Direct canonical check: when at least one fixed MANDATED_CLAUSES text
// appears, both must appear in the outcome/indicator rows
// (case-insensitive, round-21 same-row rule). No model declaration is
// involved any more.
test("direct canonical check geometry — canonical rows emit present, rows missing a canonical text emit incomplete naming it, same-row split names row+dimension, draft always ships unchanged with one model call", async () => {
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const structure = { loops: [{ name: "course_outcomes", valueSource: "user", semantic: { role: "course_outcomes", confirmed: true }, fields: [
    { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
    { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
  ] }], variables: [] };
  const row = (outcome, indicator) => ({ course_outcome: outcome, course_indicator: indicator });
  const bothText = "Demonstrate ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.";
  const bothIndicator = "Applies ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.";
  const bothRows = [row(bothText, bothIndicator)];
  async function runWith(sequence) {
    const calls = [];
    const events = [];
    const stubs = {
      "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
      "../llm/llm-call": { generateChunkWithRetry: async options => {
        const key = options.schemaOptions.includeKeys[0];
        calls.push({ key, prompt: options.syllabusPrompt });
        const entry = sequence[Math.min(calls.length - 1, sequence.length - 1)];
        return { [key]: structuredClone(entry.rows) };
      } },
      "./output-quality": { activeLoopsFor: () => [], findRowDefects: () => [], findRubricStructureErrors: () => [], buildQualityFeedback: () => "" },
      "../../templates": { learningPlanColumnRoles: require("../src/modules/templates").learningPlanColumnRoles, allowsIndependentWeeklySources: require("../src/modules/templates").allowsIndependentWeeklySources, buildZodSchema: () => ({}), buildJsonShapeGuide: () => "", editableVariableNames: s => s.variables.map(v => v.name), editableLoops: s => s.loops, lockedFieldNames: () => new Set() },
      "../../../shared/lib/llm-client": { setTtfbTimeoutOverride: () => {} },
      "./reference-postprocess": { planSectionReferenceCitations: async () => null },
    };
    const originalLoad = Module._load;
    const cached = require.cache[generationPath];
    let result;
    try {
      Module._load = function(request, parent, ...args) {
        if (parent?.filename === generationPath && Object.hasOwn(stubs, request)) return stubs[request];
        return originalLoad.call(this, request, parent, ...args);
      };
      delete require.cache[generationPath];
      const { generateFullChunked } = require(generationPath);
      Module._load = originalLoad;
      result = await generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing" }, schemaOptions: {},
        contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 }, contextReadKeysByKey: {},
        onEvent: (type, message) => events.push({ type, message }) });
    } finally {
      Module._load = originalLoad;
      if (cached) require.cache[generationPath] = cached;
      else delete require.cache[generationPath];
    }
    return { calls, events, result };
  }

  const vacuousRows = [row("Demonstrate safe computing practice and responsible use of artificial intelligence in this field.",
    "Applies safe computing practice and responsible use of artificial intelligence in this field.")];
  const paraphrase = await runWith([{ rows: vacuousRows }, { rows: bothRows }]);
  assert.equal(paraphrase.calls.length, 1, "direct check: rows missing the canonical gad text emit an incomplete note, no repair call");
  assert.equal(paraphrase.events.filter(e => e.type === "policy_clauses_incomplete").length, 1);
  assert.equal(paraphrase.events.filter(e => e.type === "policy_clauses_present").length, 0);
  assert.match(paraphrase.events.find(e => e.type === "policy_clauses_incomplete").message, /missing canonical gad clause "ethical, inclusive and gender-responsive practice"/, "direct check: note names the missing canonical gad text");
  assert.deepEqual(paraphrase.result.course_outcomes, vacuousRows, "direct check: incomplete draft ships unchanged");

  const present = await runWith([{ rows: bothRows }]);
  assert.equal(present.calls.length, 1, "direct check: canonical rows pass on the first pass, one model call");
  assert.equal(present.events.filter(e => e.type === "policy_clauses_present").length, 1);
  assert.equal(present.events.filter(e => e.type === "policy_clauses_incomplete").length, 0);

  const splitRows = [
    row("Demonstrate ethical, inclusive and gender-responsive practice in all reporting.", bothIndicator),
    row("Apply responsible use of artificial intelligence in this field throughout.", bothIndicator),
  ];
  const split = await runWith([{ rows: splitRows }, { rows: bothRows }]);
  assert.equal(split.calls.length, 1, "direct check: same-row split emits an incomplete note, no repair call");
  assert.match(split.events.find(e => e.type === "policy_clauses_incomplete").message, /course outcome row 2 \(course_outcomes\.course_outcome\) missing gad/, "direct check: split note names the partial row and missing dimension");
  assert.deepEqual(split.result.course_outcomes, splitRows, "direct check: split draft ships unchanged");
});

// Direct canonical check pins: paraphrase rows with neither canonical
// text are judged not applicable and ship verbatim (no repair, no event);
// capitalised canonical rows pass (matching is case-insensitive on
// normalised row text).
test("direct canonical check: paraphrase rows with neither canonical text skip, capitalised canonical rows pass", async () => {
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const structure = { loops: [{ name: "course_outcomes", valueSource: "user", semantic: { role: "course_outcomes", confirmed: true }, fields: [
    { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
    { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
  ] }], variables: [] };
  const row = (outcome, indicator) => ({ course_outcome: outcome, course_indicator: indicator });
  const bothRows = [row("Demonstrate ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.",
    "Applies ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.")];
  async function runWith(sequence) {
    const calls = [];
    const events = [];
    const stubs = {
      "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
      "../llm/llm-call": { generateChunkWithRetry: async options => {
        const key = options.schemaOptions.includeKeys[0];
        calls.push({ key, prompt: options.syllabusPrompt });
        const entry = sequence[Math.min(calls.length - 1, sequence.length - 1)];
        return { [key]: structuredClone(entry.rows) };
      } },
      "./output-quality": { activeLoopsFor: () => [], findRowDefects: () => [], findRubricStructureErrors: () => [], buildQualityFeedback: () => "" },
      "../../templates": { learningPlanColumnRoles: require("../src/modules/templates").learningPlanColumnRoles, allowsIndependentWeeklySources: require("../src/modules/templates").allowsIndependentWeeklySources, buildZodSchema: () => ({}), buildJsonShapeGuide: () => "", editableVariableNames: s => s.variables.map(v => v.name), editableLoops: s => s.loops, lockedFieldNames: () => new Set() },
      "../../../shared/lib/llm-client": { setTtfbTimeoutOverride: () => {} },
      "./reference-postprocess": { planSectionReferenceCitations: async () => null },
    };
    const originalLoad = Module._load;
    const cached = require.cache[generationPath];
    let result;
    try {
      Module._load = function(request, parent, ...args) {
        if (parent?.filename === generationPath && Object.hasOwn(stubs, request)) return stubs[request];
        return originalLoad.call(this, request, parent, ...args);
      };
      delete require.cache[generationPath];
      const { generateFullChunked } = require(generationPath);
      Module._load = originalLoad;
      result = await generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing" }, schemaOptions: {},
        contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 }, contextReadKeysByKey: {},
        onEvent: (type, message) => events.push({ type, message }) });
    } finally {
      Module._load = originalLoad;
      if (cached) require.cache[generationPath] = cached;
      else delete require.cache[generationPath];
    }
    return { calls, events, result };
  }

  const paraphraseRows = [row("Demonstrate gender-responsive practice and responsible use of artificial intelligence in every report.",
    "Applies gender-responsive practice and responsible use of artificial intelligence during coursework.")];
  const paraphrase = await runWith([{ rows: paraphraseRows }, { rows: bothRows }]);
  assert.equal(paraphrase.calls.length, 1, "direct canonical check: paraphrase rows with neither canonical text are judged not applicable — no repair");
  assert.deepEqual(paraphrase.result.course_outcomes, paraphraseRows, "direct canonical check: not-applicable draft ships verbatim");
  assert.equal(paraphrase.events.filter(e => e.type.startsWith("policy_clause")).length, 0, "direct canonical check: no policy_clauses_* event when neither clause appears");

  const capitalisedRows = [row("Ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field are demonstrated in every project.",
    "Ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field guide each team activity.")];
  const capitalised = await runWith([{ rows: capitalisedRows }]);
  assert.equal(capitalised.calls.length, 1, "direct canonical check: capitalised canonical rows pass on the first pass (case-insensitive row match)");
  assert.equal(capitalised.events.filter(e => e.type === "policy_clauses_present").length, 1);
  assert.equal(capitalised.events.filter(e => e.type === "policy_clauses_incomplete").length, 0);
});
