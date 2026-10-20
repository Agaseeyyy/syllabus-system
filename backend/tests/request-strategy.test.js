const test = require("node:test");
const assert = require("node:assert/strict");

const {
  resolveRequestStrategy,
  fallbackRequestStrategy,
  extractRequestedTermWeeks,
} = require("../src/modules/ai/generation/request-strategy");

const structure = {
  sectionOrder: ["course_outcomes", "learning_plan", "references", "course_requirements", "grading_system"],
  variables: [],
  loops: [
    {
      name: "course_outcomes",
      label: "III. COURSE OUTCOMES",
      aiConfig: { enabled: true },
      semantic: { confirmed: true, role: "course_outcomes" },
      fields: [{ name: "outcome", binding: "course_outcome", semantic: { role: "course_outcome" } }],
    },
    {
      name: "learning_plan",
      label: "V. LEARNING PLAN",
      aiConfig: { enabled: true },
      semantic: { confirmed: true, role: "learning_plan" },
      fields: [
        { name: "week", binding: "week_range", semantic: { role: "week_range" } },
        { name: "topic", binding: "learning_content", semantic: { role: "learning_content" } },
      ],
    },
    {
      name: "references",
      label: "VI. SUGGESTED ADDITIONAL REFERENCES",
      aiConfig: { enabled: true },
      semantic: { confirmed: true, role: "references" },
      resourceContent: "references",
      fields: [{ name: "citation", binding: "references", semantic: { role: "references" } }],
    },
    {
      name: "course_requirements",
      label: "VII. COURSE REQUIREMENTS",
      aiConfig: { enabled: true },
      semantic: { confirmed: true, role: "course_requirements" },
      fields: [
        { name: "timeframe", binding: "requirement_timeframe", semantic: { role: "requirement_timeframe" } },
        { name: "tasks", binding: "requirement_tasks", semantic: { role: "requirement_tasks" } },
      ],
    },
    {
      name: "grading_system",
      label: "VIII. GRADING SYSTEM",
      aiConfig: { enabled: true },
      semantic: { confirmed: true, role: "grading_system" },
      fields: [
        { name: "category", binding: "grading_category", semantic: { role: "grading_category" } },
        { name: "percentage", binding: "grading_percentage", semantic: { role: "grading_percentage" } },
      ],
    },
  ],
};

const currentContents = {
  course_outcomes: [{ outcome: "CO1. Explain networking fundamentals." }],
  learning_plan: [{ week: "Weeks 1-2", topic: "Networking overview" }],
  references: [{ citation: "Kurose, J. (2021). Computer Networking." }],
  course_requirements: [{ timeframe: "Weeks 1-2", tasks: "" }],
  grading_system: [
    { category: "Exams", percentage: "60%" },
    { category: "Projects", percentage: "" },
  ],
};

const course = { title: "Networking 2", courseCode: "IT 316" };

function strategy(overrides = {}) {
  return {
    coverage: "targets",
    wholeDocumentEvidence: null,
    targets: [],
    excludedKeys: [],
    unresolvedTargets: [],
    action: "edit",
    requestedTermWeeks: null,
    referenceAction: "none",
    referenceSourcePolicy: "catalog_verified",
    existingContentPolicy: "preserve_existing",
    fillMissingRequested: false,
    confidence: 0.9,
    ...overrides,
  };
}

function verification(overrides = {}) {
  return {
    approved: true,
    coverage: "targets",
    wholeDocumentEvidence: null,
    targetKeys: [],
    excludedKeys: [],
    action: "edit",
    confidence: 0.9,
    reason: "",
    ...overrides,
  };
}

function mockModel(strategyResponse, verifierResponse = verification()) {
  const calls = [];
  return {
    calls,
    callModel: async args => {
      calls.push(args);
      return String(args.systemPrompt).includes("Independently verify")
        ? verifierResponse
        : strategyResponse;
    },
  };
}

async function resolve({
  instruction,
  mode = "full",
  includeKeys,
  strategyResponse,
  verifierResponse,
  structure: structureOverride,
  currentContents: contentsOverride,
}) {
  const { calls, callModel } = mockModel(strategyResponse, verifierResponse);
  const result = await resolveRequestStrategy({
    instruction,
    mode,
    targetSection: undefined,
    includeKeys,
    currentContents: contentsOverride ?? currentContents,
    structure: structureOverride ?? structure,
    course,
    callModel,
    llmModel: {},
  });
  return { result, calls };
}

test("bounded refine in full mode stays scoped to the named section", async () => {
  const { result, calls } = await resolve({
    instruction: "refine existing COs",
    strategyResponse: strategy({
      targets: [{ phrase: "COs", keys: ["course_outcomes"] }],
    }),
  });

  assert.equal(result.strategy, "operations");
  assert.deepEqual(result.scopeKeys, ["course_outcomes"]);
  assert.equal(result.coverage, "targets");
  assert.equal(calls.length, 1);
});

