"use strict";

// §80 — two live-instability fixes:
//  M8: "Regenerate the Learning Plan." must deterministically route to the bulk
//      REGENERATE engine (one section), never to a 44-op bounded REFINE.
//  M7: INVALID_PLAN planning must be wall-bounded (2 attempts, per-call and
//      phase timeouts) and still surface §78's actionable clarification.

const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveRequestStrategy } = require("../src/modules/ai/generation/request-strategy");
const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
const { resolveOperationScopes, invalidPlanPrompt, PLANNER_MAX_ATTEMPTS, PLANNER_CALL_TIMEOUT_MS, PLANNER_PHASE_BUDGET_MS } = require("../src/modules/ai/generation/operation-planner");
const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");

const structure = {
  sectionOrder: ["course_outcomes", "learning_plan", "references"],
  variables: [],
  loops: [
    {
      name: "course_outcomes", label: "III. COURSE OUTCOMES", aiConfig: { enabled: true },
      semantic: { confirmed: true, role: "course_outcomes" },
      fields: [{ name: "outcome", binding: "course_outcome", semantic: { role: "course_outcome" } }],
    },
    {
      name: "learning_plan", label: "V. LEARNING PLAN", aiConfig: { enabled: true },
      semantic: { confirmed: true, role: "learning_plan" },
      fields: [
        { name: "week", binding: "week_range", semantic: { role: "week_range" } },
        { name: "topic", binding: "learning_content", semantic: { role: "learning_content" } },
      ],
    },
    {
      name: "references", label: "VI. SUGGESTED ADDITIONAL REFERENCES", aiConfig: { enabled: true },
      semantic: { confirmed: true, role: "references" }, resourceContent: "references",
      fields: [{ name: "citation", binding: "references", semantic: { role: "references" } }],
    },
  ],
};
const currentContents = {
  course_outcomes: [{ outcome: "CO1. Explain networking fundamentals." }],
  learning_plan: [{ week: "Week 1", topic: "Course orientation" }, { week: "Weeks 2-3", topic: "Networking overview" }],
  references: [{ citation: "Kurose, J. (2021). Computer Networking." }],
};
const course = { title: "Networking 2", courseCode: "IT 316" };

function strategy(overrides = {}) {
  return {
    coverage: "targets", wholeDocumentEvidence: null, targets: [], namedEntities: [], excludedKeys: [],
    unresolvedTargets: [], action: "edit", requestedTermWeeks: null, referenceActions: [],
    referenceSourcePolicy: "catalog_verified", existingContentPolicy: "preserve_existing",
    fillMissingRequested: false, fillMissingScope: "targets", preserveExplicit: false,
    confidence: 0.9, ...overrides,
  };
}
function verification(overrides = {}) {
  return { approved: true, coverage: "targets", wholeDocumentEvidence: null, targetKeys: [],
    excludedKeys: [], action: "edit", confidence: 0.9, reason: "", ...overrides };
}
async function resolve({ instruction, mode = "segment", includeKeys, strategyResponse, verifierResponse }) {
  const calls = [];
  const callModel = async args => {
    calls.push(args);
    if (strategyResponse instanceof Error) throw strategyResponse;
    return String(args.systemPrompt).includes("Independently verify") ? (verifierResponse ?? verification()) : strategyResponse;
  };
  const result = await resolveRequestStrategy({ instruction, mode, targetSection: undefined,
    includeKeys, currentContents, structure, course, callModel, llmModel: {} });
  return { result, calls };
}

// ---------------------------------------------------------------- M8 route

test("M8: exact 'Regenerate the Learning Plan.' always routes REGENERATE to learning_plan", async () => {
  // The outlier shape: classifier read the section-level rewrite as a bounded
  // edit. The deterministic rule must override it on every call path.
  const raw = strategy({ targets: [{ phrase: "the Learning Plan", keys: ["learning_plan"], fieldKeys: [] }] });
  const { result } = await resolve({ instruction: "Regenerate the Learning Plan.",
    includeKeys: ["learning_plan"], strategyResponse: raw });
  assert.equal(result.strategy, "regenerate_sections");
  assert.deepEqual(result.sectionKeys, ["learning_plan"]);
  assert.deepEqual(result.scopeKeys, []);
  assert.equal(result.action, "rewrite_sections");
  assert.equal(result.effectiveBinding.basis, "named_section");
});

