const test = require("node:test");
const assert = require("node:assert/strict");

test("an editing deadline aborts work and ignores a late result", async context => {
  let resolveGeneration;
  let signal;
  const servicePath = require.resolve("../src/modules/ai/ai.service");
  require.cache[servicePath] = { id: servicePath, filename: servicePath, loaded: true, exports: {
    generateSyllabusSuggestion: params => {
      signal = params.signal;
      return new Promise(resolve => { resolveGeneration = resolve; });
    },
  } };
  const controller = require("../src/modules/ai/ai.controller");
  const store = require("../src/modules/ai/jobStore");
  context.mock.timers.enable({ apis: ["setTimeout"] });
  let response;
  const res = { status() { return this; }, json(body) { response = body; } };
  await controller.generateSyllabusSuggestion({ body: { courseId: "course", instruction: "Revise this sentence" }, user: { id: "instructor" } }, res, error => { throw error; });
  const job = store.getJob(response.jobId);
  assert.equal(job.status, "running");
  // Two sequential engines per instructed request, so the ceiling is one value
  // sized for both phases rather than an eight-minute single-pass budget.
  context.mock.timers.tick(12 * 60 * 1000 + 1);
  assert.equal(signal.aborted, true);
  assert.equal(job.status, "failed");
  assert.equal(job.reasonCode, "DEADLINE_EXCEEDED");
  resolveGeneration({ suggestion: { notes: "Late result" } });
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  assert.equal(job.status, "failed");
  assert.equal(job.result, null);
});