test("a request for all course outcomes stays a bounded target", async () => {
  const { result } = await resolve({
    instruction: "update all course outcomes",
    strategyResponse: strategy({
      targets: [{ phrase: "all course outcomes", keys: ["course_outcomes"] }],
    }),
  });

  assert.equal(result.strategy, "operations");
  assert.deepEqual(result.scopeKeys, ["course_outcomes"]);
  assert.equal(result.coverage, "targets");
});

test("explicit complete-syllabus refine stays full despite fill-only flags", async () => {
  const instruction = "Refine the complete syllabus. Preserve existing content and topics, improve clarity and alignment, and fill only missing fields.";
  const { result, calls } = await resolve({
    instruction,
    strategyResponse: strategy({
      coverage: "targets",
      fillMissingRequested: true,
      existingContentPolicy: "preserve_existing",
    }),
    verifierResponse: verification({
      coverage: "whole",
      wholeDocumentEvidence: "complete syllabus",
      action: "regenerate_full",
    }),
  });

  assert.equal(result.strategy, "regenerate_full");
  assert.deepEqual(result.sectionKeys, []);
  assert.equal(result.coverage, "whole");
  assert.equal(calls.length, 2);
});

test("a hallucinated whole-document scope without evidence is downgraded", async () => {
  const { result, calls } = await resolve({
    instruction: "refine existing COs",
    strategyResponse: strategy({
      coverage: "whole",
      wholeDocumentEvidence: null,
      targets: [{ phrase: "COs", keys: ["course_outcomes"] }],
    }),
    verifierResponse: verification({
      targetKeys: ["course_outcomes"],
    }),
  });

  assert.equal(result.strategy, "operations");
  assert.deepEqual(result.scopeKeys, ["course_outcomes"]);
  assert.equal(result.coverage, "targets");
  assert.equal(calls.length, 2);
});

test("a scoped fill request does not widen to unrelated sections", async () => {
  const { result } = await resolve({
    instruction: "refine COs and fill missing fields",
    strategyResponse: strategy({
      targets: [{ phrase: "COs", keys: ["course_outcomes"] }],
      fillMissingRequested: true,
      existingContentPolicy: "preserve_existing",
    }),
  });

  assert.deepEqual(result.scopeKeys, ["course_outcomes"]);
  assert.equal(result.sectionKeys.includes("course_requirements"), false);
  assert.equal(result.sectionKeys.includes("grading_system"), false);
});

test("a document-wide fill request targets sections with missing content", async () => {
  const { result } = await resolve({
    instruction: "fill all missing fields",
    strategyResponse: strategy({
      targets: [],
      fillMissingRequested: true,
      existingContentPolicy: "preserve_existing",
    }),
  });

  assert.equal(result.strategy, "regenerate_sections");
  assert.ok(result.sectionKeys.includes("course_requirements"));
  assert.ok(result.sectionKeys.includes("grading_system"));
  assert.ok(result.fillMissingKeys.includes("course_requirements"));
  assert.ok(result.fillMissingKeys.includes("grading_system"));
});

test("a week-count change regenerates the schedule-bearing sections", async () => {
  const { result, calls } = await resolve({
    instruction: "adjust the number of weeks to 19",
    strategyResponse: strategy({
      targets: [],
      action: "structural",
      requestedTermWeeks: 19,
    }),
  });

  assert.equal(result.strategy, "regenerate_sections");
  assert.equal(result.requestedTermWeeks, 19);
  assert.ok(result.sectionKeys.includes("learning_plan"));
  assert.ok(result.sectionKeys.includes("course_requirements"));
  assert.equal(calls.length, 1);
});

test("reference refresh honors no-online and fills missing fields", async () => {
  const { result } = await resolve({
    instruction: "make the references up to date, do not use online references for now, and fill other empty fields",
    strategyResponse: strategy({
      targets: [{ phrase: "references", keys: ["references"] }],
      referenceAction: "none",
      referenceSourcePolicy: "web_required",
      fillMissingRequested: false,
      existingContentPolicy: "preserve_existing",
    }),
  });

  assert.equal(result.strategy, "regenerate_sections");
  assert.equal(result.referenceAction, "refresh");
  assert.equal(result.referenceSourcePolicy, "catalog_only");
  assert.ok(result.sectionKeys.includes("references"));
  assert.ok(result.sectionKeys.includes("course_requirements"));
  assert.ok(result.sectionKeys.includes("grading_system"));
  assert.ok(result.fillMissingKeys.includes("course_requirements"));
  assert.ok(result.fillMissingKeys.includes("grading_system"));
});

