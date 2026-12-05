"use strict";

// handoff §50 — PROMPT-ONLY (terminal-level) clarification descriptor.
// Verifies that the structured descriptor attached to the AppError at the two
// pre-proposal conflict guards survives the controller failure path and
// jobStore.publicView into the terminal poll JSON, while the Clarification card
// schema (the OTHER, proposal-based class) stays at its three options.

const test = require("node:test");
const assert = require("node:assert/strict");

// Quota/usage is exercised in ai-daily-quota.test.js; keep it inert here.
{
  const resolved = require.resolve("../src/modules/ai/quota");
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports: {
    admitGeneration: async () => ({ allowed: true, reserved: false, usageId: "usage-test" }),
    admissionError: () => null,
    attachUsageJob: async () => {},
    startUsage: async () => ({ id: "usage-test" }),
    finishUsage: async () => {},
    releaseQuota: async () => {},
  } };
}

const { AppError } = require("../src/shared/utils/AppError");

function stub(path, exports) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
}

async function freshController(rejection) {
  stub("../src/modules/ai/ai.service", {
    generateSyllabusSuggestion: () => Promise.reject(rejection),
  });
  for (const path of ["../src/modules/ai/ai.controller", "../src/modules/ai/jobStore"]) {
    delete require.cache[require.resolve(path)];
  }
  return {
    controller: require("../src/modules/ai/ai.controller"),
    store: require("../src/modules/ai/jobStore"),
  };
}

async function startAndFail(controller, store, body) {
  const startRes = { status() { return this; }, json(b) { this.body = b; } };
  await controller.generateSyllabusSuggestion({ body, user: { id: "instructor" } }, startRes, (e) => { throw e; });
  const job = store.getJob(startRes.body.jobId);
  // runJob's promise .catch() settles asynchronously; wait for the terminal state.
  for (let i = 0; i < 20 && job.status !== "failed"; i++) await new Promise((r) => setImmediate(r));
  assert.equal(job.status, "failed");
  const pollRes = { status() { return this; }, json(b) { this.body = b; } };
  await controller.getSyllabusSuggestionJob({ params: { jobId: job.id } }, pollRes, (e) => { throw e; });
  return pollRes.body;
}

test("full_mode_conflict descriptor survives the controller + jobStore failure path into the terminal poll JSON", async () => {
  const rejection = new AppError("The instruction reads as a suggested_additional_references-only change, but you chose a full-syllabus regeneration.", 422);
  rejection.requiresClarification = true;
  rejection.clarificationKind = "full_mode_conflict";
  rejection.clarificationAction = {
    type: "full_mode_conflict",
    routedKeys: ["suggested_additional_references"],
    instruction: "Add the selected books to Suggested Additional References.",
  };
  const { controller, store } = await freshController(rejection);
  const view = await startAndFail(controller, store, { courseId: "course", mode: "full", instruction: rejection.message });
  assert.equal(view.requiresClarification, true);
  assert.equal(view.clarificationPrompt, rejection.message);
  assert.equal(view.clarificationKind, "full_mode_conflict");
  assert.deepEqual(view.clarificationAction, {
    type: "full_mode_conflict",
    routedKeys: ["suggested_additional_references"],
    instruction: "Add the selected books to Suggested Additional References.",
  });
});

test("scope_conflict descriptor survives the controller + jobStore failure path into the terminal poll JSON", async () => {
  const rejection = new AppError("The request targets course_outcomes, but the current selection is notes.", 422);
  rejection.requiresClarification = true;
  rejection.clarificationKind = "scope_conflict";
  rejection.clarificationAction = {
    type: "scope_conflict",
    requestedKeys: ["course_outcomes"],
    currentSelection: ["notes"],
  };
  const { controller, store } = await freshController(rejection);
  const view = await startAndFail(controller, store, { courseId: "course", mode: "segment", instruction: rejection.message });
  assert.equal(view.requiresClarification, true);
  assert.equal(view.clarificationKind, "scope_conflict");
  assert.deepEqual(view.clarificationAction, {
    type: "scope_conflict",
    requestedKeys: ["course_outcomes"],
    currentSelection: ["notes"],
  });
});

test("an ordinary failure has no clarification descriptor — extra fields are backward-compatible", async () => {
  const rejection = new AppError("Generation failed for an unrelated reason.", 500);
  rejection.reasonCode = "GENERATION_FAILED";
  const { controller, store } = await freshController(rejection);
  const view = await startAndFail(controller, store, { courseId: "course", instruction: "Revise the draft" });
  assert.equal(view.requiresClarification, false);
  assert.equal(view.clarificationPrompt, null);
  assert.equal(view.clarificationKind, null);
  assert.equal(view.clarificationAction, null);
});

test("the proposal-based Clarification card schema is untouched — three options only", () => {
  const { ClarificationOptionSchema } = require("@syllabus-system/shared");
  assert.deepEqual(ClarificationOptionSchema.options, ["exclude", "move_to_additional", "include_anyway"]);
  assert.equal(ClarificationOptionSchema.options.length, 3);
});
