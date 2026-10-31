"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const generationPath = require.resolve("../src/modules/ai/generation/generate-chunked");
const { buildJsonShapeGuide } = require("../src/modules/templates/utils/ai-template-schema");
const { deriveTopicQueries } = require("../src/modules/ai/generation/chunk-planner");

const structure = {
  variables: [
    { name: "assessment", semantic: { id: "assessment", role: "rubric", confirmed: true }, valueSource: "user" },
    { name: "references", semantic: { id: "references", role: "references", confirmed: true }, valueSource: "user" },
  ],
  loops: [
    { name: "outcomes", semantic: { id: "outcomes", role: "course_outcomes", confirmed: true }, fields: [{ name: "outcome", valueSource: "user" }] },
    { name: "plan", semantic: { id: "plan", role: "learning_plan", confirmed: true }, fields: [{ name: "topic", semantic: { role: "learning_content", confirmed: true }, valueSource: "user" }] },
  ],
};

test("segment shape guide contains only selected output sections", () => {
  const guide = buildJsonShapeGuide(structure, { mode: "segment", includeKeys: ["plan"], lockedFields: {} });
  assert.match(guide, /"plan"/);
  assert.doesNotMatch(guide, /"assessment"|"references"|"outcomes"/);
});

test("anchored reference queries stay within the five-search budget and span the term", () => {
  const topics = Array.from({ length: 12 }, (_, index) => ({ text: `Programming topic ${index + 1}` }));
  const queries = deriveTopicQueries({}, structure, topics);
  assert.equal(queries.length, 5);
  assert.equal(queries[0], topics[0].text);
  assert.equal(queries.at(-1), topics.at(-1).text);
  assert.equal(topics.length, 12, "coverage topics must remain intact");
});

