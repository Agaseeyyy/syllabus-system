const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const SRC = path.resolve(__dirname, "../src");
const { mapDocumentAnnotations, buildAnnotationPrompt } = require(path.join(SRC, "modules/annotations/semantic-mapping"));
const { defaultAnnotationDimensions } = require("@syllabus-system/shared");

process.env.ANNOTATION_AI_ENABLED = "true";

const STRUCTURE = { variables: [{ name: "course_description" }], loops: [] };
const CONTENTS = { course_description: "<p>We discuss gender and development and AI ethics.</p>" };

function stubModel() {
  const calls = [];
  return {
    calls,
    async callModel(fields, systemPrompt) {
      calls.push({ fields, systemPrompt });
      return { fields: [] };
    },
  };
}

test("a disabled dimension is skipped by the pass and absent from the prompt", async () => {
  const dimensions = defaultAnnotationDimensions().map(item => (item.key === "gad" ? { ...item, enabled: false } : item));
  const prompt = buildAnnotationPrompt(dimensions);
  assert.match(prompt, /Only these keys are allowed: sdg, ai\./);
  assert.equal(prompt.includes("(GAD)"), false);

  const stub = stubModel();
  const result = await mapDocumentAnnotations(CONTENTS, STRUCTURE, { dimensions, callModel: stub.callModel });
  assert.equal(stub.calls.length, 1);
  assert.match(stub.calls[0].systemPrompt, /Only these keys are allowed: sdg, ai\./);
  assert.deepEqual(result.contents, CONTENTS);
});

test("manual-only (auto: false) dimensions never reach the model", async () => {
  const dimensions = defaultAnnotationDimensions().map(item => (item.key === "ai" ? { ...item, auto: false } : item));
  const prompt = buildAnnotationPrompt(dimensions);
  assert.equal(prompt.includes("(AI)"), false);
  assert.match(prompt, /allowed: sdg, gad\./);
});

test("custom guidance and source snapshots reach the prompt", async () => {
  const dimensions = [
    ...defaultAnnotationDimensions(),
    {
      key: "dei", label: "DEI", name: "Diversity and Inclusion", guidance: "Mark statements about inclusive access.",
      sources: [{ kind: "url", url: "https://example.edu/dei", text: "Inclusive access policy text.", state: "ready" }],
      required: false, auto: true, enabled: true, builtin: false,
    },
  ];
  const prompt = buildAnnotationPrompt(dimensions);
  assert.match(prompt, /dei \(DEI\) — Diversity and Inclusion/);
  assert.match(prompt, /Mark statements about inclusive access\./);
  assert.match(prompt, /Inclusive access policy text\./);
  assert.match(prompt, /allowed: sdg, gad, ai, dei\./);

  const stub = stubModel();
  await mapDocumentAnnotations(CONTENTS, STRUCTURE, { dimensions, callModel: stub.callModel });
  assert.match(stub.calls[0].systemPrompt, /Mark statements about inclusive access\./);
});

test("a custom key can be applied and a pending source is not grounding", async () => {
  const dimensions = [
    ...defaultAnnotationDimensions(),
    {
      key: "dei", label: "DEI", name: "Diversity and Inclusion", guidance: "",
      sources: [{ kind: "url", url: "https://example.edu/dei", text: "pending text", state: "pending" }],
      required: false, auto: true, enabled: true, builtin: false,
    },
  ];
  assert.equal(buildAnnotationPrompt(dimensions).includes("pending text"), false);

  // The result schema is strict: the stub may only return the documented shape.
  const callModel = async fields => ({
    fields: [{ id: fields[0].id, annotations: [{ key: "dei", quote: "AI ethics" }] }],
  });
  const result = await mapDocumentAnnotations(CONTENTS, STRUCTURE, { dimensions, callModel });
  assert.match(result.contents.course_description, /<span data-annotation="dei">AI ethics<\/span>/);
  assert.deepEqual(result.issues, []);
});

test("missing settings fall back to the built-in three", async () => {
  const stub = stubModel();
  await mapDocumentAnnotations(CONTENTS, STRUCTURE, { dimensions: [], callModel: stub.callModel });
  assert.match(stub.calls[0].systemPrompt, /allowed: sdg, gad, ai\./);
});

test("the model payload advertises the configured enabled keys, not the built-in three", async () => {
  const { callAnnotationModel } = require(path.join(SRC, "modules/annotations/semantic-mapping"));
  const dimensions = defaultAnnotationDimensions()
    .map(item => (item.key === "ai" ? { ...item, enabled: false } : item))
    .concat([{
      key: "dei", label: "DEI", name: "Diversity, Equity and Inclusion", guidance: "Equity statements.",
      sources: [], required: false, auto: true, enabled: true, builtin: false,
    }]);
  const keys = dimensions.filter(item => item.enabled && item.auto).map(item => item.key);
  const sent = [];
  const generate = async payload => {
    sent.push(payload);
    return { text: '{"fields":[]}', usage: { inputTokens: 1, outputTokens: 1 } };
  };
  await callAnnotationModel([{ id: "f1", nodes: [{ id: "node_0", text: "Equity in admissions." }] }],
    buildAnnotationPrompt(dimensions), keys, generate);
  const payload = JSON.parse(sent[0].prompt);
  assert.deepEqual(payload.keys, ["sdg", "gad", "dei"], "disabled ai is not solicited, custom dei is");
  assert.equal(sent[0].prompt.includes('"ai"'), false);
  assert.match(sent[0].system, /Only these keys are allowed: sdg, gad, dei\./);
});

test("the pass hands the configured enabled keys to the model call", async () => {
  const dimensions = defaultAnnotationDimensions()
    .map(item => (item.key === "ai" ? { ...item, enabled: false } : item))
    .concat([{
      key: "dei", label: "DEI", name: "Diversity, Equity and Inclusion", guidance: "Equity statements.",
      sources: [], required: false, auto: true, enabled: true, builtin: false,
    }]);
  const calls = [];
  const result = await mapDocumentAnnotations(CONTENTS, STRUCTURE, {
    dimensions,
    callModel: async (fields, systemPrompt, keys) => {
      calls.push({ fields, systemPrompt, keys });
      return { fields: [] };
    },
  });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].keys, ["sdg", "gad", "dei"], "custom dei is advertised, disabled ai is not");
  assert.equal(calls[0].keys.includes("ai"), false);
  assert.deepEqual(result.contents, CONTENTS);
});
