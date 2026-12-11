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
  assert.match(outcomesCall.prompt, /copy these canonical clauses verbatim into at least one generated course outcome and at least one generated course indicator/);
  assert.match(outcomesCall.prompt, /ethical, inclusive and gender-responsive practice/);
  assert.match(outcomesCall.prompt, /responsible use of artificial intelligence in this field/);
  assert.doesNotMatch(outcomesCall.prompt, /for example "ethical, inclusive/, "canonical wording is required verbatim, not an example to paraphrase");
  assert.match(outcomesCall.prompt, /in a construction where the dimension is the requirement — never appended as a trailing participle/);
  assert.match(outcomesCall.prompt, /not a generic integration\/consolidation outcome/);
  assert.match(outcomesCall.prompt, /Verify both canonical clause texts are present in the submitted course outcomes and course indicators before finishing/);
});

// M1 bounded repair: clauses already present → no retry; first response
// omits them → exactly one focused retry supplies them; both omit → the
// first draft is kept verbatim (no fabrication) with one recorded miss.
test("M1: outcomes clause repair retries once, records a persistent miss, and stays idle when present", async () => {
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
        return { [key]: structuredClone(sequence[Math.min(calls.length - 1, sequence.length - 1)]), _mandatedClauses: { gad: "ethical, inclusive and gender-responsive practice", ai: "responsible use of artificial intelligence in this field" } };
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
  assert.equal(present.events.filter(e => e.type === "policy_clause_missing").length, 0);
  assert.equal(present.events.filter(e => e.type === "policy_clauses_present").length, 1,
    "first-pass success is recorded so a clean run is distinguishable from a detector that never fired");

  const repaired = await runWith([plainRows, clauseRows]);
  assert.equal(repaired.calls.length, 2, "omitted clauses: exactly one repair retry");
  assert.deepEqual(repaired.result.course_outcomes, clauseRows, "the retry rows ship");
  assert.equal(repaired.events.filter(e => e.type === "policy_clause_missing").length, 0);

  const missing = await runWith([plainRows, plainRows]);
  assert.equal(missing.calls.length, 2, "persistent miss: one retry, never a loop");
  assert.deepEqual(missing.result.course_outcomes, plainRows, "no fabrication: the first draft ships verbatim");
  assert.equal(missing.events.filter(e => e.type === "policy_clause_missing").length, 1, "one recorded miss event");
});

