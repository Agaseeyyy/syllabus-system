const test = require("node:test");
const assert = require("node:assert/strict");
const { setImmediate: nextTurn } = require("node:timers/promises");
const servicePath = require.resolve("../src/modules/syllabus/syllabus.service");
const previous = require.cache[servicePath];
let complete;
let calls = 0;
require.cache[servicePath] = { exports: { createDraftFromRepository: async data => {
  calls++;
  if (data.sourceRepositoryId === "failed") throw Object.assign(new Error("private upstream detail"), { status: 502 });
  return new Promise(resolve => { complete = resolve; });
} } };
const { startRepositoryRevision, getRepositoryRevision } = require("../src/modules/syllabus/services/repository-revision-jobs");

test("revision jobs deduplicate active submissions but never reuse completed drafts", async () => {
  const data = { sourceRepositoryId: "approved", instruction: "Preserve content" };
  const actor = { id: "instructor", role: "INSTRUCTOR" };
  const first = startRepositoryRevision(data, actor);
  assert.equal(first.status, "running");
  assert.equal(startRepositoryRevision(data, actor).jobId, first.jobId);
  assert.equal(calls, 1);
  assert.throws(() => getRepositoryRevision(first.jobId, { id: "someone-else" }), error => error.status === 404);
  complete({ id: "created-draft" });
  await nextTurn();
  assert.deepEqual(getRepositoryRevision(first.jobId, actor).resources, { id: "created-draft" });
  const retry = startRepositoryRevision(data, actor);
  assert.notEqual(retry.jobId, first.jobId);
  assert.equal(retry.status, "running");
  assert.equal(calls, 2);
  assert.equal(startRepositoryRevision(data, actor).jobId, retry.jobId);
  complete({ id: "new-draft" });
  await nextTurn();
  assert.deepEqual(getRepositoryRevision(retry.jobId, actor).resources, { id: "new-draft" });
});

test("job failures hide provider details and a failed job can be retried", async () => {
  const actor = { id: "instructor", role: "INSTRUCTOR" };
  const first = startRepositoryRevision({ sourceRepositoryId: "failed" }, actor);
  await nextTurn();
  const failed = getRepositoryRevision(first.jobId, actor);
  assert.equal(failed.status, "failed");
  assert.equal(failed.error.includes("private upstream"), false);
  const retry = startRepositoryRevision({ sourceRepositoryId: "failed" }, actor);
  assert.notEqual(retry.jobId, first.jobId);
  await nextTurn();
});

test("repository mapping jobs run serially rather than flooding the model", async () => {
  const actor = { id: "instructor", role: "INSTRUCTOR" };
  const before = calls;
  const first = startRepositoryRevision({ sourceRepositoryId: "queued-first" }, actor);
  const second = startRepositoryRevision({ sourceRepositoryId: "queued-second" }, actor);
  assert.equal(first.status, "running");
  assert.equal(second.status, "pending");
  assert.equal(calls, before + 1);
  complete({ id: "first-draft" });
  await nextTurn();
  assert.equal(getRepositoryRevision(first.jobId, actor).status, "done");
  assert.equal(getRepositoryRevision(second.jobId, actor).status, "running");
  assert.equal(calls, before + 2);
  complete({ id: "second-draft" });
  await nextTurn();
  assert.equal(getRepositoryRevision(second.jobId, actor).status, "done");
});

test.after(() => {
  if (previous) require.cache[servicePath] = previous;
  else delete require.cache[servicePath];
});