test("combined grading criteria missing descriptions are regenerated in a fill request", async () => {
  const gradingStructure = {
    variables: [],
    loops: [
      {
        name: "references",
        label: "VI. REFERENCES",
        aiConfig: { enabled: true },
        semantic: { confirmed: true, role: "references" },
        resourceContent: "references",
        fields: [{ name: "citation", binding: "references", semantic: { role: "references" } }],
      },
      {
        name: "grading_system",
        label: "VIII. GRADING SYSTEM",
        aiConfig: { enabled: true },
        semantic: { confirmed: true, role: "grading_system" },
        binding: "grading_system",
        fields: [
          { name: "criteria", binding: "grading_criteria", semantic: { role: "grading_criteria" } },
          { name: "percentage", binding: "grading_percentage", semantic: { role: "grading_percentage" }, valueSource: "grading" },
        ],
        exampleRows: [
          { criteria: "Class Standing (Deliverables, Participation, Attendance)", percentage: "40%" },
          { criteria: "TOTAL", percentage: "100%" },
        ],
      },
    ],
  };
  const gradingContents = {
    references: [{ citation: "Kurose, J. (2021). Computer Networking." }],
    grading_system: [
      { criteria: "<p><strong>Class Standing</strong></p>", percentage: "40%" },
      { criteria: "<p><strong>TOTAL</strong></p>", percentage: "100%" },
    ],
  };

  const { result } = await resolve({
    instruction: "make the references up to date, do not use online references, and fill other empty fields and update the necessary fields",
    strategyResponse: strategy({
      targets: [{ phrase: "references", keys: ["references"] }],
      referenceSourcePolicy: "web_required",
    }),
    structure: gradingStructure,
    currentContents: gradingContents,
  });

  assert.equal(result.strategy, "regenerate_sections");
  assert.ok(result.sectionKeys.includes("grading_system"));
  assert.ok(result.regenerateKeys.includes("grading_system"));
  assert.ok(result.partialContentKeys.includes("grading_system"));
  assert.equal(result.fillMissingKeys.includes("grading_system"), false);
});

test("an explicit selection cannot be widened by the model", async () => {
  const { result } = await resolve({
    instruction: "refine the references",
    mode: "segment",
    includeKeys: ["course_outcomes"],
    strategyResponse: strategy({
      targets: [{ phrase: "references", keys: ["references"] }],
    }),
  });

  assert.equal(result.requiresClarification, true);
  assert.match(result.clarificationPrompt, /current selection/i);
});

test("an unresolved target asks for clarification instead of widening", async () => {
  const { result } = await resolve({
    instruction: "update the schedule thing",
    strategyResponse: strategy({
      targets: [],
      unresolvedTargets: ["the schedule thing"],
      confidence: 0.4,
    }),
  });

  assert.equal(result.requiresClarification, true);
  assert.match(result.clarificationPrompt, /could not map/i);
});

test("the verifier corrects an ambiguous cross-syllabus phrase to a bounded target", async () => {
  const { result } = await resolve({
    instruction: "Refine existing COs across the syllabus.",
    strategyResponse: strategy({
      coverage: "whole",
      wholeDocumentEvidence: "across the syllabus",
      targets: [{ phrase: "COs", keys: ["course_outcomes"] }],
    }),
    verifierResponse: verification({
      approved: false,
      coverage: "targets",
      targetKeys: ["course_outcomes"],
      action: "edit",
    }),
  });

  assert.equal(result.strategy, "operations");
  assert.deepEqual(result.scopeKeys, ["course_outcomes"]);
  assert.equal(result.verified, false);
});

test("fallback only preserves explicit whole-document requests", () => {
  const full = fallbackRequestStrategy({
    instruction: "Complete the syllabus and adjust the number of weeks to 19.",
    mode: "full",
  });
  assert.equal(full.strategy, "regenerate_full");
  assert.equal(full.requestedTermWeeks, 19);

  assert.equal(fallbackRequestStrategy({ instruction: "refine existing COs", mode: "full" }), null);
  assert.equal(fallbackRequestStrategy({ instruction: "Complete the syllabus except grading.", mode: "full" }), null);
  assert.equal(fallbackRequestStrategy({ instruction: "Complete the syllabus.", mode: "segment" }), null);
});

test("term-week extraction ignores week ranges and academic years", () => {
  assert.equal(extractRequestedTermWeeks("adjust the number of weeks to 19"), 19);
  assert.equal(extractRequestedTermWeeks("make it a 19-week term"), 19);
  assert.equal(extractRequestedTermWeeks("weeks 17 - 18 cover networking"), null);
  assert.equal(extractRequestedTermWeeks("academic year 2026-2027"), null);
});
