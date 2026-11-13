"use strict";

// Production-wiring regression for generated SDG value recovery in the
// chunked path. The chunk quality-retry ladder must feed an invalid generated
// `_sdgIds` (caught by documentContext.validate -> resolveTopicSdgs) back to
// the SAME bounded retry, accept a corrected chunk, and never silently coerce
// bad data to [] or persist a bad result.

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");

function loadChunkedWithSdgValidator(validateImpl) {
  const planLoop = {
    name: "plan",
    valueSource: "course",
    semantic: { id: "plan", role: "learning_plan", confirmed: true },
    fields: [
      { name: "week", valueSource: "user", semantic: { role: "week_range", confirmed: true } },
      { name: "topic", valueSource: "user", semantic: { role: "learning_content", confirmed: true } },
    ],
  };
  const stubs = {
    "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
    "../../templates": {
      learningPlanColumnRoles: require("../src/modules/templates").learningPlanColumnRoles,
      buildZodSchema: () => ({}), buildJsonShapeGuide: () => "",
      editableVariableNames: s => s.variables.map(v => v.name),
      editableLoops: s => s.loops, lockedFieldNames: () => new Set(),
    },
    "../../../shared/lib/llm-client": { setTtfbTimeoutOverride: () => {} },
    "../references": { createLookupBookTool: () => ({ execute: async () => "" }), parseCatalogEntries: () => [],
      verifyReferencesCoverage: async () => "", repairReferencesFromCatalog: async () => ({ kept: 0, restored: 0 }), anchoredTopicTexts: async topics => topics },
    "./reference-postprocess": { resolveReferenceSelections: () => {}, rebuildCategorizedReferenceGroups: async () => {},
      clearUnverifiableReferencesOnOutage: () => false, planSectionReferenceCitations: async () => null },
    "../references/topic-citation-planner": { planWeeklyCitations: async () => null },
    // The real validator is stubbed with a deterministic implementation so the
    // test controls exactly which candidate is rejected, without a live model.
    "./document-context": { createDocumentContext: () => ({ prompt: "", tools: {}, readKeys: [], validate: validateImpl }) },
  };
  const originalLoad = Module._load;
  const loadWithStubs = function (request, parent, ...args) {
    if (parent?.filename === generationPath && Object.hasOwn(stubs, request)) return stubs[request];
    return originalLoad.call(this, request, parent, ...args);
  };
  return { stubs, planLoop, loadWithStubs, originalLoad };
}

test("an invalid generated SDG value is corrected by the existing bounded retry", async () => {
  const bad = [{ week: "Week 1", topic: "Orientation", _sdgIds: "not-json" }];
  const good = [{ week: "Week 1", topic: "Orientation", _sdgIds: "[]" }];
  const prompts = [];
  let planCalls = 0;
  // Reject only the candidate whose row carries the malformed string. The
  // message must be SDG-related so the helper treats it as a recoverable value
  // error rather than rethrowing.
  const validate = candidate => {
    const rows = candidate.plan;
    if (Array.isArray(rows) && rows.some(row => row._sdgIds === "not-json")) {
      throw new Error("SDG selections must contain official catalog IDs.");
    }
    return candidate;
  };
  const { stubs, planLoop, loadWithStubs, originalLoad } = loadChunkedWithSdgValidator(validate);
  stubs["../llm/llm-call"] = { generateChunkWithRetry: async options => {
    const keys = options.schemaOptions.includeKeys;
    prompts.push(options.syllabusPrompt);
    if (keys.includes("plan")) { planCalls += 1; return { plan: planCalls === 1 ? bad : good }; }
    return Object.fromEntries(keys.map(key => [key, "Generated content"]));
  } };
  const previousThinking = process.env.AI_THINKING_CHUNKS;
  delete process.env.AI_THINKING_CHUNKS;
  let result;
  try {
    Module._load = loadWithStubs;
    delete require.cache[generationPath];
    const { generateFullChunked } = require(generationPath);
    result = await generateFullChunked({ structure: { variables: [], loops: [planLoop] }, coordinateSchedule: false,
      basePromptArgs: {}, schemaOptions: {}, contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 } });
  } finally {
    Module._load = originalLoad;
    delete require.cache[generationPath];
    if (previousThinking === undefined) delete process.env.AI_THINKING_CHUNKS;
    else process.env.AI_THINKING_CHUNKS = previousThinking;
  }
  assert.equal(planCalls, 2, "the SDG-invalid chunk is retried once");
  assert.match(prompts[1], /SDG selections must contain official catalog IDs/, "the retry prompt carries the value error");
  assert.equal(result.plan[0]._sdgIds, "[]", "the corrected chunk is accepted");
});

test("an unrecoverable SDG value fails closed after the bounded retry", async () => {
  const bad = [{ week: "Week 1", topic: "Orientation", _sdgIds: "not-json" }];
  const validate = () => { throw new Error("SDG selections must contain official catalog IDs."); };
  const { stubs, planLoop, loadWithStubs, originalLoad } = loadChunkedWithSdgValidator(validate);
  stubs["../llm/llm-call"] = { generateChunkWithRetry: async options =>
    Object.fromEntries(options.schemaOptions.includeKeys.map(key => [key, key === "plan" ? bad : "content"])) };
  const previousThinking = process.env.AI_THINKING_CHUNKS;
  delete process.env.AI_THINKING_CHUNKS;
  try {
    Module._load = loadWithStubs;
    delete require.cache[generationPath];
    const { generateFullChunked } = require(generationPath);
    await assert.rejects(generateFullChunked({ structure: { variables: [], loops: [planLoop] }, coordinateSchedule: false,
      basePromptArgs: {}, schemaOptions: {}, contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 } }),
      /SDG selections must contain official catalog IDs/);
  } finally {
    Module._load = originalLoad;
    delete require.cache[generationPath];
    if (previousThinking === undefined) delete process.env.AI_THINKING_CHUNKS;
    else process.env.AI_THINKING_CHUNKS = previousThinking;
  }
});