// Round 21 gap 1: mandated-clause presence is ROW-scoped — one row must
// carry BOTH clauses. A field-wide hit split across rows no longer passes
// (QA-ADV-183330: CI12 carried neither clause while a sibling row did).
test("round 21: clause presence is row-scoped — field-wide split hits trigger repair naming row and missing dimension, a both-clauses row passes", async () => {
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
        return { [key]: structuredClone(sequence[Math.min(calls.length - 1, sequence.length - 1)]), _mandatedClauses: { gad: "ethical, inclusive and gender-responsive practice", ai: "responsible use of artificial intelligence in this field" } };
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
  assert.equal(bothPass.events.filter(e => e.type === "policy_clause_missing").length, 0);

  const split = await runWith([fieldWideRows, bothRows]);
  assert.equal(split.calls.length, 2, "round 21: field-wide hit split across rows no longer passes — repair fires");
  assert.deepEqual(split.result.course_outcomes, bothRows, "round 21: repaired both-in-row draft ships");
  assert.equal(split.events.filter(e => e.type === "policy_clauses_repaired").length, 1);

  const aiOnly = await runWith([aiOnlyRows, bothRows]);
  assert.equal(aiOnly.calls.length, 2, "round 21: AI-only row triggers the bounded repair");
  assert.match(aiOnly.calls.at(-1).prompt, /course outcome \(course_outcomes\.course_outcome\) missing declared gad clause text/, "round 21/24: retry names the field and the missing declared dimension");
  assert.deepEqual(aiOnly.result.course_outcomes, bothRows);

  const plainOutcome = { course_outcome: "Analyze data sets and report findings.", course_indicator: validIndicator };
  const middleBothRows = [plainOutcome, bothRows[0], plainOutcome];
  const middleBoth = await runWith([middleBothRows]);
  assert.equal(middleBoth.calls.length, 1, "round 22: only the middle row carries both clauses — row-scoped presence passes");
  assert.equal(middleBoth.events.filter(e => e.type === "policy_clauses_present").length, 1);
  assert.equal(middleBoth.events.filter(e => e.type === "policy_clause_missing").length, 0);

  const splitThreeRows = [
    { course_outcome: "Demonstrate ethical, inclusive and gender-responsive practice.", course_indicator: validIndicator },
    plainOutcome,
    { course_outcome: "Apply responsible use of artificial intelligence in reporting.", course_indicator: validIndicator },
  ];
  const splitThree = await runWith([splitThreeRows, bothRows]);
  assert.equal(splitThree.calls.length, 2, "round 22: clauses split across rows 1 and 3 — repair fires");
  assert.deepEqual(splitThree.result.course_outcomes, bothRows, "round 22: repaired draft ships");
  assert.equal(splitThree.events.filter(e => e.type === "policy_clauses_repaired").length, 1);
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
  assert.match(cqiCall.prompt, /QUALITY-MECHANISMS CONTAINMENT: institutional dimension prose belongs to the orientation row and the mandated clauses; this cell writes about the course's own quality mechanisms and carries a dimension only when its own content genuinely does\./);
  assert.doesNotMatch(cqiCall.prompt, /INSTITUTIONAL CONTENT POLICY:/, "the full six-rule policy is not delivered to the CQI chunk");
  assert.doesNotMatch(cqiCall.prompt, /orientation week \(Week 1\) of the learning plan opens with/);
});

test("round 12: clause-bleed check — clean skips, bleed re-asks once, persistent bleed ships with one policy_bleed event, seeded evidence skips", async () => {
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const structure = { loops: [
    { name: "course_outcomes", valueSource: "user", semantic: { role: "course_outcomes", confirmed: true }, fields: [
      { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
      { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
    ] },
    { name: "course_requirements", valueSource: "user", semantic: { role: "course_requirements", confirmed: true }, fields: [
      { name: "project_tasks", valueSource: "user" },
    ] },
  ], variables: [] };
  const clauseRows = [{
    course_outcome: "Demonstrate ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.",
    course_indicator: "Applies ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.",
  }];
  const cleanReq = [{ project_tasks: "Each group completes a statistical study and reports findings in a written report." }];
  const bleedingReq = [{ project_tasks: "The study documents ethical, inclusive and gender-responsive data handling and responsible use of artificial intelligence in this field." }];
  async function runWith(sequence, courseDescription = "Probability and statistics for computing.") {
    const calls = [];
    const events = [];
    const stubs = {
      "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
      "../llm/llm-call": { generateChunkWithRetry: async options => {
        calls.push(options.schemaOptions.includeKeys[0]);
        const entry = sequence[Math.min(calls.length - 1, sequence.length - 1)];
        return { course_outcomes: structuredClone(clauseRows), course_requirements: structuredClone(entry), _mandatedClauses: { gad: "ethical, inclusive and gender-responsive practice", ai: "responsible use of artificial intelligence in this field" } };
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
      result = await generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing", courseDescription }, schemaOptions: {},
        contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 }, contextReadKeysByKey: {},
        onEvent: (type, message) => events.push({ type, message }) });
    } finally {
      Module._load = originalLoad;
      if (cached) require.cache[generationPath] = cached;
      else delete require.cache[generationPath];
    }
    return { calls, events, result };
  }

  const clean = await runWith([cleanReq]);
  assert.equal(clean.calls.length, 1, "clean requirements: zero extra model calls");
  assert.equal(clean.events.filter(e => e.type === "policy_bleed").length, 0, "clean requirements: no event");
  assert.deepEqual(clean.result.course_requirements, cleanReq);

  const cleaned = await runWith([bleedingReq, cleanReq]);
  assert.equal(cleaned.calls.length, 2, "bleeding requirements: exactly one re-ask");
  assert.deepEqual(cleaned.result.course_requirements, cleanReq, "the cleaned retry ships");
  assert.equal(cleaned.events.filter(e => e.type === "policy_bleed").length, 0);

  const persistent = await runWith([bleedingReq, bleedingReq]);
  assert.equal(persistent.calls.length, 2, "persistent bleed: one re-ask, never a loop");
  assert.deepEqual(persistent.result.course_requirements, bleedingReq, "fail-open: first draft ships verbatim");
  const bleedEvents = persistent.events.filter(e => e.type === "policy_bleed");
  assert.equal(bleedEvents.length, 1, "exactly one policy_bleed event");
  assert.match(bleedEvents[0].message, /course_requirements/);

  const seeded = await runWith([bleedingReq], "Inclusive design and responsible artificial intelligence in computing practice, with gender-responsive methods.");
  assert.equal(seeded.calls.length, 1, "seeded evidence carries the vocabulary: check skipped entirely");
  assert.equal(seeded.events.filter(e => e.type === "policy_bleed").length, 0);
  assert.deepEqual(seeded.result.course_requirements, bleedingReq);
});

// Round 14: the same scoped bleed check extended to the
// continuous_quality_improvement_measures cell (acceptance evidence: CQI
// carried an AI disclosure sentence in 2 of 3 realistic runs despite F1).
test("round 14/15: CQI clause-bleed check — clean skips, bleed re-asks once and ships cleaned with a repaired event, persistent ships with one event naming the field, seeded evidence skips, both cells in one chunk re-ask once total, saved target cells do not self-seed the skip", async () => {
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const clauseRows = [{
    course_outcome: "Demonstrate ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.",
    course_indicator: "Applies ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.",
  }];
  const cleanReq = [{ project_tasks: "Each group completes a statistical study and reports findings in a written report." }];
  const bleedingReq = [{ project_tasks: "The study documents ethical, inclusive and gender-responsive data handling and responsible use of artificial intelligence in this field." }];
  const cleanCqi = "<p>Student performance is reviewed each term and assessment tasks are recalibrated.</p>";
  const bleedingCqi = "<p>Project reports lacking a data privacy, bias avoidance and responsible AI disclosure are returned for revision before the final grade is computed.</p>";
  const outcomesLoop = { name: "course_outcomes", valueSource: "user", semantic: { role: "course_outcomes", confirmed: true }, fields: [
    { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
    { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
  ] };
  const requirementsLoop = { name: "course_requirements", valueSource: "user", semantic: { role: "course_requirements", confirmed: true }, fields: [
    { name: "project_tasks", valueSource: "user" },
  ] };
  // Production shape: CQI (role cqi_measures) plans into the assessment
  // chunk, requirements into outcomes — separate chunks, one re-ask each max.
  const separateStructure = { loops: [structuredClone(outcomesLoop), structuredClone(requirementsLoop)],
    variables: [{ name: "continuous_quality_improvement_measures", valueSource: "user", semantic: { role: "cqi_measures", confirmed: true } }] };
  // One-chunk shape: the CQI variable carries a planner role that lands in
  // the outcomes chunk, so both target cells share one chunk.
  const combinedStructure = { loops: [structuredClone(outcomesLoop), structuredClone(requirementsLoop)],
    variables: [{ name: "continuous_quality_improvement_measures", valueSource: "user", semantic: { role: "alignment", confirmed: true } }] };

  async function runWith(structure, { reqSeq = [cleanReq], cqiSeq = [cleanCqi], courseDescription = "Probability and statistics for computing.", currentContents } = {}) {
    const calls = [];
    const events = [];
    const counters = { req: 0, cqi: 0 };
    const stubs = {
      "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
      "../llm/llm-call": { generateChunkWithRetry: async options => {
        const keys = options.schemaOptions.includeKeys;
        calls.push({ keys, prompt: options.syllabusPrompt });
        const hasReq = keys.includes("course_requirements");
        const hasCqi = keys.includes("continuous_quality_improvement_measures");
        const out = {};
        if (hasReq) out.course_requirements = structuredClone(reqSeq[Math.min(counters.req++, reqSeq.length - 1)]);
        if (hasCqi) out.continuous_quality_improvement_measures = cqiSeq[Math.min(counters.cqi++, cqiSeq.length - 1)];
        if (keys.includes("course_outcomes")) out.course_outcomes = structuredClone(clauseRows); if (keys.includes("course_outcomes")) out._mandatedClauses = { gad: "ethical, inclusive and gender-responsive practice", ai: "responsible use of artificial intelligence in this field" };
        return out;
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
      result = await generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing", courseDescription, ...(currentContents ? { currentContents } : {}) }, schemaOptions: {},
        contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 }, contextReadKeysByKey: {},
        onEvent: (type, message) => events.push({ type, message }) });
    } finally {
      Module._load = originalLoad;
      if (cached) require.cache[generationPath] = cached;
      else delete require.cache[generationPath];
    }
    return { calls, events, result };
  }

  const clean = await runWith(separateStructure);
  assert.equal(clean.calls.length, 2, "clean CQI and requirements: one call per chunk, no re-ask");
  assert.equal(clean.events.filter(e => e.type === "policy_bleed").length, 0, "clean CQI: no event");
  assert.equal(clean.result.continuous_quality_improvement_measures, cleanCqi);

  const cleaned = await runWith(separateStructure, { cqiSeq: [bleedingCqi, cleanCqi] });
  assert.equal(cleaned.calls.length, 3, "bleeding CQI: exactly one re-ask in its chunk");
  assert.equal(cleaned.result.continuous_quality_improvement_measures, cleanCqi, "the cleaned retry ships");
  assert.equal(cleaned.events.filter(e => e.type === "policy_bleed").length, 0);
  const repairedEvents = cleaned.events.filter(e => e.type === "policy_bleed_repaired");
  assert.equal(repairedEvents.length, 1, "round 15: a successful repair emits exactly one success-side event");
  assert.match(repairedEvents[0].message, /continuous_quality_improvement_measures/, "round 15: repaired event names the field");
  const cqiRetryPrompt = cleaned.calls.filter(call => call.keys.includes("continuous_quality_improvement_measures")).at(-1).prompt;
  assert.match(cqiRetryPrompt, /continuous_quality_improvement_measures/, "re-ask names the CQI cell");

  const persistent = await runWith(separateStructure, { cqiSeq: [bleedingCqi, bleedingCqi] });
  assert.equal(persistent.calls.length, 3, "persistent CQI bleed: one re-ask, never a loop");
  assert.equal(persistent.result.continuous_quality_improvement_measures, bleedingCqi, "fail-open: first draft ships verbatim");
  const persistentEvents = persistent.events.filter(e => e.type === "policy_bleed");
  assert.equal(persistentEvents.length, 1, "exactly one policy_bleed event");
  assert.equal(persistent.events.filter(e => e.type === "policy_bleed_repaired").length, 0, "persistent bleed: no repaired event");
  assert.match(persistentEvents[0].message, /continuous_quality_improvement_measures/);

  const seeded = await runWith(separateStructure, { cqiSeq: [bleedingCqi],
    courseDescription: "Inclusive design and responsible artificial intelligence in computing practice, with gender-responsive methods." });
  assert.equal(seeded.calls.length, 2, "seeded evidence carries the vocabulary: CQI check skipped");
  assert.equal(seeded.events.filter(e => e.type === "policy_bleed").length, 0);
  assert.equal(seeded.result.continuous_quality_improvement_measures, bleedingCqi);

  const bothOneChunk = await runWith(combinedStructure, { reqSeq: [bleedingReq, cleanReq], cqiSeq: [bleedingCqi, cleanCqi] });
  assert.equal(bothOneChunk.calls.length, 2, "both cells bleeding in one chunk: exactly one re-ask total, not two");
  assert.deepEqual(bothOneChunk.result.course_requirements, cleanReq, "cleaned requirements ship");
  assert.equal(bothOneChunk.result.continuous_quality_improvement_measures, cleanCqi, "cleaned CQI ships");
  assert.equal(bothOneChunk.events.filter(e => e.type === "policy_bleed").length, 0);
  const combinedRetryPrompt = bothOneChunk.calls.at(-1).prompt;
  assert.match(combinedRetryPrompt, /course_requirements/);
  assert.match(combinedRetryPrompt, /continuous_quality_improvement_measures/);
  const combinedRepaired = bothOneChunk.events.filter(e => e.type === "policy_bleed_repaired");
  assert.equal(combinedRepaired.length, 1, "round 15: one repaired event for the one re-ask");
  assert.match(combinedRepaired[0].message, /course_requirements/);
  assert.match(combinedRepaired[0].message, /continuous_quality_improvement_measures/);

  // Round 15: a target cell's own saved value must not seed the skip — on a
  // populated re-run it would disable its own check. Description/PO
  // evidence still skips.
  const savedCqiBleeding = await runWith(separateStructure, { cqiSeq: [bleedingCqi, cleanCqi],
    currentContents: { continuous_quality_improvement_measures: bleedingCqi } });
  assert.equal(savedCqiBleeding.calls.length, 3, "round 15: saved bleeding CQI does not disable the check — re-ask fires");
  assert.equal(savedCqiBleeding.result.continuous_quality_improvement_measures, cleanCqi, "round 15: cleaned retry ships over the saved bleed");
  assert.equal(savedCqiBleeding.events.filter(e => e.type === "policy_bleed_repaired").length, 1, "round 15: repair of the saved-bleed cell is reported");

  const savedReqBleeding = await runWith(separateStructure, { reqSeq: [bleedingReq, cleanReq],
    currentContents: { course_requirements: structuredClone(bleedingReq) } });
  assert.equal(savedReqBleeding.calls.length, 3, "round 15: saved bleeding requirements do not disable the check — re-ask fires");
  assert.deepEqual(savedReqBleeding.result.course_requirements, cleanReq);

  const savedCellPlusSeededDescription = await runWith(separateStructure, { cqiSeq: [bleedingCqi],
    currentContents: { continuous_quality_improvement_measures: bleedingCqi },
    courseDescription: "Inclusive design and responsible artificial intelligence in computing practice, with gender-responsive methods." });
  assert.equal(savedCellPlusSeededDescription.calls.length, 2, "round 15: description evidence still skips even when the saved cell carries the vocabulary");
  assert.equal(savedCellPlusSeededDescription.events.filter(e => e.type === "policy_bleed").length, 0);
  assert.equal(savedCellPlusSeededDescription.events.filter(e => e.type === "policy_bleed_repaired").length, 0);
});

// Round 16: QA-ADV-172839 — paraphrased institutional vocabulary ("a signed
// disclosure of AI assistance", "sex- or group-disaggregated summaries")
// in course_requirements slipped past the mandated-clause patterns. The
// check now runs as an assembly sweep over the two target cells with wider
// bleed patterns, regardless of which chunk produced the cell.
test("round 16: assembly sweep catches the paraphrased QA-ADV-172839 bleed in any chunk — requirements and non-outcomes-chunk CQI are swept with one re-ask per run", async () => {
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const clauseRows = [{
    course_outcome: "Demonstrate ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.",
    course_indicator: "Applies ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.",
  }];
  const cleanReq = [{ project_tasks: "Each group completes a statistical study and reports findings in a written report." }];
  const paraphraseReq = [
    { project_tasks: "Midterm Project: Students submit a cleaned dataset. The submission includes a signed disclosure of data sources, any artificial intelligence assistance, and any sex- or group-disaggregated summaries." },
    { project_tasks: "Final Project: Teams submit a written report. The output includes a signed disclosure of AI assistance." },
  ];
  const cleanCqi = "<p>Student performance is reviewed each term and assessment tasks are recalibrated.</p>";
  const paraphraseCqi = "<p>Project reports lacking a signed disclosure of AI assistance are returned for revision before the final grade is computed.</p>";
  const structure = { loops: [
    { name: "course_outcomes", valueSource: "user", semantic: { role: "course_outcomes", confirmed: true }, fields: [
      { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
      { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
    ] },
    { name: "course_requirements", valueSource: "user", semantic: { role: "course_requirements", confirmed: true }, fields: [
      { name: "project_tasks", valueSource: "user" },
    ] },
  ], variables: [{ name: "continuous_quality_improvement_measures", valueSource: "user", semantic: { role: "cqi_measures", confirmed: true } }] };

  async function runWith({ reqSeq = [cleanReq], cqiSeq = [cleanCqi], courseDescription = "Probability and statistics for computing." } = {}) {
    const calls = [];
    const events = [];
    const counters = { req: 0, cqi: 0 };
    const stubs = {
      "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
      "../llm/llm-call": { generateChunkWithRetry: async options => {
        const keys = options.schemaOptions.includeKeys;
        calls.push({ keys, prompt: options.syllabusPrompt });
        const out = {};
        if (keys.includes("course_requirements")) out.course_requirements = structuredClone(reqSeq[Math.min(counters.req++, reqSeq.length - 1)]);
        if (keys.includes("continuous_quality_improvement_measures")) out.continuous_quality_improvement_measures = cqiSeq[Math.min(counters.cqi++, cqiSeq.length - 1)];
        if (keys.includes("course_outcomes")) out.course_outcomes = structuredClone(clauseRows); if (keys.includes("course_outcomes")) out._mandatedClauses = { gad: "ethical, inclusive and gender-responsive practice", ai: "responsible use of artificial intelligence in this field" };
        return out;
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
      result = await generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing", courseDescription }, schemaOptions: {},
        contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 }, contextReadKeysByKey: {},
        onEvent: (type, message) => events.push({ type, message }) });
    } finally {
      Module._load = originalLoad;
      if (cached) require.cache[generationPath] = cached;
      else delete require.cache[generationPath];
    }
    return { calls, events, result };
  }

  const paraphrasedReq = await runWith({ reqSeq: [paraphraseReq, cleanReq] });
  assert.equal(paraphrasedReq.calls.length, 3, "round 16: paraphrased requirements bleed fires exactly one assembly re-ask");
  assert.deepEqual(paraphrasedReq.result.course_requirements, cleanReq, "round 16: cleaned retry ships");
  const reqRepaired = paraphrasedReq.events.filter(e => e.type === "policy_bleed_repaired");
  assert.equal(reqRepaired.length, 1, "round 16: repaired event emitted");
  assert.match(reqRepaired[0].message, /course_requirements/);
  assert.equal(paraphrasedReq.events.filter(e => e.type === "policy_bleed").length, 0);

  const paraphrasedCqi = await runWith({ cqiSeq: [paraphraseCqi, cleanCqi] });
  assert.equal(paraphrasedCqi.calls.length, 3, "round 16: paraphrased CQI bleed (assessment chunk, outside outcomes) fires");
  assert.deepEqual(paraphrasedCqi.calls.at(-1).keys, ["continuous_quality_improvement_measures"], "round 16: the single re-ask targets the chunk that produced the cell");
  assert.equal(paraphrasedCqi.result.continuous_quality_improvement_measures, cleanCqi, "round 16: cleaned CQI ships");
  assert.match(paraphrasedCqi.events.filter(e => e.type === "policy_bleed_repaired")[0].message, /continuous_quality_improvement_measures/);

  const persistent = await runWith({ reqSeq: [paraphraseReq, paraphraseReq] });
  assert.equal(persistent.calls.length, 3, "round 16: persistent paraphrase — one re-ask per run, never a loop");
  assert.deepEqual(persistent.result.course_requirements, paraphraseReq, "round 16: fail-open, first draft ships verbatim");
  const persistentEvents = persistent.events.filter(e => e.type === "policy_bleed");
  assert.equal(persistentEvents.length, 1, "round 16: exactly one policy_bleed event");
  assert.match(persistentEvents[0].message, /course_requirements/);
  assert.equal(persistent.events.filter(e => e.type === "policy_bleed_repaired").length, 0);

  const seeded = await runWith({ reqSeq: [paraphraseReq],
    courseDescription: "Inclusive design and responsible artificial intelligence in computing practice, with gender-responsive methods." });
  assert.equal(seeded.calls.length, 2, "round 16: description evidence still skips the sweep");
  assert.equal(seeded.events.filter(e => e.type === "policy_bleed").length, 0);
  assert.deepEqual(seeded.result.course_requirements, paraphraseReq);
});

// Round 17 (review-round16 blockers): bare-vocabulary evidence exemption so
// genuine AI/inclusive courses are not reworded; GAD separator fix;
// "responsibly" adverb; over-deleting retry discarded; both-cells-
// different-chunks branch (repair first, event the second).
test("round 17: sweep exemptions and guards — genuine AI and inclusive-design cells exempt via bare-vocabulary evidence, GAD separator phrase and 'Use AI responsibly' match, over-deleting retry discarded, both chunks bleeding repairs first and events second", async () => {
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const clauseRows = [{
    course_outcome: "Demonstrate ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.",
    course_indicator: "Applies ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.",
  }];
  const cleanReq = [{ project_tasks: "Each group completes a statistical study and reports findings in a written report." }];
  const cleanCqi = "<p>Student performance is reviewed each term and assessment tasks are recalibrated.</p>";
  const bleedingReq = [{ project_tasks: "The study documents ethical, inclusive and gender-responsive data handling and responsible use of artificial intelligence in this field." }];
  const bleedingCqi = "<p>Project reports lacking a data privacy, bias avoidance and responsible AI disclosure are returned for revision before the final grade is computed.</p>";
  const structure = { loops: [
    { name: "course_outcomes", valueSource: "user", semantic: { role: "course_outcomes", confirmed: true }, fields: [
      { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
      { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
    ] },
    { name: "course_requirements", valueSource: "user", semantic: { role: "course_requirements", confirmed: true }, fields: [
      { name: "project_tasks", valueSource: "user" },
    ] },
  ], variables: [{ name: "continuous_quality_improvement_measures", valueSource: "user", semantic: { role: "cqi_measures", confirmed: true } }] };

  async function runWith({ reqSeq = [cleanReq], cqiSeq = [cleanCqi], courseDescription = "Probability and statistics for computing." } = {}) {
    const calls = [];
    const events = [];
    const counters = { req: 0, cqi: 0 };
    const stubs = {
      "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
      "../llm/llm-call": { generateChunkWithRetry: async options => {
        const keys = options.schemaOptions.includeKeys;
        calls.push({ keys, prompt: options.syllabusPrompt });
        const out = {};
        if (keys.includes("course_requirements")) out.course_requirements = structuredClone(reqSeq[Math.min(counters.req++, reqSeq.length - 1)]);
        if (keys.includes("continuous_quality_improvement_measures")) out.continuous_quality_improvement_measures = cqiSeq[Math.min(counters.cqi++, cqiSeq.length - 1)];
        if (keys.includes("course_outcomes")) out.course_outcomes = structuredClone(clauseRows); if (keys.includes("course_outcomes")) out._mandatedClauses = { gad: "ethical, inclusive and gender-responsive practice", ai: "responsible use of artificial intelligence in this field" };
        return out;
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
      result = await generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing", courseDescription }, schemaOptions: {},
        contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 }, contextReadKeysByKey: {},
        onEvent: (type, message) => events.push({ type, message }) });
    } finally {
      Module._load = originalLoad;
      if (cached) require.cache[generationPath] = cached;
      else delete require.cache[generationPath];
    }
    return { calls, events, result };
  }
  const bleedAndRepaired = run => ({
    bleed: run.events.filter(e => e.type === "policy_bleed"),
    repaired: run.events.filter(e => e.type === "policy_bleed_repaired"),
  });

  const genuineAiReq = [{ project_tasks: "Students use AI-assisted drafting tools and study machine learning models throughout the course." }];
  const genuineAi = await runWith({ reqSeq: [genuineAiReq],
    courseDescription: "An introduction to artificial intelligence and machine learning for computing." });
  assert.equal(genuineAi.calls.length, 2, "round 17: genuine AI course — bare-vocabulary evidence exempts, no re-ask");
  assert.deepEqual(genuineAi.result.course_requirements, genuineAiReq, "round 17: legitimate AI-assisted/machine-learning requirement ships verbatim");
  assert.equal(bleedAndRepaired(genuineAi).bleed.length + bleedAndRepaired(genuineAi).repaired.length, 0);
  const genuineExempt = genuineAi.events.filter(e => e.type === "policy_bleed_exempt");
  assert.equal(genuineExempt.length, 1, "round 18: exactly one exempt event when the exemption applies");
  assert.match(genuineExempt[0].message, /\bai\b/);
  assert.match(genuineExempt[0].message, /course_requirements/);

  const inclusiveReq = [{ project_tasks: "Inclusive design requirement: interfaces must meet accessibility standards for all users." }];
  const inclusive = await runWith({ reqSeq: [inclusiveReq],
    courseDescription: "Inclusive design and accessibility in computing systems." });
  assert.equal(inclusive.calls.length, 2, "round 17: inclusive-design course — accessibility evidence exempts, no re-ask");
  assert.deepEqual(inclusive.result.course_requirements, inclusiveReq, "round 17: legitimate accessibility requirement ships verbatim");
  assert.equal(bleedAndRepaired(inclusive).bleed.length + bleedAndRepaired(inclusive).repaired.length, 0);
  const inclusiveExempt = inclusive.events.filter(e => e.type === "policy_bleed_exempt");
  assert.equal(inclusiveExempt.length, 1, "round 18: exactly one exempt event for the gad dimension");
  assert.match(inclusiveExempt[0].message, /\bgad\b/);
  assert.match(inclusiveExempt[0].message, /course_requirements/);

  const gadOnlyReq = [{ project_tasks: "Reports include summaries disaggregated by sex- or group-disaggregated categories for every subgroup." }];
  const gadOnly = await runWith({ reqSeq: [gadOnlyReq, cleanReq] });
  assert.equal(gadOnly.calls.length, 2, "round 20: soft-only 'sex- or group-disaggregated' phrase no longer fires without a strong institutional term");
  assert.deepEqual(gadOnly.result.course_requirements, gadOnlyReq, "round 20: soft-only requirement ships verbatim");
  assert.equal(gadOnly.events.filter(e => e.type === "policy_bleed_repaired").length, 0);

  const responsiblyReq = [{ project_tasks: "Students must use AI responsibly when drafting reports and citing sources." }];
  const responsibly = await runWith({ reqSeq: [responsiblyReq, cleanReq] });
  assert.equal(responsibly.calls.length, 3, "round 17: 'Use AI responsibly' matches (adverb form)");
  assert.deepEqual(responsibly.result.course_requirements, cleanReq);

  const overDeleting = await runWith({ cqiSeq: [bleedingCqi, "<p>Done.</p>"] });
  assert.equal(overDeleting.calls.length, 3, "round 17: over-deleting retry still consumed the one re-ask");
  assert.equal(overDeleting.result.continuous_quality_improvement_measures, bleedingCqi, "round 17: over-deleting retry discarded — first draft kept verbatim");
  const overDeleteEvents = bleedAndRepaired(overDeleting);
  assert.equal(overDeleteEvents.repaired.length, 0, "round 17: no repaired event for a discarded retry");
  assert.equal(overDeleteEvents.bleed.length, 1, "round 17: exactly one policy_bleed event");
  assert.match(overDeleteEvents.bleed[0].message, /continuous_quality_improvement_measures/);

  const bothChunks = await runWith({ reqSeq: [bleedingReq, cleanReq], cqiSeq: [bleedingCqi] });
  assert.equal(bothChunks.calls.length, 3, "round 17: both cells bleeding in different chunks — still exactly one re-ask per run");
  assert.ok(bothChunks.calls.at(-1).keys.includes("course_requirements"), "round 17: the re-ask targets the first bleeding field's chunk");
  assert.deepEqual(bothChunks.result.course_requirements, cleanReq, "round 17: first cell repaired and shipped cleaned");
  assert.equal(bothChunks.result.continuous_quality_improvement_measures, bleedingCqi, "round 17: second cell ships as generated (fail-open)");
  const bothEvents = bleedAndRepaired(bothChunks);
  assert.equal(bothEvents.repaired.length, 1, "round 17: one repaired event");
  assert.match(bothEvents.repaired[0].message, /course_requirements/);
  assert.doesNotMatch(bothEvents.repaired[0].message, /continuous_quality_improvement_measures/);
  assert.equal(bothEvents.bleed.length, 1, "round 17: one policy_bleed event for the unrepaired second cell");
  assert.match(bothEvents.bleed[0].message, /continuous_quality_improvement_measures/);
  assert.doesNotMatch(bothEvents.bleed[0].message, /course_requirements/);

  const responsibleForReq = [{ project_tasks: "Students are responsible for the AI module lab exercises each week." }];
  const responsibleFor = await runWith({ reqSeq: [responsibleForReq, cleanReq] });
  assert.equal(responsibleFor.calls.length, 3, "round 19: bare 'AI' matches in a vocab-clean course — re-ask fires");
  assert.deepEqual(responsibleFor.result.course_requirements, cleanReq, "round 19: cleaned retry ships");
  assert.equal(responsibleFor.events.filter(e => e.type === "policy_bleed_repaired").length, 1, "round 19: repaired event emitted");
  const responsibleForExempt = await runWith({ reqSeq: [responsibleForReq],
    courseDescription: "An introduction to artificial intelligence and machine learning for computing." });
  assert.equal(responsibleForExempt.calls.length, 2, "round 19: same sentence exempt when course evidence carries AI vocabulary");
  assert.deepEqual(responsibleForExempt.result.course_requirements, responsibleForReq, "round 19: legitimate responsible-for requirement ships verbatim under exemption");
  assert.equal(responsibleForExempt.events.filter(e => e.type === "policy_bleed_exempt").length, 1, "round 19: exemption is evented, not silent");

  const cleanPass = await runWith({});
  assert.equal(cleanPass.calls.length, 2, "round 18: clean pass — one call per chunk");
  assert.equal(cleanPass.events.filter(e => e.type === "policy_bleed_exempt").length, 0, "round 18: no exempt event when the check runs clean");
  assert.equal(bleedAndRepaired(cleanPass).bleed.length + bleedAndRepaired(cleanPass).repaired.length, 0);
});

// Round 19: bare-vocabulary detection. QA-ADV-180423 shipped "any AI tool
// use" in both target cells with no event because phrasing patterns needed
// AI immediately followed by a keyword. Detection is now bare vocabulary
// (AI | artificial intelligence | machine learning; gender | GAD | GEDI |
// inclusi | equit | divers | accessib | sex) in exactly the two target
// cells, with the SAME vocabulary as the seeded-evidence exemption.
test("round 19: bare-vocabulary sweep catches 'any AI tool use' and paraphrase variants, exempts genuine courses by construction, vocab-clean cells untouched, over-deletion guard holds", async () => {
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const clauseRows = [{
    course_outcome: "Demonstrate ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.",
    course_indicator: "Applies ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.",
  }];
  const cleanReq = [{ project_tasks: "Each group completes a statistical study and reports findings in a written report." }];
  const cleanCqi = "<p>Student performance is reviewed each term and assessment tasks are recalibrated.</p>";
  const bleedingCqi = "<p>Project reports lacking a data privacy, bias avoidance and responsible AI disclosure are returned for revision before the final grade is computed.</p>";
  const structure = { loops: [
    { name: "course_outcomes", valueSource: "user", semantic: { role: "course_outcomes", confirmed: true }, fields: [
      { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
      { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
    ] },
    { name: "course_requirements", valueSource: "user", semantic: { role: "course_requirements", confirmed: true }, fields: [
      { name: "project_tasks", valueSource: "user" },
    ] },
  ], variables: [{ name: "continuous_quality_improvement_measures", valueSource: "user", semantic: { role: "cqi_measures", confirmed: true } }] };

  async function runWith({ reqSeq = [cleanReq], cqiSeq = [cleanCqi], courseDescription = "Probability and statistics for computing." } = {}) {
    const calls = [];
    const events = [];
    const counters = { req: 0, cqi: 0 };
    const stubs = {
      "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
      "../llm/llm-call": { generateChunkWithRetry: async options => {
        const keys = options.schemaOptions.includeKeys;
        calls.push({ keys, prompt: options.syllabusPrompt });
        const out = {};
        if (keys.includes("course_requirements")) out.course_requirements = structuredClone(reqSeq[Math.min(counters.req++, reqSeq.length - 1)]);
        if (keys.includes("continuous_quality_improvement_measures")) out.continuous_quality_improvement_measures = cqiSeq[Math.min(counters.cqi++, cqiSeq.length - 1)];
        if (keys.includes("course_outcomes")) out.course_outcomes = structuredClone(clauseRows); if (keys.includes("course_outcomes")) out._mandatedClauses = { gad: "ethical, inclusive and gender-responsive practice", ai: "responsible use of artificial intelligence in this field" };
        return out;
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
      result = await generateFullChunked({ structure, basePromptArgs: { courseTitle: "Computing", courseDescription }, schemaOptions: {},
        contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 }, contextReadKeysByKey: {},
        onEvent: (type, message) => events.push({ type, message }) });
    } finally {
      Module._load = originalLoad;
      if (cached) require.cache[generationPath] = cached;
      else delete require.cache[generationPath];
    }
    return { calls, events, result };
  }

  const toolUseReq = [{ project_tasks: "The group report must disclose any AI tool use in preparing the analysis and charts." }];
  const toolUse = await runWith({ reqSeq: [toolUseReq, cleanReq] });
  assert.equal(toolUse.calls.length, 3, "round 19: QA-ADV-180423 'any AI tool use' is caught — one re-ask");
  assert.deepEqual(toolUse.result.course_requirements, cleanReq, "round 19: cleaned retry ships");
  assert.equal(toolUse.events.filter(e => e.type === "policy_bleed_repaired").length, 1, "round 19: repaired event emitted");
  assert.match(toolUse.events.filter(e => e.type === "policy_bleed_repaired")[0].message, /course_requirements/);

  for (const [label, text] of [
    ["AI-assisted drafting", "Students may use AI-assisted drafting tools for the report outline and revisions."],
    ["machine learning", "Machine learning models must be documented in the report appendix with their data sources."],
  ]) {
    const variant = await runWith({ reqSeq: [[{ project_tasks: text }], cleanReq] });
    assert.equal(variant.calls.length, 3, `round 19: '${label}' matches bare-vocabulary detection`);
    assert.deepEqual(variant.result.course_requirements, cleanReq, `round 19: '${label}' cleaned retry ships`);
    assert.equal(variant.events.filter(e => e.type === "policy_bleed_repaired").length, 1);
  }

  const genuineAiReq = [{ project_tasks: "Students use AI-assisted drafting tools and study machine learning models throughout the course." }];
  const genuineAi = await runWith({ reqSeq: [genuineAiReq],
    courseDescription: "An introduction to artificial intelligence and machine learning for computing." });
  assert.equal(genuineAi.calls.length, 2, "round 19: genuine AI course exempt by construction — no re-ask");
  assert.deepEqual(genuineAi.result.course_requirements, genuineAiReq, "round 19: genuine AI content retained verbatim");
  assert.equal(genuineAi.events.filter(e => e.type === "policy_bleed_exempt").length, 1, "round 19: exemption evented");
  assert.equal(genuineAi.events.filter(e => e.type === "policy_bleed").length + genuineAi.events.filter(e => e.type === "policy_bleed_repaired").length, 0);

  const inclusiveReq = [{ project_tasks: "Inclusive design requirement: interfaces must meet accessibility standards for all users." }];
  const inclusive = await runWith({ reqSeq: [inclusiveReq],
    courseDescription: "Inclusive design and accessibility in computing systems." });
  assert.equal(inclusive.calls.length, 2, "round 19: inclusive-design course exempt by construction — no re-ask");
  assert.deepEqual(inclusive.result.course_requirements, inclusiveReq, "round 19: inclusive-design content retained verbatim");
  assert.equal(inclusive.events.filter(e => e.type === "policy_bleed_exempt").length, 1, "round 19: gad exemption evented");

  const vocabClean = await runWith({});
  assert.equal(vocabClean.calls.length, 2, "round 19: vocab-clean requirement produces no extra call");
  assert.equal(vocabClean.events.filter(e => ["policy_bleed", "policy_bleed_repaired", "policy_bleed_exempt"].includes(e.type)).length, 0, "round 19: vocab-clean cells produce no event");

  const overDeleting = await runWith({ cqiSeq: [bleedingCqi, "<p>Done.</p>"] });
  assert.equal(overDeleting.calls.length, 3, "round 19: over-deletion guard still consumes the one re-ask");
  assert.equal(overDeleting.result.continuous_quality_improvement_measures, bleedingCqi, "round 19: over-deleting retry discarded, first draft kept");
  assert.equal(overDeleting.events.filter(e => e.type === "policy_bleed").length, 1, "round 19: discard is evented");
  assert.equal(overDeleting.events.filter(e => e.type === "policy_bleed_repaired").length, 0);
});

// Round 20 (review-round19): pin the GAD dimension with a strong-term
// assertion; course title joins the exemption evidence; soft GAD terms
// (accessib|equit|divers|sex) fire only alongside a strong institutional
// term (gender|GAD|GEDI|inclusi) in the same cell.
test("round 20: GAD strong-term bleed caught and repaired (pin), course-title evidence exempts, soft GAD terms alone never fire but fire with a strong term", async () => {
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const clauseRows = [{
    course_outcome: "Demonstrate ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.",
    course_indicator: "Applies ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.",
  }];
  const cleanReq = [{ project_tasks: "Each group completes a statistical study and reports findings in a written report." }];
  const cleanCqi = "<p>Student performance is reviewed each term and assessment tasks are recalibrated.</p>";
  const structure = { loops: [
    { name: "course_outcomes", valueSource: "user", semantic: { role: "course_outcomes", confirmed: true }, fields: [
      { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
      { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
    ] },
    { name: "course_requirements", valueSource: "user", semantic: { role: "course_requirements", confirmed: true }, fields: [
      { name: "project_tasks", valueSource: "user" },
    ] },
  ], variables: [{ name: "continuous_quality_improvement_measures", valueSource: "user", semantic: { role: "cqi_measures", confirmed: true } }] };

  async function runWith({ reqSeq = [cleanReq], cqiSeq = [cleanCqi], courseDescription = "Probability and statistics for computing.", courseTitle = "Computing" } = {}) {
    const calls = [];
    const events = [];
    const counters = { req: 0, cqi: 0 };
    const stubs = {
      "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
      "../llm/llm-call": { generateChunkWithRetry: async options => {
        const keys = options.schemaOptions.includeKeys;
        calls.push({ keys, prompt: options.syllabusPrompt });
        const out = {};
        if (keys.includes("course_requirements")) out.course_requirements = structuredClone(reqSeq[Math.min(counters.req++, reqSeq.length - 1)]);
        if (keys.includes("continuous_quality_improvement_measures")) out.continuous_quality_improvement_measures = cqiSeq[Math.min(counters.cqi++, cqiSeq.length - 1)];
        if (keys.includes("course_outcomes")) out.course_outcomes = structuredClone(clauseRows); if (keys.includes("course_outcomes")) out._mandatedClauses = { gad: "ethical, inclusive and gender-responsive practice", ai: "responsible use of artificial intelligence in this field" };
        return out;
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
      result = await generateFullChunked({ structure, basePromptArgs: { courseTitle, courseDescription }, schemaOptions: {},
        contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 }, contextReadKeysByKey: {},
        onEvent: (type, message) => events.push({ type, message }) });
    } finally {
      Module._load = originalLoad;
      if (cached) require.cache[generationPath] = cached;
      else delete require.cache[generationPath];
    }
    return { calls, events, result };
  }
  const policyEvents = run => run.events.filter(e => ["policy_bleed", "policy_bleed_repaired", "policy_bleed_exempt"].includes(e.type));

  // (1) GAD pin: strong-term GAD bleed is caught and repaired. Fails if the
  // GAD pattern is reverted/removed.
  const gadReq = [{ project_tasks: "All group reports must demonstrate gender-responsive practice in data presentation." }];
  const gad = await runWith({ reqSeq: [gadReq, cleanReq] });
  assert.equal(gad.calls.length, 3, "round 20: GAD strong-term bleed fires exactly one re-ask");
  assert.deepEqual(gad.result.course_requirements, cleanReq, "round 20: GAD bleed cleaned retry ships");
  assert.equal(gad.events.filter(e => e.type === "policy_bleed_repaired").length, 1, "round 20: GAD repair is evented");
  assert.match(gad.events.filter(e => e.type === "policy_bleed_repaired")[0].message, /gad/);
  assert.match(gad.events.filter(e => e.type === "policy_bleed_repaired")[0].message, /course_requirements/);

  // (2) Course title is exemption evidence alongside description and POs.
  const genuineAiReq = [{ project_tasks: "Students use AI-assisted drafting tools and study machine learning models throughout the course." }];
  const titled = await runWith({ reqSeq: [genuineAiReq], courseTitle: "Introduction to Artificial Intelligence" });
  assert.equal(titled.calls.length, 2, "round 20: AI in the course title exempts despite a neutral description");
  assert.deepEqual(titled.result.course_requirements, genuineAiReq, "round 20: titled-course requirement ships verbatim");
  assert.equal(titled.events.filter(e => e.type === "policy_bleed_exempt").length, 1, "round 20: title exemption is evented");
  assert.equal(titled.events.filter(e => e.type === "policy_bleed").length + titled.events.filter(e => e.type === "policy_bleed_repaired").length, 0);

  // (3) Soft GAD terms alone never fire on a vocab-clean course.
  for (const text of [
    "Provide accessible documentation and captions for all submitted materials.",
    "Each member must demonstrate equitable contribution to the group report.",
    "The dataset uses diverse datasets representing many regions.",
    "Form same-sex peer review pairs for the oral presentation.",
  ]) {
    const softReq = [{ project_tasks: text }];
    const soft = await runWith({ reqSeq: [softReq, cleanReq] });
    assert.equal(soft.calls.length, 2, `round 20: soft-only sentence produces no re-ask: ${text.slice(0, 44)}…`);
    assert.deepEqual(soft.result.course_requirements, softReq, "round 20: soft-only requirement ships verbatim");
    assert.equal(policyEvents(soft).length, 0, "round 20: soft-only requirement produces no policy event");
  }

  // (3b) Soft term alongside a strong institutional term still triggers.
  const strongSoftReq = [{ project_tasks: "Reports must follow gender-responsive accessible practice in all charts and tables." }];
  const strongSoft = await runWith({ reqSeq: [strongSoftReq, cleanReq] });
  assert.equal(strongSoft.calls.length, 3, "round 20: 'gender-responsive accessible practice' triggers via the strong term");
  assert.deepEqual(strongSoft.result.course_requirements, cleanReq, "round 20: strong+soft bleed cleaned ships");
  assert.equal(strongSoft.events.filter(e => e.type === "policy_bleed_repaired").length, 1);
});

// Round 24 (memo §4.1): the mandate record. The outcomes chunk declares the
// clause text per dimension in _mandatedClauses; the declaration must be
// the canonical MANDATED_CLAUSES text (delta-prompts.js), and presence /
// same-row geometry are deterministic substring checks against it. The
// field is stripped and flows out via options.policyState.
test("round 24: mandate record geometry — non-canonical self-consistent paraphrase declaration repairs with canonical text named, declared-but-absent and missing declaration repair, same-row split names row+dimension, failed retry is discarded and first declaration retained", async () => {
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const structure = { loops: [{ name: "course_outcomes", valueSource: "user", semantic: { role: "course_outcomes", confirmed: true }, fields: [
    { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
    { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
  ] }], variables: [] };
  const STD = { gad: "ethical, inclusive and gender-responsive practice", ai: "responsible use of artificial intelligence in this field" };
  const row = (outcome, indicator) => ({ course_outcome: outcome, course_indicator: indicator });
  const bothText = "Demonstrate ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.";
  const bothIndicator = "Applies ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.";
  const bothRows = [row(bothText, bothIndicator)];
  async function runWith(sequence) {
    const calls = [];
    const events = [];
    const policyState = { mandatedClauses: null };
    const stubs = {
      "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
      "../llm/llm-call": { generateChunkWithRetry: async options => {
        const key = options.schemaOptions.includeKeys[0];
        calls.push({ key, prompt: options.syllabusPrompt });
        const entry = sequence[Math.min(calls.length - 1, sequence.length - 1)];
        return { [key]: structuredClone(entry.rows), ...(entry.declared ? { _mandatedClauses: { ...entry.declared } } : {}) };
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
        contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 }, policyState, contextReadKeysByKey: {},
        onEvent: (type, message) => events.push({ type, message }) });
    } finally {
      Module._load = originalLoad;
      if (cached) require.cache[generationPath] = cached;
      else delete require.cache[generationPath];
    }
    return { calls, events, result, policyState };
  }

  const vacuousRows = [row("Demonstrate safe computing practice and responsible use of artificial intelligence in this field.",
    "Applies safe computing practice and responsible use of artificial intelligence in this field.")];
  const vacuous = await runWith([{ rows: vacuousRows, declared: { gad: "safe computing practice", ai: STD.ai } }, { rows: bothRows, declared: STD }]);
  assert.equal(vacuous.calls.length, 2, "round 24: self-consistent paraphrase declaration no longer passes — non-canonical gad triggers the bounded repair");
  assert.match(vacuous.calls.at(-1).prompt, /not the canonical clause text "ethical, inclusive and gender-responsive practice"/, "round 24: repair names the canonical gad text to copy");
  assert.equal(vacuous.events.filter(e => e.type === "policy_clauses_repaired").length, 1);
  assert.deepEqual(vacuous.result.course_outcomes, bothRows, "round 24: canonical retry ships");
  assert.equal(vacuous.policyState.mandatedClauses.gad, STD.gad, "round 24: retry canonical declaration adopted via policyState");
  assert.equal("_mandatedClauses" in vacuous.result, false, "round 24: internal field stripped from contents");

  const absentDeclared = { gad: "inclusive excellence in every interaction", ai: STD.ai };
  const absent = await runWith([{ rows: vacuousRows, declared: STD }, { rows: bothRows, declared: STD }]);
  assert.equal(absent.calls.length, 2, "round 24: canonical declared-but-absent triggers the bounded repair");
  assert.match(absent.calls.at(-1).prompt, /missing declared gad clause text/);
  assert.deepEqual(absent.result.course_outcomes, bothRows, "round 24: retry carrying the canonical text ships");

  const missingDecl = await runWith([{ rows: bothRows }, { rows: bothRows, declared: STD }]);
  assert.equal(missingDecl.calls.length, 2, "round 24: missing declaration triggers the bounded repair");
  assert.match(missingDecl.calls.at(-1).prompt, /_mandatedClauses\.gad/);
  assert.deepEqual(missingDecl.result.course_outcomes, bothRows);
  assert.equal(missingDecl.policyState.mandatedClauses.gad, STD.gad, "round 24: retry declaration adopted on success");

  const splitRows = [
    row("Demonstrate ethical, inclusive and gender-responsive practice in all reporting.", bothIndicator),
    row("Apply responsible use of artificial intelligence in this field throughout.", bothIndicator),
  ];
  const split = await runWith([{ rows: splitRows, declared: STD }, { rows: bothRows, declared: STD }]);
  assert.equal(split.calls.length, 2, "round 24: same-row split triggers the bounded repair");
  assert.match(split.calls.at(-1).prompt, /course outcome row 2 \(course_outcomes\.course_outcome\) missing gad/, "round 24: split repair names the partial row and missing dimension");
  assert.deepEqual(split.result.course_outcomes, bothRows);

  const retryDeclared = { gad: "equitable participation in every team activity", ai: STD.ai };
  const discard = await runWith([{ rows: bothRows, declared: absentDeclared }, { rows: bothRows, declared: retryDeclared }]);
  assert.equal(discard.calls.length, 2, "round 24: failed retry consumes exactly one re-ask");
  assert.deepEqual(discard.result.course_outcomes, bothRows, "round 24: retry failing its own checks is discarded, first draft ships verbatim");
  assert.equal(discard.events.filter(e => e.type === "policy_clause_missing").length, 1);
  assert.equal(discard.events.filter(e => e.type === "policy_clauses_repaired").length, 0);
  assert.equal(discard.policyState.mandatedClauses.gad, absentDeclared.gad, "round 24: first declaration retained when the retry is discarded");
});

// Canonical mandate (review fix): a declaration that is not the canonical
// text must trigger the bounded repair even when the rows match their own
// declaration (self-consistency is not compliance); a capitalised,
// period-terminated canonical declaration must NOT trigger the
// canonical-mismatch need (capture strips terminal punctuation, comparison
// is case-insensitive — row geometry itself stays verbatim).
test("canonical mandate: non-canonical declaration repairs, capitalised period-terminated declaration passes", async () => {
  const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
  const structure = { loops: [{ name: "course_outcomes", valueSource: "user", semantic: { role: "course_outcomes", confirmed: true }, fields: [
    { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
    { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
  ] }], variables: [] };
  const STD = { gad: "ethical, inclusive and gender-responsive practice", ai: "responsible use of artificial intelligence in this field" };
  const row = (outcome, indicator) => ({ course_outcome: outcome, course_indicator: indicator });
  const bothRows = [row("Demonstrate ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.",
    "Applies ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.")];
  async function runWith(sequence) {
    const calls = [];
    const events = [];
    const policyState = { mandatedClauses: null };
    const stubs = {
      "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
      "../llm/llm-call": { generateChunkWithRetry: async options => {
        const key = options.schemaOptions.includeKeys[0];
        calls.push({ key, prompt: options.syllabusPrompt });
        const entry = sequence[Math.min(calls.length - 1, sequence.length - 1)];
        return { [key]: structuredClone(entry.rows), ...(entry.declared ? { _mandatedClauses: { ...entry.declared } } : {}) };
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
        contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 }, policyState, contextReadKeysByKey: {},
        onEvent: (type, message) => events.push({ type, message }) });
    } finally {
      Module._load = originalLoad;
      if (cached) require.cache[generationPath] = cached;
      else delete require.cache[generationPath];
    }
    return { calls, events, result, policyState };
  }

  const paraphraseRows = [row("Demonstrate gender-responsive practice and responsible use of artificial intelligence in every report.",
    "Applies gender-responsive practice and responsible use of artificial intelligence during coursework.")];
  const paraphraseDeclared = { gad: "gender-responsive practice", ai: "responsible use of artificial intelligence" };
  const paraphrase = await runWith([{ rows: paraphraseRows, declared: paraphraseDeclared }, { rows: bothRows, declared: STD }]);
  assert.equal(paraphrase.calls.length, 2, "canonical mandate: rows matching their own non-canonical declaration still trigger exactly one repair");
  assert.match(paraphrase.calls.at(-1).prompt, /not the canonical clause text "ethical, inclusive and gender-responsive practice"/, "canonical mandate: retry prompt names the canonical gad text");
  assert.match(paraphrase.calls.at(-1).prompt, /not the canonical clause text "responsible use of artificial intelligence in this field"/, "canonical mandate: retry prompt names the canonical ai text");
  assert.deepEqual(paraphrase.result.course_outcomes, bothRows, "canonical mandate: canonical retry rows ship");
  assert.deepEqual(paraphrase.policyState.mandatedClauses, STD, "canonical mandate: retry canonical declaration adopted via policyState");
  assert.equal(paraphrase.events.filter(e => e.type === "policy_clauses_repaired").length, 1);

  const capitalisedRows = [row("Ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field are demonstrated in every project.",
    "Ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field guide each team activity.")];
  const capitalised = await runWith([{ rows: capitalisedRows, declared: { gad: "Ethical, inclusive and gender-responsive practice.", ai: STD.ai } }]);
  assert.equal(capitalised.calls.length, 1, "canonical mandate: capitalised period-terminated canonical declaration triggers no repair (no canonical-mismatch need)");
  assert.equal(capitalised.events.filter(e => e.type === "policy_clauses_present").length, 1);
  assert.equal(capitalised.events.filter(e => e.type === "policy_clause_missing").length, 0);
  assert.equal(capitalised.policyState.mandatedClauses.gad, "Ethical, inclusive and gender-responsive practice", "canonical mandate: terminal period stripped at capture, case preserved for geometry");
});
