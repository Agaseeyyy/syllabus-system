const test = require("node:test");
const assert = require("node:assert/strict");

for (const instruction of ["Revise this sentence", "", "   "]) {
test(`a deadline aborts ${instruction.trim() ? "editing" : "full generation"} and ignores late results and callbacks (${JSON.stringify(instruction)})`, async context => {
  let resolveGeneration;
  let signal;
  let callbacks;
  const servicePath = require.resolve("../src/modules/ai/ai.service");
  require.cache[servicePath] = { id: servicePath, filename: servicePath, loaded: true, exports: {
    generateSyllabusSuggestion: params => {
      signal = params.signal;
      callbacks = params;
      return new Promise(resolve => { resolveGeneration = resolve; });
    },
  } };
  delete require.cache[require.resolve("../src/modules/ai/ai.controller")];
  const controller = require("../src/modules/ai/ai.controller");
  const store = require("../src/modules/ai/jobStore");
  context.mock.timers.enable({ apis: ["setTimeout"] });
  let response;
  const res = { status() { return this; }, json(body) { response = body; } };
  await controller.generateSyllabusSuggestion({ body: { courseId: "course", instruction }, user: { id: "instructor" } }, res, error => { throw error; });
  const job = store.getJob(response.jobId);
  assert.equal(job.status, "running");
  // Two sequential engines per instructed request, so the ceiling is one value
  // sized for both phases rather than an eight-minute single-pass budget.
  context.mock.timers.tick(12 * 60 * 1000 + 1);
  assert.equal(signal.aborted, true);
  assert.equal(job.status, "failed");
  assert.equal(job.reasonCode, "DEADLINE_EXCEEDED");
  const eventCount = job.events.length;
  callbacks.onProgress({ current: "late" });
  callbacks.onPartial({ notes: "Late preview" });
  callbacks.onEvent("done", "Late event");
  assert.notEqual(job.progress?.current, "late");
  assert.equal(job.partialResult, null);
  assert.equal(job.events.length, eventCount);
  resolveGeneration({ suggestion: { notes: "Late result" } });
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  assert.equal(job.status, "failed");
  assert.equal(job.result, null);
});
}
