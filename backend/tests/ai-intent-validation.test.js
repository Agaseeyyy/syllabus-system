const test = require("node:test");
const assert = require("node:assert/strict");
const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");

const definition = { name: "renamed", label: "Any heading", semantic: { id: "section-uuid", role: "generic", confirmed: true } };
const structure = { variables: [definition], loops: [] };
const currentContents = { renamed: "<p>References.</p>" };

function setupPlan(countMode) {
  const document = buildOperationDocument({ contents: currentContents, structure, keys: ["renamed"] });
  const plan = { kind: "replace_text", targetId: document.sections[0].id, selectionIds: [], anchorId: null, position: "end", findText: "References.", mark: null, listType: null, count: 1, instruction: "Requested edit" };
  return {
    outcome: "plan",
    message: null,
    citationRequest: { ...defaultCitationRequest(), countMode, requestedCount: countMode === null ? null : 1 },
    operations: [plan],
  };
}

async function runPlanner(instruction, responses, { onWarning } = {}) {
  const { resolveOperationScopes } = require("../src/modules/ai/generation/operation-planner");
  let call = 0;
  const feedbacks = [];
  const originalWarn = console.warn;
  if (onWarning) console.warn = (...args) => onWarning(args.join(" "));
  try {
    const result = await resolveOperationScopes({
      instruction, keys: ["renamed"], currentContents, structure,
      callModel: async args => {
        const prompt = JSON.parse(args.syllabusPrompt);
        if (prompt.feedback) feedbacks.push(prompt.feedback);
        const response = responses[call++];
        return typeof response === "function" ? response(prompt) : response;
      },
    });
    return { result, calls: call, feedbacks };
  } finally {
    console.warn = originalWarn;
  }
}

const APPROVE = { approved: true, reason: "valid", message: null };

test("an English add instruction against a remove-direction countMode re-asks once, names the disagreement, then accepts", async () => {
  const { calls, feedbacks, result } = await runPlanner(
    "Add the selected books to Weeks 5-6 of the Learning Plan.",
    [setupPlan("remove"), setupPlan("add"), APPROVE],
  );
  assert.equal(calls, 3, "planner call + one re-ask + reviewer call");
  assert.equal(feedbacks.length, 1);
  assert.match(feedbacks[0].requirement, /"add"/);
  assert.match(feedbacks[0].requirement, /"remove"/);
  assert.match(feedbacks[0].error, /disagrees/);
  assert.equal(result.citationRequest.countMode, "add");
});

test("a Filipino add instruction against a remove-direction countMode re-asks once", async () => {
  const { calls, feedbacks, result } = await runPlanner(
    "Idagdag ang mga napiling libro sa Weeks 5-6",
    [setupPlan("remove"), setupPlan("add"), APPROVE],
  );
  assert.equal(calls, 3);
  assert.equal(feedbacks.length, 1);
  assert.match(feedbacks[0].requirement, /"idagdag"/);
  assert.match(feedbacks[0].requirement, /"remove"/);
  assert.equal(result.citationRequest.countMode, "add");
});

test("a persistent direction disagreement on attempt 1 is accepted with a warning and no throw", async () => {
  const warnings = [];
  const { calls, result } = await runPlanner(
    "Add the selected books to Weeks 5-6 of the Learning Plan.",
    [setupPlan("remove"), setupPlan("remove"), APPROVE],
    { onWarning: message => warnings.push(message) },
  );
  assert.equal(calls, 3);
  assert.equal(result.citationRequest.countMode, null, "attempt-1 accepts by neutralizing the non-schema remove-direction value");
  assert.ok(warnings.some(message => /persistent instruction\/citationRequest direction disagreement/.test(message)), "expected the persistent-disagreement warning");
});

test("an add instruction with a replace-shaped countMode is accepted with no re-ask (C1 false-positive guard)", async () => {
  const { calls, feedbacks, result } = await runPlanner(
    "Add the selected books to Weeks 5-6 of the Learning Plan.",
    [setupPlan("replace"), APPROVE],
  );
  assert.equal(calls, 2, "planner call + reviewer call only — no re-ask");
  assert.equal(feedbacks.length, 0);
  assert.equal(result.citationRequest.countMode, "replace");
});

test("an add instruction with a null/absent countMode is accepted with no re-ask", async () => {
  const { calls, feedbacks } = await runPlanner(
    "Add the selected books to Weeks 5-6 of the Learning Plan.",
    [setupPlan(null), APPROVE],
  );
  assert.equal(calls, 2);
  assert.equal(feedbacks.length, 0);
});

test("a remove instruction against an add-direction countMode re-asks once", async () => {
  const { calls, feedbacks, result } = await runPlanner(
    "Remove the selected books from Weeks 5-6 of the Learning Plan.",
    [setupPlan("add"), setupPlan(null), APPROVE],
  );
  assert.equal(calls, 3);
  assert.equal(feedbacks.length, 1);
  assert.match(feedbacks[0].requirement, /"remove"/);
  assert.match(feedbacks[0].requirement, /"add"/);
  assert.equal(result.citationRequest.countMode, null);
});

test("a no-verb instruction skips the check entirely", async () => {
  const { calls, feedbacks, result } = await runPlanner(
    "Update the references cell accordingly.",
    [setupPlan("replace"), APPROVE],
  );
  assert.equal(calls, 2);
  assert.equal(feedbacks.length, 0, "no intent-validation feedback for an instruction with no direction verb");
  assert.equal(result.citationRequest.countMode, "replace");
});

test("an instruction naming both directions is ambiguous and skips the check", async () => {
  const { calls, feedbacks, result } = await runPlanner(
    "Add the new books and remove the old ones from Weeks 5-6.",
    [setupPlan("replace"), APPROVE],
  );
  assert.equal(calls, 2);
  assert.equal(feedbacks.length, 0);
  assert.equal(result.citationRequest.countMode, "replace");
});
