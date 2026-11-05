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
    { name: "plan", semantic: { id: "plan", role: "learning_plan", confirmed: true }, fields: [{ name: "topic", semantic: { role: "learning_content", confirmed: true }, valueSource: "user" }, { name: "refs", semantic: { role: "references", confirmed: true }, valueSource: "user" }] },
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
  let postRepair = false;
  const repairSubjects = [];
  const plannedWith = [];
  const referenceLookups = [];
  const repairDiscoveryModes = [];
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
      if (keys.includes("references") && postRepair) options.toolCollector?.push("Verified prefetched catalog record");
      return Object.fromEntries(keys.map(key => [key, ["outcomes", "plan"].includes(key) ? [{ topic: "Programming" }] : "Generated content"]));
    } },
    "./output-quality": { activeLoopsFor: () => [], findRowDefects: () => [], findPartialRowDefects: () => [], findRubricStructureErrors: () => [], buildQualityFeedback: () => "" },
    "../../templates": { buildZodSchema: () => ({}), buildJsonShapeGuide: () => "", editableVariableNames: s => s.variables.map(v => v.name), editableLoops: s => s.loops, lockedFieldNames: () => new Set(), learningPlanColumnRoles: () => ({ topicField: "topic", referencesField: "refs" }) },
    "../../../shared/lib/llm-client": { setTtfbTimeoutOverride: () => {} },
    "../references": { createLookupBookTool: (_budget, _subject, options) => ({ execute: async () => { prefetchCalls += 1; referenceLookups.push(options?.catalogEvidence); return "Verified prefetched catalog record"; } }), parseCatalogEntries: () => [{ refId: "K1" }], verifyReferencesCoverage: async () => needsReferenceRepair ? "Coverage gap" : "", repairReferencesFromCatalog: async (_chunk, result, _texts, _uncovered, _topics, _subject, _entries, options) => { repairDiscoveryModes.push(options.deferDiscovery); repairCalls += 1; repairSubjects.push(1); if (postRepair && !(needsReferenceRepair && repairSubjects.length === 1)) { result.references = "Final rebuilt references\nRepaired references"; } return { kept: 10, restored: 1 }; }, anchoredTopicTexts: async topics => topics },
    "./reference-postprocess": { resolveReferenceSelections: () => {}, rebuildCategorizedReferenceGroups: async (keys, entries, result) => { if (keys.length) { rebuildCalls += 1; result.references = "Final rebuilt references"; } }, clearUnverifiableReferencesOnOutage: () => false,
      planSectionReferenceCitations: async (result, _structure, options) => { if (!options.validationOnly) plannedWith.push({ referencesText: result.references, catalogEvidence: options.catalogEvidence }); } },
    "../references/topic-citation-planner": { planWeeklyCitations: async (rows, columns, options) => { plannedWith.push({ referencesText: options.referenceText }); return { mappings: [], referenceText: options.referenceText, summary: { complete: 0, partial: 0, unsupported: 0, unavailable: 0, assignments: 0, gaps: 0 } }; } },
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
  // Explicit selected-section calls retain the independent reference path.
  // Blank full generation is tested separately below and in coordinated tests.
  const options = { structure, includeKeys: ["outcomes", "plan", "references", "assessment"], basePromptArgs: {}, schemaOptions: {}, contextSections: {}, lockedFields: {}, tools: {}, lookupBudget: { count: 0 } };
  try {
    const run = generateFullChunked(options);
    try {
      await Promise.race([referencesReady, new Promise((_, reject) => { const timeout = setTimeout(() => reject(new Error("References waited for assessment")), 2000); timeout.unref(); })]);
    } finally { releaseAssessment(); }
    const result = await run;
    assert.ok(result.plan);
    assert.equal(plannedWith[0]?.referencesText, "Final rebuilt references", "weekly citation planning must use the post-rebuild bibliography");
    assert.equal(calls.filter(call => call.keys.includes("references")).length, 1);
    calls.length = 0;
    timeoutPlan = false;
    await generateFullChunked({ ...options, basePromptArgs: { courseTitle: "Programming" }, lookupSubject: { title: "Programming" }, tools: { lookupBook: {} } });
    assert.equal(prefetchCalls, 1);
    assert.match(calls.find(call => call.keys.includes("references")).prompt, /Verified prefetched catalog record/);
    await generateFullChunked({ ...options, basePromptArgs: { courseTitle: "Programming", instruction: "Use only OpenAlex" }, lookupSubject: { title: "Programming" }, tools: { lookupBook: {} } });
    assert.equal(prefetchCalls, 1, "custom source requests must not trigger an unfiltered prefetch");
    const { createCatalogEvidenceStore } = require("../src/modules/ai/references/catalog-evidence-store");
    const catalogEvidence = createCatalogEvidenceStore();
    calls.length = 0;
    await generateFullChunked({ ...options, catalogEvidence,
      structure: { ...structure, variables: structure.variables.map(entry => entry.name === "references" ? { ...entry, resourceContent: "references" } : entry) },
      basePromptArgs: { courseTitle: "Programming" }, lookupSubject: { title: "Programming" }, tools: { lookupBook: {} } });
    assert.equal(calls.filter(call => call.keys.includes("references")).length, 0, "fresh book-only references come from component assignments, not an independent list-selection call");
    assert.equal(plannedWith.at(-1).referencesText, "");
    assert.equal(plannedWith.at(-1).catalogEvidence, catalogEvidence);
    assert.equal(referenceLookups.at(-1), catalogEvidence, "prefetch and finalization share the same request evidence");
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
    assert.equal(calls.filter(call => call.keys.includes("plan")).length, 1, "the authoritative plan no longer races assessment and needs no concurrency retry");
    assert.equal(calls.filter(call => call.keys.includes("references")).length, 1);
    timeoutPlan = false;
    needsReferenceRepair = true;
    const previousRebuilds = rebuildCalls;
    await generateFullChunked(options);
    assert.equal(repairCalls, 1);
    assert.equal(rebuildCalls, previousRebuilds, "a repaired reference section must not be rebuilt a second time");
    needsReferenceRepair = false;
    postRepair = true;
    const plannedRuns = plannedWith.length;
    const improved = await generateFullChunked(options);
    // No chunk-level repair fired in this run (verification passed), so the
    // bibliography stays the rebuilt text.
    assert.equal(improved.references, "Final rebuilt references");
    // One planner run per generation — the trial/rejudge/rollback cycle is
    // retired (plan §F).
    assert.equal(plannedWith.length, plannedRuns + 1, "planning runs exactly once per generation");
    needsReferenceRepair = true;
    await generateFullChunked(options);
    // One repair pass per run now (the trial repair is retired).
    assert.equal(repairCalls, 2);
    assert.ok(repairDiscoveryModes.every(Boolean), "component planner owns discovery; reference repair only normalizes its existing pool");
    assert.match(plannedWith.at(-1)?.referencesText ?? "", /Repaired references/, "planning sees the repaired bibliography");
    needsReferenceRepair = false;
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