test("M8: the rule survives a low-confidence verifier and the regex fallback", async () => {
  const edits = strategy({ confidence: 0.4, targets: [{ phrase: "The Learning Plan", keys: ["learning_plan"] }] });
  const { result: verified } = await resolve({ instruction: "Regenerate the Learning Plan.",
    includeKeys: ["learning_plan"], strategyResponse: edits,
    verifierResponse: verification({ approved: false, targetKeys: ["learning_plan"], action: "edit", confidence: 0.6 }) });
  assert.equal(verified.strategy, "regenerate_sections", "corrected classification is re-bound");
  assert.deepEqual(verified.sectionKeys, ["learning_plan"]);

  const { result: fallback } = await resolve({ instruction: "Regenerate the Learning Plan.",
    includeKeys: ["learning_plan"], strategyResponse: new Error("classification unavailable") });
  assert.equal(fallback.fallback, true);
  assert.equal(fallback.strategy, "regenerate_sections", "regex fallback applies the same rule");
  assert.deepEqual(fallback.sectionKeys, ["learning_plan"]);
});

test("M8: a negated rewrite verb is not forced to REGENERATE", async () => {
  const { result } = await resolve({ instruction: "Do not regenerate the Learning Plan; refine the topic.",
    includeKeys: ["learning_plan"], strategyResponse: strategy({ targets: [{ phrase: "Learning Plan", keys: ["learning_plan"] }] }) });
  assert.equal(result.strategy, "operations");
});

test("M8: a bounded Week 3 topic edit keeps the operations route and §72 week binding", async () => {
  const { result } = await resolve({ instruction: "reword the topic for week 3",
    includeKeys: ["learning_plan"],
    strategyResponse: strategy({ targets: [{ phrase: "week 3 topic", keys: ["learning_plan"], fieldKeys: ["topic"] }] }) });
  assert.equal(result.strategy, "operations");
  assert.equal(result.effectiveBinding.basis, "week_default");
  assert.ok(result.scopedRowIndices.learning_plan?.length > 0, "named week pins the written row");
});

test("M8: 'regenerate' plus a named week stays bounded (no whole-section override)", async () => {
  const { result } = await resolve({ instruction: "Regenerate Week 3 of the Learning Plan.",
    includeKeys: ["learning_plan"],
    strategyResponse: strategy({ targets: [{ phrase: "Week 3", keys: ["learning_plan"] }] }) });
  assert.ok(result.facts.targetWeeks.length > 0);
  assert.equal(result.strategy, "operations", "bounded field edit outranks the rewrite verb");
});

test("M8: a multi-section regenerate is never half-forced; both keys keep one route", async () => {
  const { result } = await resolve({ instruction: "Regenerate the Learning Plan and Course Outcomes.",
    mode: "full", strategyResponse: strategy({ targets: [
      { phrase: "Learning Plan", keys: ["learning_plan"] },
      { phrase: "Course Outcomes", keys: ["course_outcomes"] },
    ] }) });
  assert.equal(result.strategy, "operations", "explicit multi-section instruction does not force REGENERATE");
  assert.ok(result.scopeKeys.includes("learning_plan"));
  assert.ok(result.scopeKeys.includes("course_outcomes"));
  assert.deepEqual(result.sectionKeys, [], "a single engine owns both keys; no per-key mixed route");
});

// -------------------------------------------------------------- M7 budget

