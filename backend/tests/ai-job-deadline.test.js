const test = require("node:test");
const assert = require("node:assert/strict");

// These tests exercise job lifecycle, not quota admission: keep the new
// quota/usage layer inert so no DB row is reserved or written. finishUsage is
// recorded so the deadline's ledger closure can be asserted.
const usageFinalizations = [];
let beforeCompletion = null;
{
  const resolved = require.resolve("../src/modules/ai/quota");
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports: {
    admitGeneration: async () => ({ allowed: true, reserved: false, usageId: "usage-test" }),
    admissionError: () => null,
    attachUsageJob: async () => {},
    startUsage: async () => ({ id: "usage-test" }),
    finishUsage: async (id, data) => {
      usageFinalizations.push({ id, status: data.status });
      if (data.status === "COMPLETED" && beforeCompletion) await beforeCompletion();
    },
    releaseQuota: async () => {},
  } };
}

for (const instruction of ["Revise this sentence", "", "   "]) {
test(`a deadline aborts ${instruction.trim() ? "editing" : "full generation"} and ignores late results and callbacks (${JSON.stringify(instruction)})`, async context => {
  usageFinalizations.length = 0;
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
  assert.ok(usageFinalizations.some((call) => call.id === "usage-test" && call.status === "FAILED"),
    "the deadline closes the ledger even though the generation never settled");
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
  assert.equal(usageFinalizations.at(-1).status, "FAILED", "a late result never flips the ledger to COMPLETED");
  assert.ok(!job.events.some((event) => event.type === "done"), "no done event on a deadline-failed job");
});
}

test("a deadline during ledger finalization keeps the job failed and the ledger FAILED", async context => {
  usageFinalizations.length = 0;
  const servicePath = require.resolve("../src/modules/ai/ai.service");
  require.cache[servicePath] = { id: servicePath, filename: servicePath, loaded: true, exports: {
    generateSyllabusSuggestion: async () => ({}),
  } };
  delete require.cache[require.resolve("../src/modules/ai/ai.controller")];
  const controller = require("../src/modules/ai/ai.controller");
  const store = require("../src/modules/ai/jobStore");
  context.mock.timers.enable({ apis: ["setTimeout"] });

  let response;
  const res = { status() { return this; }, json(body) { response = body; } };
  let markStarted;
  let releaseCompletion;
  const started = new Promise((resolve) => { markStarted = resolve; });
  const gate = new Promise((resolve) => { releaseCompletion = resolve; });
  beforeCompletion = async () => { markStarted(); await gate; };
  try {
    await controller.generateSyllabusSuggestion({ body: { courseId: "course" }, user: { id: "instructor" } }, res, error => { throw error; });
    const job = store.getJob(response.jobId);
    await started;
    assert.equal(usageFinalizations.at(-1).status, "COMPLETED");

    context.mock.timers.tick(12 * 60 * 1000 + 1);
    assert.equal(job.status, "failed");
    assert.equal(usageFinalizations.at(-1).status, "FAILED", "deadline closes the ledger while completion is pending");

    releaseCompletion();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(usageFinalizations.at(-1).status, "FAILED", "late completion must not leave a COMPLETED row");
    assert.equal(job.status, "failed");
    assert.equal(job.result, null);
    assert.ok(!job.events.some((event) => event.type === "done"), "no done event after the deadline");
  } finally {
    beforeCompletion = null;
  }
});

