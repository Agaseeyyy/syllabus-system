"use strict";

// Process-local import job contract: start returns immediately with real
// progress, the owner can poll it to completion, and other users cannot read
// it. The import service is stubbed so this test covers the job lifecycle
// without DOCX parsing or database writes.
// Run: node --test tests/syllabus-import-jobs.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const servicePath = path.resolve(__dirname, "..", "src", "modules", "syllabus", "services", "syllabus-import.service.js");
const jobsPath = path.resolve(__dirname, "..", "src", "modules", "syllabus", "services", "syllabus-import-jobs.js");

function loadJobs(importAndCreateDraft) {
  require.cache[servicePath] = {
    id: servicePath,
    filename: servicePath,
    loaded: true,
    exports: { importAndCreateDraft },
  };
  delete require.cache[jobsPath];
  return require(jobsPath);
}

async function waitFor(jobs, jobId, user) {
  let view;
  for (let attempt = 0; attempt < 100; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
    view = jobs.getImportJob(jobId, user);
    if (view.status === "done" || view.status === "failed") return view;
  }
  throw new Error("job did not finish");
}

test("import job starts immediately, reports progress, and returns the result to its owner", async () => {
  const jobs = loadJobs(async ({ onProgress }) => {
    onProgress({
      steps: ["Validating document", "Extracting sections and tables"],
      done: ["Validating document"],
      current: "Extracting sections and tables",
      total: 2,
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    return { id: "syllabus-1" };
  });

  const user = { id: "user-1" };
  const started = jobs.startImportJob({
    file: { originalname: "syllabus.docx", buffer: Buffer.from("fake") },
    body: {},
    user,
  });

  assert.equal(started.status, "pending");
  assert.equal(started.progress.current, "Validating document");

  const view = await waitFor(jobs, started.jobId, user);
  assert.equal(view.status, "done");
  assert.deepEqual(view.result, { ok: true, resources: { id: "syllabus-1" } });

  const progress = jobs.getImportJob(started.jobId, user).progress;
  assert.equal(progress.current, "Extracting sections and tables");
  assert.throws(
    () => jobs.getImportJob(started.jobId, { id: "other-user" }),
    (error) => error.status === 404,
  );
});

test("import job preserves an exposed mapping error", async () => {
  const jobs = loadJobs(async () => {
    const error = new Error("This template is too large to map in one pass. Trim its fields or split the import.");
    error.status = 502;
    error.expose = true;
    throw error;
  });

  const user = { id: "user-2" };
  const started = jobs.startImportJob({
    file: { originalname: "syllabus.docx", buffer: Buffer.from("fake") },
    body: {},
    user,
  });
  const view = await waitFor(jobs, started.jobId, user);
  assert.equal(view.status, "failed");
  assert.equal(view.error, "This template is too large to map in one pass. Trim its fields or split the import.");
});
