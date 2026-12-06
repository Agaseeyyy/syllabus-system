"use strict";

// Import-job timing view. Run: node --test tests/syllabus-import-job-timing.test.js
// The real import service is replaced so the test observes the job lifecycle
// without Prisma, DOCX parsing, or an LLM call.

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const jobsPath = require.resolve("../src/modules/syllabus/services/syllabus-import-jobs.js");
const servicePath = require.resolve("../src/modules/syllabus/services/syllabus-import.service.js");
const { IMPORT_STEPS, importProgressAt } = require("../src/modules/syllabus/import/import-progress");

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test("import jobs expose per-step timing and finish the open step", async () => {
  const originalService = require.cache[servicePath];
  const serviceModule = new Module(servicePath);
  serviceModule.filename = servicePath;
  serviceModule.loaded = true;
  serviceModule.exports = {
    importAndCreateDraft: async ({ onProgress }) => {
      for (const step of IMPORT_STEPS) {
        onProgress(importProgressAt(step));
        await delay(2);
      }
      return { id: "syllabus-1" };
    },
  };
  require.cache[servicePath] = serviceModule;
  delete require.cache[jobsPath];

  try {
    const { startImportJob, getImportJob } = require(jobsPath);
    const started = startImportJob({
      file: { originalname: "fixture.docx" },
      body: {},
      user: { id: "user-1" },
    });

    assert.equal(started.status, "pending");
    assert.equal(started.timing.startedAt, null);
    assert.deepEqual(started.timing.steps, []);

    let job = null;
    for (let attempt = 0; attempt < 100; attempt++) {
      await delay(2);
      job = getImportJob(started.jobId, { id: "user-1" });
      if (job.status === "done") break;
    }

    assert.equal(job?.status, "done");
    assert.ok(job.timing.startedAt >= job.timing.createdAt);
    assert.equal(job.timing.steps[0].startedAt, job.timing.startedAt);
    assert.deepEqual(
      job.timing.steps.map((step) => step.name),
      IMPORT_STEPS,
    );
    for (const step of job.timing.steps) {
      assert.equal(typeof step.startedAt, "number");
      assert.equal(typeof step.endedAt, "number");
      assert.ok(step.ms >= 0);
    }
    assert.equal(typeof job.timing.createdAt, "number");
    assert.equal(typeof job.timing.updatedAt, "number");
    assert.equal(typeof job.timing.serverNow, "number");
  } finally {
    delete require.cache[jobsPath];
    if (originalService) require.cache[servicePath] = originalService;
    else delete require.cache[servicePath];
  }
});