test("full generation starts references after plan without waiting for assessment; exhausted errors are not repeated", async () => {
  const originalLoad = Module._load;
  const calls = [];
  let failPlan = false;
  let timeoutPlan = false;
  let prefetchCalls = 0;
  let needsReferenceRepair = false;
  let repairCalls = 0;
  let rebuildCalls = 0;
  let releaseAssessment;
  let referenceStarted;
  const referencesReady = new Promise(resolve => { referenceStarted = resolve; });
  const assessmentReady = new Promise(resolve => { releaseAssessment = resolve; });
  const stubs = {
    "../llm/prompts": { getSystemPrompt: () => "", getSyllabusPrompt: () => "", getRevisionPrompt: () => "", pickFormulaHostKey: () => null, hasFormulaSignalKeys: () => false },
    "../llm/llm-call": { generateChunkWithRetry: async options => {
      const keys = options.schemaOptions.includeKeys;
      calls.push({ keys, thinking: options.useThinking, budget: options.maxTokens, prompt: options.syllabusPrompt });
      if (keys.includes("plan") && timeoutPlan && options.parallelStrike) {
        options.parallelStrike.hit = true;
        throw new Error("LLM TTFB timeout: concurrent request queued");
      }
      if (keys.includes("plan") && failPlan) throw new Error("AI returned invalid JSON");
      if (keys.includes("assessment") && !failPlan) await assessmentReady;
      if (keys.includes("references")) referenceStarted();
      return Object.fromEntries(keys.map(key => [key, ["outcomes", "plan"].includes(key) ? [{ topic: "Programming" }] : "Generated content"]));
    } },
    "./output-quality": { activeLoopsFor: () => [], findRowDefects: () => [], findPartialRowDefects: () => [], findRubricStructureErrors: () => [], buildQualityFeedback: () => "" },
    "../../templates": { buildZodSchema: () => ({}), buildJsonShapeGuide: () => "", editableVariableNames: s => s.variables.map(v => v.name), editableLoops: s => s.loops, lockedFieldNames: () => new Set() },
    "../../../shared/lib/llm-client": { setTtfbTimeoutOverride: () => {} },
    "../references": { createLookupBookTool: () => ({ execute: async () => { prefetchCalls += 1; return "Verified prefetched catalog record"; } }), parseCatalogEntries: () => [{ refId: "K1" }], verifyReferencesCoverage: async () => needsReferenceRepair ? "Coverage gap" : "", repairReferencesFromCatalog: async () => { repairCalls += 1; return { kept: 10, restored: 1 }; }, anchoredTopicTexts: async topics => topics },
    "./reference-postprocess": { resolveReferenceSelections: () => {}, rebuildCategorizedReferenceGroups: async keys => { if (keys.length) rebuildCalls += 1; }, clearUnverifiableReferencesOnOutage: () => false },
    "../references/plan-reference-alignment": { alignPlanReferencesToCitedBooks: async () => null },
    "./document-context": { createDocumentContext: () => ({ prompt: "", tools: {}, validate: () => {} }) },
  };
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === generationPath && Object.hasOwn(stubs, request)) return stubs[request];
    return originalLoad.call(this, request, parent, ...args);
  };
  let generateFullChunked;
  const previousThinking = process.env.AI_THINKING_CHUNKS;
  delete process.env.AI_THINKING_CHUNKS;
  try {
    delete require.cache[generationPath];
    ({ generateFullChunked } = require(generationPath));
  } finally { Module._load = originalLoad; }
  const options = { structure, basePromptArgs: {}, schemaOptions: {}, contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 } };
  try {
    const run = generateFullChunked(options);
    try {
      await Promise.race([referencesReady, new Promise((_, reject) => { const timeout = setTimeout(() => reject(new Error("References waited for assessment")), 2000); timeout.unref(); })]);
    } finally { releaseAssessment(); }
    const result = await run;
    assert.ok(result.plan);
    assert.equal(calls.filter(call => call.keys.includes("references")).length, 1);
    calls.length = 0;
    timeoutPlan = false;
    await generateFullChunked({ ...options, basePromptArgs: { courseTitle: "Programming" }, lookupSubject: { title: "Programming" }, tools: { lookupBook: {} } });
    assert.equal(prefetchCalls, 1);
    assert.match(calls.find(call => call.keys.includes("references")).prompt, /Verified prefetched catalog record/);
    await generateFullChunked({ ...options, basePromptArgs: { courseTitle: "Programming", instruction: "Use only OpenAlex" }, lookupSubject: { title: "Programming" }, tools: { lookupBook: {} } });
    assert.equal(prefetchCalls, 1, "custom source requests must not trigger an unfiltered prefetch");
    assert.ok(calls.every(call => call.thinking === false));
    assert.ok(calls.every(call => call.budget >= 10000));
    calls.length = 0;
    failPlan = true;
    await assert.rejects(generateFullChunked(options), /AI returned invalid JSON/);
    assert.equal(calls.filter(call => call.keys.includes("plan")).length, 1);
    assert.equal(calls.filter(call => call.keys.includes("references")).length, 0);
    calls.length = 0;
    failPlan = false;
    timeoutPlan = true;
    assert.ok((await generateFullChunked(options)).plan);
    assert.equal(calls.filter(call => call.keys.includes("plan")).length, 2);
    assert.equal(calls.filter(call => call.keys.includes("references")).length, 1);
    timeoutPlan = false;
    needsReferenceRepair = true;
    const previousRebuilds = rebuildCalls;
    await generateFullChunked(options);
    assert.equal(repairCalls, 1);
    assert.equal(rebuildCalls, previousRebuilds, "a repaired reference section must not be rebuilt a second time");
  } finally {
    if (previousThinking === undefined) delete process.env.AI_THINKING_CHUNKS;
    else process.env.AI_THINKING_CHUNKS = previousThinking;
    delete require.cache[generationPath];
  }
});

test("catalog selections are expanded and each HTML citation is verified separately", async () => {
  const { resolveReferenceSelections } = require("../src/modules/ai/generation/reference-postprocess");
  const { verifyReferencesCoverage } = require("../src/modules/ai/references/reference-verification");
  const year = new Date().getFullYear();
  const toolTexts = Array.from({ length: 10 }, (_, index) =>
    `${index + 1}. Title: Programming Foundations Volume ${index + 1} | Year: ${year} | Citation: Author. ${year}. Programming Foundations Volume ${index + 1}. Academic Press. https://lib.local/biblionumber=${index + 1} | SOURCE: KOHA_CSPC_LIBRARY | RefId: K${index + 1}`);
  const result = { references: `<h4>Tools</h4><ul><li>Compiler</li></ul><h4>References</h4><ul>${toolTexts.map((_, index) => `<li>[RefId:K${index + 1}]</li>`).join("")}</ul>` };
  resolveReferenceSelections(["references"], result, toolTexts);
  assert.doesNotMatch(result.references, /\[RefId:/);
  assert.match(result.references, /Programming Foundations Volume 10/);
  assert.equal(await verifyReferencesCoverage({ keys: ["references"] }, result, { seedTopics: null, toolTexts }), "");
  result.references += `<li>Ghost Author. ${year}. Invented Quantum Treatise. Fictional Press.</li>`;
  assert.match(await verifyReferencesCoverage({ keys: ["references"] }, result, { seedTopics: null, toolTexts }), /FABRICATED CITATIONS REJECTED/);
});
