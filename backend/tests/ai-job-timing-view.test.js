"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const jobStore = require("../src/modules/ai/jobStore");

test("createJob initializes createdAt and null startedAt; running sets startedAt", () => {
  const job = jobStore.createJob({ syllabusId: "syl-1" });
  assert.equal(typeof job.createdAt, "number");
  assert.equal(job.startedAt, null);

  const pendingView = jobStore.publicView(job);
  assert.equal(pendingView.createdAt, job.createdAt);
  assert.equal(pendingView.startedAt, undefined);
  assert.equal(typeof pendingView.serverNow, "number");

  jobStore.updateJob(job.id, { status: "running" });
  const runningView = jobStore.publicView(jobStore.getJob(job.id));
  assert.equal(typeof runningView.startedAt, "number");
  assert.ok(runningView.startedAt >= runningView.createdAt);
});

test("publicView serializes progress, concurrent phases, and failed section status", () => {
  const job = jobStore.createJob({ syllabusId: "syl-2" });
  jobStore.updateJob(job.id, {
    status: "running",
    startedAt: 1_700_000_000_000,
    progress: {
      steps: ["outcomes", "learning_plan", "course_outline", "assessment"],
      done: ["outcomes", "learning_plan"],
      current: "course_outline",
      total: 4,
    },
  });

  jobStore.updateJobPhase(job.id, {
    phase: "section.outcomes",
    route: "full",
    ms: 14_000,
    startedAt: "2023-11-14T22:13:20.000Z",
    endedAt: "2023-11-14T22:13:34.000Z",
    status: "fulfilled",
  });
  jobStore.updateJobPhase(job.id, {
    phase: "section.learning_plan",
    route: "full",
    ms: 15_000,
    startedAt: "2023-11-14T22:13:21.000Z",
    endedAt: "2023-11-14T22:13:36.000Z",
    status: "rejected",
  });

  const view = jobStore.publicView(jobStore.getJob(job.id));
  assert.equal(view.startedAt, 1_700_000_000_000);
  assert.equal(typeof view.serverNow, "number");
  assert.deepEqual(view.progress.done, ["outcomes", "learning_plan"]);
  assert.equal(view.phases.length, 2);
  assert.equal(view.phases[0].status, "fulfilled");
  assert.equal(view.phases[1].status, "rejected");
  assert.equal(view.phases[1].ms, 15_000);
});

test("publicView handles partial job objects without throwing", () => {
  const view = jobStore.publicView({ id: "mock-job", status: "running" });
  assert.equal(view.id, "mock-job");
  assert.equal(view.status, "running");
  assert.equal(view.phases, undefined);
  assert.equal(view.createdAt, undefined);
  assert.equal(view.startedAt, undefined);
  assert.equal(typeof view.serverNow, "number");
});
