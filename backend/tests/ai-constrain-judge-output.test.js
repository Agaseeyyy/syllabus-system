"use strict";

// §136 — focused regressions for the invented-judge-key fix. No provider,
// network or database calls: the transport and discovery boundaries are stubbed
// and the real evaluator/planner code runs unchanged.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const Module = require("node:module");
const { z } = require("zod");

const evaluatorPath = require.resolve("../src/modules/ai/references/evaluate-topic-evidence");
const plannerPath = require.resolve("../src/modules/ai/references/topic-citation-planner");
const llmCallPath = require.resolve("../src/modules/ai/llm/llm-call");
const llmClientPath = require.resolve("../src/shared/lib/llm-client");
const aiPath = require.resolve("ai");
const { evaluateTopicEvidence } = require(evaluatorPath);
const { strictJsonSchema } = require(llmCallPath);

const EVIDENCE = "Operating systems: an introduction to memory and CPU scheduling.";
const WEEK_CASE = { topic: "Operating systems; CPU scheduling", evidence: EVIDENCE };
const WEEK_DECISION = {
  id: 0, verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false,
  coverageRelation: "related_only", reason: "Only broad field overlap.",
};

// The §112 week criteria literal is byte-pinned. The new "only schema fields"
// clause must live OUTSIDE this string.
const PINNED_WEEK_CRITERIA_SHA256 = "6363fdcca8bc7afa832fbd4f68a77e821e63cbb9e0176ba60988f6321fbab6d8";
const ONLY_FIELDS_CLAUSE = "Return only the fields in the output schema; do not add fields.";

/**
 * Install a fake transport so generateOnce's actual request options can be
 * asserted. Only `ai.streamText` and `getVercelModel` are replaced; all parsing,
 * validation and fallback logic is the production code.
 */
function installTransport({ responseText, firstError = null } = {}) {
  const realAi = require(aiPath);
  const realClient = require(llmClientPath);
  const savedAi = require.cache[aiPath];
  const savedClient = require.cache[llmClientPath];
  const savedCall = require.cache[llmCallPath];
  const modelOptions = [];
  const streamOptions = [];
  let attempt = 0;
  require.cache[aiPath] = { id: aiPath, filename: aiPath, loaded: true,
    exports: { ...realAi, streamText: options => {
      streamOptions.push(options);
      const index = attempt++;
      if (index === 0 && firstError) throw firstError;
      return {
        text: Promise.resolve(typeof responseText === "function" ? responseText(index) : responseText),
        steps: Promise.resolve([]), usage: Promise.resolve({ outputTokens: 12 }), finishReason: Promise.resolve("stop"),
      };
    } } };
  require.cache[llmClientPath] = { id: llmClientPath, filename: llmClientPath, loaded: true,
    exports: { ...realClient, getVercelModel: options => { modelOptions.push(options); return { modelId: "mock-model" }; } } };
  delete require.cache[llmCallPath];
  const { generateOnce } = require(llmCallPath);
  return {
    generateOnce, modelOptions, streamOptions,
    get attempts() { return attempt; },
    restore() {
      if (savedAi) require.cache[aiPath] = savedAi; else delete require.cache[aiPath];
      if (savedClient) require.cache[llmClientPath] = savedClient; else delete require.cache[llmClientPath];
      if (savedCall) require.cache[llmCallPath] = savedCall; else delete require.cache[llmCallPath];
    },
  };
}

const decisionSchema = z.object({
  id: z.number().int().min(0).max(0),
  verdict: z.enum(["supported", "unsupported"]),
  quote: z.string().max(600).optional(),
  sameInstructionalMeaning: z.boolean(),
  substantiveCoverage: z.boolean(),
  coverageRelation: z.enum(["full_component", "partial_component", "related_only", "none"]),
  reason: z.string().min(1).max(350),
}).strict();
const envelopeSchema = z.object({ decisions: z.array(decisionSchema).max(1) }).strict();
const validText = JSON.stringify({ decisions: [{ ...WEEK_DECISION }] });