const docDefinition = { name: "renamed", label: "Any heading", semantic: { id: "section-uuid", role: "generic", confirmed: true } };
const docStructure = { variables: [docDefinition], loops: [] };
const docContents = { renamed: "<p>Original text.</p>" };
function planFor(target) {
  return { kind: "replace_text", targetId: target.id, selectionIds: [], anchorId: null,
    position: "end", findText: "Original text.", mark: null, listType: null, count: 1,
    instruction: "Rewrite the sentence." };
}
function planResponse(target) {
  return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(),
    operations: [planFor(target)] };
}
function scopes(callModel, overrides = {}) {
  const document = buildOperationDocument({ contents: docContents, structure: docStructure, keys: ["renamed"] });
  const target = [...document.targets.values()].find(candidate => candidate.kind === "block");
  return { target, run: resolveOperationScopes({ instruction: "Improve the academic tone without changing the meaning.",
    keys: ["renamed"], currentContents: docContents, structure: docStructure, callModel,
    plannerCallTimeoutMs: 500, plannerPhaseBudgetMs: 1500, ...overrides }) };
}

test("M7 budget: 2 attempts, 45s per call, 60s phase cap are the exported contract", () => {
  assert.equal(PLANNER_MAX_ATTEMPTS, 2);
  assert.equal(PLANNER_CALL_TIMEOUT_MS, 45_000);
  assert.equal(PLANNER_PHASE_BUDGET_MS, 60_000);
});

test("M7: a valid plan still succeeds within the budget", async () => {
  let calls = 0;
  const { run } = scopes(async () => {
    calls++;
    const document = buildOperationDocument({ contents: docContents, structure: docStructure, keys: ["renamed"] });
    const target = [...document.targets.values()].find(candidate => candidate.kind === "block");
    return calls === 1 ? planResponse(target) : { approved: true, reason: "valid", message: null };
  });
  const result = await run;
  assert.equal(result.scopes.length, 1);
  assert.equal(result.scopes[0].key, "renamed");
  assert.equal(calls, 2);
});

test("M7: invalid JSON fails fast with the §78 prompt, no retry storm", async () => {
  let calls = 0;
  const { run } = scopes(async () => { calls++; return "{not json"; });
  await assert.rejects(run, error => {
    assert.equal(error.reasonCode, "INVALID_PLAN");
    assert.equal(error.internalEvent, "plan_validation");
    assert.equal(error.requiresClarification, true);
    assert.equal(error.message, invalidPlanPrompt(["renamed"]));
    return true;
  });
  assert.equal(calls, PLANNER_MAX_ATTEMPTS, "at most two planner attempts");
});

test("M7: a hung planner call is bounded and surfaces planner_timeout", async () => {
  const started = Date.now();
  let calls = 0;
  const { run } = scopes(() => { calls++; return new Promise(() => {}); });
  await assert.rejects(run, error => {
    assert.equal(error.reasonCode, "INVALID_PLAN");
    assert.equal(error.internalEvent, "planner_timeout", "distinct from plan_validation");
    assert.equal(error.requiresClarification, true);
    assert.equal(error.message, invalidPlanPrompt(["renamed"]));
    return true;
  });
  assert.ok(calls <= PLANNER_MAX_ATTEMPTS, `no retry storm (calls=${calls})`);
  assert.ok(Date.now() - started < 5000, "wall clock stays inside the injected cap");
});

test("M7: a hung reviewer does not spend the reviewer-retry loop", async () => {
  let calls = 0;
  const { target, run } = scopes(async () => {
    calls++;
    return calls === 1 ? planResponse(target) : new Promise(() => {});
  });
  await assert.rejects(run, error => {
    assert.equal(error.reasonCode, "INVALID_PLAN");
    assert.equal(error.internalEvent, "planner_timeout");
    assert.equal(error.requiresClarification, true);
    assert.doesNotMatch(error.message, /Approved|chain of reasoning/);
    return true;
  });
  assert.ok(calls <= PLANNER_MAX_ATTEMPTS + 1, `at most planner + one reviewer (calls=${calls})`);
});

test("M7: AMBIGUOUS_TARGET behavior is unchanged", async () => {
  let calls = 0;
  const { run } = scopes(async () => {
    calls++;
    return { outcome: "ambiguous", message: "Which one?", citationRequest: defaultCitationRequest(), operations: [] };
  });
  await assert.rejects(run, error => {
    assert.equal(error.reasonCode, "AMBIGUOUS_TARGET");
    assert.equal(error.requiresClarification, true);
    assert.equal(error.internalEvent, undefined);
    return true;
  });
  assert.equal(calls, PLANNER_MAX_ATTEMPTS);
});
