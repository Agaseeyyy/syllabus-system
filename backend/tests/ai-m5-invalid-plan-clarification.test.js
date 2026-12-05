"use strict";

// §78/M5 — INVALID_PLAN used to be a dead end: a failed job with no proposal,
// no clarification and no next step. It is now a prompt-only terminal
// clarification with a neutral, actionable message. AMBIGUOUS_TARGET and
// UNSUPPORTED_OPERATION behavior is unchanged; raw model prose is never exposed.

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
const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
const { AppError } = require("../src/shared/utils/AppError");
const { failure, invalidPlanPrompt, resolveOperationScopes } = require("../src/modules/ai/generation/operation-planner");

const definition = { name: "renamed", label: "Any heading", semantic: { id: "section-uuid", role: "generic", confirmed: true } };
const structure = { variables: [definition], loops: [] };
const currentContents = { renamed: "<p>Original text.</p>" };

function planFor(target) {
  return { kind: "replace_text", targetId: target.id, selectionIds: [], anchorId: null,
    position: "end", findText: "Original text.", mark: null, listType: null, count: 1,
    instruction: "Rewrite the sentence." };
}
function planResponse(target) {
  return { outcome: "plan", message: null,
    citationRequest: require("../src/modules/ai/references/citation-policy").defaultCitationRequest(),
    operations: [planFor(target)] };
}

test("INVALID_PLAN is an actionable prompt-only clarification; other reason codes are unchanged", () => {
  const invalid = failure("anything", "INVALID_PLAN", { internalEvent: "plan_validation" });
  assert.equal(invalid.status, 422);
  assert.equal(invalid.reasonCode, "INVALID_PLAN");
  assert.equal(invalid.requiresClarification, true);
  assert.equal(invalid.internalEvent, "plan_validation");
  // Prompt-only by design: no new structured kind reaches the client.
  assert.equal(invalid.clarificationKind, undefined);
  assert.equal(invalid.clarificationAction, undefined);

  const ambiguous = failure("which one?", "AMBIGUOUS_TARGET");
  assert.equal(ambiguous.requiresClarification, true);
  assert.equal(ambiguous.internalEvent, undefined);
  const unsupported = failure("not supported", "UNSUPPORTED_OPERATION");
  assert.equal(unsupported.requiresClarification, false);
  const constraint = failure("conflict", "CONSTRAINT_VIOLATION");
  assert.equal(constraint.requiresClarification, false);
});

test("the INVALID_PLAN prompt names the frozen sections and never contains model prose", () => {
  const prompt = invalidPlanPrompt(["course_outcomes", "learning_plan"]);
  assert.match(prompt, /course_outcomes/);
  assert.match(prompt, /learning_plan/);
  assert.match(prompt, /Try one section at a time, or rephrase the instruction\./);
  assert.match(prompt, /No content changed/);
  assert.doesNotMatch(prompt, /Approved|as an AI|I think/i, "raw reviewer output is suppressed");
});

test("a reviewer format lapse surfaces INVALID_PLAN with a clarification and a distinct internal event", async () => {
  const document = buildOperationDocument({ contents: currentContents, structure, keys: ["renamed"] });
  const target = [...document.targets.values()].find(candidate => candidate.kind === "block");
  let calls = 0;
  await assert.rejects(resolveOperationScopes({ instruction: "Improve the paragraph.", keys: ["renamed"],
    currentContents, structure, callModel: async () => {
      calls++;
      if (calls === 1) return planResponse(target);
      // Two non-JSON reviewer responses: the strict shape never parses.
      return "Approved. The plan is correct, but here is a long chain of reasoning...";
    },
  }), error => {
    assert.equal(error.reasonCode, "INVALID_PLAN");
    assert.equal(error.requiresClarification, true);
    assert.equal(error.internalEvent, "plan_review_format");
    assert.equal(error.message, invalidPlanPrompt(["renamed"]));
    assert.doesNotMatch(error.message, /Approved|chain of reasoning/);
    return true;
  });
  assert.equal(calls, 3, "planner call + reviewer call + one retry");
});

test("a persistent plan-validation failure surfaces INVALID_PLAN with the plan_validation event", async () => {
  const document = buildOperationDocument({ contents: currentContents, structure, keys: ["renamed"] });
  const target = [...document.targets.values()].find(candidate => candidate.kind === "block");
  let calls = 0;
  await assert.rejects(resolveOperationScopes({ instruction: "Improve the paragraph.", keys: ["renamed"],
    currentContents, structure, callModel: async () => {
      calls++;
      const response = planResponse(target);
      response.operations[0].targetId = "not-a-real-target";
      return response;
    },
  }), error => {
    assert.equal(error.reasonCode, "INVALID_PLAN");
    assert.equal(error.requiresClarification, true);
    assert.equal(error.internalEvent, "plan_validation");
    return true;
  });
  assert.equal(calls, 2, "both attempts were made before the actionable dead-end fix");
});

function stub(path, exports) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
}
async function startAndFail(rejection) {
  stub("../src/modules/ai/ai.service", { generateSyllabusSuggestion: () => Promise.reject(rejection) });
  for (const path of ["../src/modules/ai/ai.controller", "../src/modules/ai/jobStore"]) delete require.cache[require.resolve(path)];
  const controller = require("../src/modules/ai/ai.controller");
  const store = require("../src/modules/ai/jobStore");
  const startRes = { status() { return this; }, json(body) { this.body = body; } };
  await controller.generateSyllabusSuggestion({ body: { courseId: "course", instruction: "Improve outcomes and plan" }, user: { id: "instructor" } }, startRes, (error) => { throw error; });
  const job = store.getJob(startRes.body.jobId);
  for (let i = 0; i < 20 && job.status !== "failed"; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(job.status, "failed");
  const pollRes = { status() { return this; }, json(body) { this.body = body; } };
  await controller.getSyllabusSuggestionJob({ params: { jobId: job.id } }, pollRes, (error) => { throw error; });
  return pollRes.body;
}

test("an INVALID_PLAN failure carries an actionable clarificationPrompt into the terminal poll", async () => {
  const rejection = failure(invalidPlanPrompt(["course_outcomes", "learning_plan"]), "INVALID_PLAN", { internalEvent: "plan_review_format" });
  const view = await startAndFail(rejection);
  assert.equal(view.reasonCode, "INVALID_PLAN");
  assert.equal(view.requiresClarification, true);
  assert.equal(view.clarificationPrompt, rejection.message);
  // Prompt-only path: no new card/kind is required for the UI to show the ask.
  assert.equal(view.clarificationKind, null);
  assert.equal(view.clarificationAction, null);
  assert.ok(new AppError(view.clarificationPrompt, 422) instanceof Error);
});