test("a. production path sends the exact §135 json_schema response format", () => {
  const mock = installTransport({ responseText: validText });
  try {
    mock.generateOnce({ systemPrompt: "s", syllabusPrompt: "p", zodSchema: envelopeSchema,
      responseSchema: envelopeSchema, schemaOptions: { noCoercion: true, structuredOutput: true },
      tools: {}, temperature: 0, maxTokens: 200 });
    assert.equal(mock.attempts, 1);
    const extraBody = mock.modelOptions[0]?.extraBody;
    assert.deepEqual(extraBody.response_format,
      { type: "json_schema", json_schema: { name: "assessor_decisions", strict: true, schema: strictJsonSchema(envelopeSchema) } });
    const schema = extraBody.response_format.json_schema.schema;
    assert.equal(schema.$schema, undefined);
    assert.equal(schema.additionalProperties, false);
    assert.equal(schema.properties.decisions.items.additionalProperties, false);
    assert.ok(schema.properties.decisions.items.required.includes("quote"), "optional fields are required-and-nullable");
    assert.deepEqual(schema.properties.decisions.items.properties.quote.type, ["string", "null"]);
    assert.equal(extraBody.reasoning_effort, "none", "the existing no-thinking signal is preserved");
    // Opting out (every other generation path) keeps today's request untouched.
    mock.generateOnce({ systemPrompt: "s", syllabusPrompt: "p", zodSchema: envelopeSchema,
      responseSchema: envelopeSchema, schemaOptions: { noCoercion: true },
      tools: {}, temperature: 0, maxTokens: 200 });
    assert.equal(mock.modelOptions[1].extraBody.response_format, undefined);
  } finally {
    mock.restore();
  }
});

test("b. week prompt carries a separate only-fields clause; §112 criteria stay byte-identical", async () => {
  const prompts = [];
  const callModel = async options => {
    prompts.push(options.systemPrompt);
    return { decisions: [{ ...WEEK_DECISION }] };
  };
  await evaluateTopicEvidence([WEEK_CASE], callModel, { termGate: false, scope: "week" });
  await evaluateTopicEvidence([WEEK_CASE], callModel, { termGate: false });
  await evaluateTopicEvidence([WEEK_CASE], callModel);

  assert.ok(prompts[0].includes(ONLY_FIELDS_CLAUSE), "week scope has the explicit reminder");
  assert.ok(!prompts[1].includes(ONLY_FIELDS_CLAUSE), "component scope is unchanged");
  assert.ok(prompts[2].includes("Return only the fields in the output schema."), "termGate keeps its original clause");
  assert.ok(!prompts[2].includes(ONLY_FIELDS_CLAUSE), "termGate clause is not rewritten");

  const source = fs.readFileSync(path.join(__dirname, "../src/modules/ai/references/evaluate-topic-evidence.js"), "utf8");
  const literal = source.match(/: weekScope\s*\n\s*\?\s*"((?:[^"\\]|\\.)*)"/);
  assert.ok(literal, "week criteria literal located");
  assert.equal(crypto.createHash("sha256").update(literal[1]).digest("hex"), PINNED_WEEK_CRITERIA_SHA256);
  assert.ok(!literal[1].includes("do not add fields"), "the new clause is OUTSIDE the pinned criteria");
  assert.ok(prompts[0].includes("the scheduled week's topic scope"));
});

test("c. normalization strips unknown keys, aliases reason only when absent, keeps strict failures", async context => {
  const warnings = [];
  context.mock.method(console, "warn", message => warnings.push(message));
  let calls = 0;
  const cases = [WEEK_CASE, WEEK_CASE, WEEK_CASE, WEEK_CASE];
  const results = await evaluateTopicEvidence(cases, async () => {
    calls++;
    return { decisions: [
      { ...WEEK_DECISION, id: 0, reason_short: "extra", apiKey: "PRIVATE_KEY" },
      { ...WEEK_DECISION, id: 1, reason: undefined, reason_alt: "Alias reason survives" },
      { ...WEEK_DECISION, id: 2, reason: undefined, reason_short: "Canonical reason wins", reason_alt: "loser" },
      { ...WEEK_DECISION, id: 3, verdict: "not_a_verdict", reason_short: "cannot repair an invalid verdict" },
    ] };
  }, { termGate: false, scope: "week" });
  assert.equal(calls, 2, "one genuine schema violation earns exactly one re-ask; the others are repaired");
  assert.equal(results[0].explanation, "Only broad field overlap.");
  assert.equal(results[1].explanation, "Alias reason survives");
  assert.equal(results[2].explanation, "Canonical reason wins");
  assert.deepEqual(results[3], { verdict: "unavailable", reason: "invalid_decision" }, "real schema drift still fails closed");
  const strips = warnings.filter(line => line.startsWith("[ai/references] stripped_decision_keys "))
    .map(line => JSON.parse(line.slice("[ai/references] stripped_decision_keys ".length)));
  assert.ok(strips.some(entry => entry.keys.includes("reason_short") && entry.keys.includes("apiKey")));
  assert.ok(strips.some(entry => entry.keys.includes("reason_alt")));
  assert.ok(!warnings.join("\n").includes("PRIVATE_KEY"));
});