test("D4: a retry supersedes a still-running job; that job still finishes but its proposal is demoted", async () => {
  const stub = (path, exports) => {
    const resolved = require.resolve(path);
    require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  };
  const deferred = [];
  stub("../src/modules/ai/ai.service", {
    generateSyllabusSuggestion: () => new Promise(resolve => { deferred.push(resolve); }),
  });
  const demoted = [];
  stub("../src/shared/lib/db", { prisma: {
    syllabus: { findUnique: async () => ({ id: "s1", courseId: "c1", programId: "cur1", templateId: "t1",
      status: "DRAFT", archived: false, updatedAt: new Date("2026-01-01T00:00:00.000Z") }) },
    syllabusAiUpdate: { update: async ({ where, data }) => {
      demoted.push({ id: where.id, status: data.status });
      return { ...where, status: data.status, groups: [], expiresAt: new Date(Date.now() + 1000) };
    } },
  } });
  stub("../src/modules/settings", { creationContext: async () => {} });
  stub("../src/modules/ai/generation/generation-context", { getSyllabusContext: async () => ({ contents: {}, standardsRevision: null }) });
  for (const path of ["../src/modules/ai/generation/proposal-service", "../src/modules/ai/ai.controller", "../src/modules/ai/jobStore"]) {
    delete require.cache[require.resolve(path)];
  }
  const controller = require("../src/modules/ai/ai.controller");
  const store = require("../src/modules/ai/jobStore");
  const makeRes = () => ({ status() { return this; }, json(body) { this.body = body; } });
  const req = { body: { syllabusId: "s1", instruction: "regenerate", baseUpdatedAt: "2026-01-01T00:00:00.000Z" }, user: { id: "u1" } };
  const firstRes = makeRes();
  await controller.generateSyllabusSuggestion(req, firstRes, error => { throw error; });
  const secondRes = makeRes();
  // A different user: production admission would 429 a second submission from
  // u1 while the first job is active, before the supersede path is reached.
  await controller.generateSyllabusSuggestion({ ...req, user: { id: "u2" } }, secondRes, error => { throw error; });
  const older = store.getJob(firstRes.body.jobId);
  const newer = store.getJob(secondRes.body.jobId);
  assert.equal(older.superseded, true, "the first, still-running job is superseded by the retry");
  assert.equal(newer.superseded, false, "the retry itself is not superseded");

  deferred[0]({ proposal: { proposalId: "prop_old" } });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(demoted, [{ id: "prop_old", status: "SUPERSEDED" }], "the orphan proposal is demoted, never PROPOSED");
  assert.equal(older.status, "done", "the old job still completes server-side");

  deferred[1]({ proposal: { proposalId: "prop_new" } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(demoted.length, 1, "the retry's own proposal is untouched");
  assert.equal(newer.status, "done");
});

test("D4: a finished job whose result was never polled is an orphan; a delivered one is kept", async () => {
  const stub = (path, exports) => {
    const resolved = require.resolve(path);
    require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  };
  const deferred = [];
  stub("../src/modules/ai/ai.service", {
    generateSyllabusSuggestion: () => new Promise(resolve => { deferred.push(resolve); }),
  });
  const demoted = [];
  stub("../src/shared/lib/db", { prisma: {
    syllabus: { findUnique: async () => ({ id: "s2", courseId: "c1", programId: "cur1", templateId: "t1",
      status: "DRAFT", archived: false, updatedAt: new Date("2026-01-01T00:00:00.000Z") }) },
    syllabusAiUpdate: { update: async ({ where, data }) => {
      demoted.push(where.id);
      return { ...where, status: data.status, groups: [], expiresAt: new Date(Date.now() + 1000) };
    } },
  } });
  stub("../src/modules/settings", { creationContext: async () => {} });
  stub("../src/modules/ai/generation/generation-context", { getSyllabusContext: async () => ({ contents: {}, standardsRevision: null }) });
  for (const path of ["../src/modules/ai/generation/proposal-service", "../src/modules/ai/ai.controller", "../src/modules/ai/jobStore"]) {
    delete require.cache[require.resolve(path)];
  }
  const controller = require("../src/modules/ai/ai.controller");
  const store = require("../src/modules/ai/jobStore");
  const makeRes = () => ({ status() { return this; }, json(body) { this.body = body; } });
  const req = { body: { syllabusId: "s2", instruction: "regenerate", baseUpdatedAt: "2026-01-01T00:00:00.000Z" }, user: { id: "u1" } };

  // Job 1 finishes but its result is never polled (the client's poll died).
  const firstRes = makeRes();
  await controller.generateSyllabusSuggestion(req, firstRes, error => { throw error; });
  deferred[0]({ proposal: { proposalId: "prop_unsurfaced" } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(store.getJob(firstRes.body.jobId).status, "done");

  // Job 2 finishes and IS polled, so its proposal was actually surfaced.
  const secondRes = makeRes();
  await controller.generateSyllabusSuggestion(req, secondRes, error => { throw error; });
  deferred[1]({ proposal: { proposalId: "prop_delivered" } });
  await new Promise(resolve => setImmediate(resolve));
  const pollRes = makeRes();
  await controller.getSyllabusSuggestionJob({ params: { jobId: secondRes.body.jobId } }, pollRes, error => { throw error; });
  assert.equal(store.getJob(secondRes.body.jobId).delivered, true);

  // A retry demotes only the unsurfaced proposal.
  const thirdRes = makeRes();
  await controller.generateSyllabusSuggestion(req, thirdRes, error => { throw error; });
  assert.deepEqual(demoted, ["prop_unsurfaced"], "only the never-surfaced orphan is demoted");
  assert.equal(store.getJob(thirdRes.body.jobId).superseded, false);
  deferred[2]({ proposal: { proposalId: "prop_third" } });
  await new Promise(resolve => setImmediate(resolve));
});
