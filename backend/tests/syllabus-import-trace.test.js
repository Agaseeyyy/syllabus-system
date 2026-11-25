"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const modelPath = require.resolve("../src/shared/lib/llm-client");
const originalModel = require(modelPath);
require.cache[modelPath].exports = {
  ...originalModel,
  getDatabaseConfiguredModel: async () => ({}),
  describeModel: () => ({ modelId: "trace-test-model", baseUrl: "https://example.invalid/v1", provider: "test", apiKey: "TRACE_SECRET_PROBE" }),
};
const { mapImportedTextToContents } = require("../src/modules/syllabus/import/mapper");
require.cache[modelPath].exports = originalModel;

const structure = {
  variables: [{ name: "overview", label: "Course Description", binding: "course_description" }],
  loops: [],
};
const sections = [{ id: "p_overview", type: "paragraph", fullText: "This course covers Node.js and MySQL." }];
const { buildImportSourceBlocks, serializeSectionsForLlm } = require("../src/modules/syllabus/import/extractor");

async function runWithStub(traceDir) {
  const previous = process.env.IMPORT_TRACE_DIR;
  if (traceDir === undefined) delete process.env.IMPORT_TRACE_DIR;
  else process.env.IMPORT_TRACE_DIR = traceDir;
  const aiPath = require.resolve("ai");
  const originalAi = require(aiPath);
  const calls = [];
  require.cache[aiPath].exports = {
    ...originalAi,
    generateText: async (options) => {
      calls.push(options);
      return { text: JSON.stringify({ overview: "This course covers Node.js and MySQL.", _unmapped: [] }), finishReason: "stop" };
    },
  };
  try {
    const result = await mapImportedTextToContents({
      rawText: serializeSectionsForLlm(sections, { includeBlockIds: true }),
      structure,
      sourceBlocks: buildImportSourceBlocks(sections),
    });
    return { result, calls };
  } finally {
    require.cache[aiPath].exports = originalAi;
    if (previous === undefined) delete process.env.IMPORT_TRACE_DIR;
    else process.env.IMPORT_TRACE_DIR = previous;
  }
}

test("import trace is default-off and does not touch the filesystem", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "import-trace-off-"));
  try {
    await runWithStub(undefined);
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("IMPORT_TRACE_DIR dumps one masked JSON per call with pinned request params", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "import-trace-on-"));
  try {
    const { result, calls } = await runWithStub(dir);
    assert.match(result.contents.overview, /Node\.js and MySQL/);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].temperature, 0);
    assert.equal(calls[0].maxRetries, 0);
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
    assert.equal(files.length, 1);
    const raw = fs.readFileSync(path.join(dir, files[0]), "utf8");
    assert.ok(!raw.includes("TRACE_SECRET_PROBE"), "secret-shaped keys must be redacted");
    const trace = JSON.parse(raw);
    assert.equal(typeof trace.systemPrompt, "string");
    assert.match(trace.prompt, /Structure:/);
    assert.equal(trace.model.modelId, "trace-test-model");
    assert.equal(trace.baseUrl, "https://example.invalid/v1");
    assert.equal(trace.temperature, 0);
    assert.equal(trace.maxOutputTokens, 80000);
    assert.equal(trace.maxRetries, 0);
    assert.equal(trace.stream, false);
    assert.equal(trace.timeoutMs, 180000);
    assert.match(trace.rawTextSha256, /^[0-9a-f]{64}$/);
    assert.match(trace.sourceBlocksSha256, /^[0-9a-f]{64}$/);
    assert.match(trace.structureSha256, /^[0-9a-f]{64}$/);
    assert.match(trace.structureSortedSha256, /^[0-9a-f]{64}$/);
    assert.equal(trace.attempt, 1);
    assert.equal(trace.finishReason, "stop");
    assert.match(trace.rawResponseText, /Node\.js and MySQL/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