test("d. exactly one bounded re-ask on persistent invalidity; recovery and raw logs", async context => {
  const warnings = [];
  context.mock.method(console, "warn", message => warnings.push(message));
  let calls = 0;
  const invalid = await evaluateTopicEvidence([WEEK_CASE], async options => {
    calls++;
    if (calls === 1) assert.ok(!options.syllabusPrompt.includes("PREVIOUS OUTPUT REJECTED"));
    else {
      assert.match(options.syllabusPrompt, /PREVIOUS OUTPUT REJECTED/);
      assert.match(options.syllabusPrompt, /do not add fields/i, "the re-ask repeats only-schema-fields");
      assert.match(options.syllabusPrompt, /Return ONLY the fields in the output schema/);
    }
    return { decisions: [{ ...WEEK_DECISION, reason: undefined, reason_alt: 123 }] };
  }, { termGate: false, scope: "week" });
  assert.equal(calls, 2, "initial decision plus exactly one re-ask");
  assert.deepEqual(invalid, [{ verdict: "unavailable", reason: "invalid_decision" }]);
  const reasks = warnings.filter(line => line.startsWith("[ai/references] decision_reask "));
  assert.equal(reasks.length, 1, "no unbounded retry loop");
  const diagnostics = warnings.filter(line => line.startsWith("[ai/references] invalid_decision "))
    .map(line => JSON.parse(line.slice("[ai/references] invalid_decision ".length)));
  assert.deepEqual(diagnostics.map(entry => entry.attempt), ["initial", "reask"]);
  assert.ok(diagnostics[0].rawJson && diagnostics[0].initialRawJson === undefined);
  assert.ok(diagnostics[1].rawJson && diagnostics[1].initialRawJson, "both payloads survive for diagnosis");
  assert.ok(diagnostics.every(entry => Buffer.byteLength(entry.rawJson) <= 800));

  calls = 0;
  const recovered = await evaluateTopicEvidence([WEEK_CASE], async () => {
    calls++;
    return calls === 1
      ? { decisions: [{ ...WEEK_DECISION, reason: undefined }] }
      : { decisions: [{ ...WEEK_DECISION, coverageRelation: "related_only" }] };
  }, { termGate: false, scope: "week" });
  assert.equal(calls, 2);
  assert.equal(recovered[0].verdict, "unsupported");
  assert.equal(recovered[0].reason, "related_only");
});

// Minimal planner harness: discovery is stubbed, every other planner stage is real.
const { buildTopicRequirements } = require("../src/modules/ai/references/plan-topics");
const { createCatalogEvidenceStore } = require("../src/modules/ai/references/catalog-evidence-store");
const { citationPolicy, defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { createCitationAssessmentRun } = require("../src/modules/ai/references/citation-assessment-run");

async function planWithModel(model) {
  const originalLoad = Module._load;
  const book = { id: "b1", title: "Operating systems", subtitle: null, description: "CPU scheduling and memory.",
    publishYear: 2022, publisher: "Academic Press", isbn10: null, isbn13: null,
    sourceTags: ["CSPC_LIBRARY"], sourceUrls: [], rawData: { tableOfContents: ["CPU scheduling"] }, authors: [] };
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === plannerPath && request === "../../book-lookup") {
      return {
        classifyProvenance: require("../src/modules/book-lookup/utils/evidence-provenance").classifyProvenance,
        discoverCandidates: async () => ({ candidates: [book], chunksByBookId: new Map(),
          status: { title: "completed", vector: "completed", description: "completed", contents: "completed", subjects: "completed", chunks: "completed" } }),
      };
    }
    if (parent?.filename === plannerPath && request === "../../../shared/lib/db") {
      return { prisma: { book: { findMany: async () => [] } } };
    }
    return originalLoad.call(this, request, parent, ...args);
  };
  let planner;
  try {
    delete require.cache[plannerPath];
    ({ planWeeklyCitations: planner } = require(plannerPath));
  } finally {
    Module._load = originalLoad;
  }
  const rows = [{ week: "Week 1", topic: "<p>Operating systems and CPU scheduling</p>", refs: "" }];
  const columns = { weekField: "week", topicField: "topic", referencesField: "refs" };
  const requirements = buildTopicRequirements(rows, columns);
  const run = createCitationAssessmentRun({});
  const store = createCatalogEvidenceStore();
  return planner(rows, columns, {
    requirements, referenceText: "", courseSubject: { title: "Computing", code: "IT", description: "" },
    citationPolicy: citationPolicy(defaultCitationRequest(), []), catalogEvidence: store,
    callModel: model, assessmentRun: run, decisionCache: run.decisionCache,
    catalogAssisted: false, citationScope: "week",
  });
}

test("e. judge_decision_invalid is distinct from a real provider outage", async context => {
  const saved = { assume: process.env.CITATION_ASSUME_CONTEXT, oracle: process.env.EVIDENCE_ORACLE_ENABLED };
  process.env.CITATION_ASSUME_CONTEXT = "false";
  process.env.EVIDENCE_ORACLE_ENABLED = "false";
  context.after(() => {
    for (const [key, value] of [["CITATION_ASSUME_CONTEXT", saved.assume], ["EVIDENCE_ORACLE_ENABLED", saved.oracle]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });
  const badDecision = async () => ({ decisions: [{ id: 0, verdict: "unsupported",
    sameInstructionalMeaning: false, substantiveCoverage: false, coverageRelation: "none" }] });
  const invalidOutcome = await planWithModel(badDecision);
  const invalidReason = invalidOutcome.mappings[0].gaps[0].reason;
  assert.equal(invalidReason, "judge_decision_invalid");
  assert.notEqual(invalidReason, "provider_unavailable");

  const outageOutcome = await planWithModel(async () => { throw new Error("real transport failure"); });
  assert.equal(outageOutcome.mappings[0].gaps[0].reason, "provider_unavailable");
});

test("f. provider rejection of json_schema falls back and normalization still works", async context => {
  const warnings = [];
  context.mock.method(console, "warn", message => warnings.push(message));
  const rejected = new Error("400 invalid_request_error: Unsupported parameter response_format json_schema");
  const text = JSON.stringify({ decisions: [
    { ...WEEK_DECISION, reason: undefined, reason_alt: "Recovered from the fallback stream." },
  ] });
  const mock = installTransport({ responseText: text, firstError: rejected });
  try {
    const results = await evaluateTopicEvidence([WEEK_CASE], mock.generateOnce, { termGate: false, scope: "week" });
    assert.equal(mock.attempts, 2, "one rejected schema call, one plain-stream retry");
    assert.equal(mock.modelOptions[0].extraBody.response_format.type, "json_schema");
    assert.equal(mock.modelOptions[1].extraBody.response_format, undefined);
    assert.equal(results[0].verdict, "unsupported");
    assert.equal(results[0].reason, "related_only");
    assert.equal(results[0].explanation, "Recovered from the fallback stream.");
    const fallbackLog = warnings.find(line => line.startsWith("[ai/llm-call] structured output rejected by provider; falling back"));
    assert.ok(fallbackLog, "the exact provider error is recorded, not silently swallowed");
    assert.ok(fallbackLog.includes("Unsupported parameter response_format json_schema"));
    assert.ok(fallbackLog.length <= 1000);
  } finally {
    mock.restore();
  }
});
