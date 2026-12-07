const test = require("node:test");
const assert = require("node:assert/strict");

const {
  resolveRequestStrategy,
  fallbackRequestStrategy,
  mergeMissingGeneratedContent,
  extractRequestedTermWeeks,
  extractWeekReferences,
  outOfTermWeekReference,
  strategyOutsideSelection,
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
    namedEntities: [],
    excludedKeys: [],
    unresolvedTargets: [],
    action: "edit",
    requestedTermWeeks: null,
    referenceActions: [],
    referenceSourcePolicy: "catalog_verified",
    existingContentPolicy: "preserve_existing",
    fillMissingRequested: false,
    fillMissingScope: "targets",
    preserveExplicit: false,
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
      // An Error here stands in for a model call that fails or answers with
      // output the strategy schema rejects.
      if (strategyResponse instanceof Error) throw strategyResponse;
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
      coverage: "whole",
      wholeDocumentEvidence: "complete syllabus",
      action: "regenerate_full",
      fillMissingRequested: true,
      fillMissingScope: "document",
      preserveExplicit: true,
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
      fillMissingScope: "document",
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

test("a compound model answer refreshes references, fills blanks, and preserves content", async () => {
  const { result, calls } = await resolve({
    instruction: "make the references up to date, do not use online references for now, and fill other empty fields",
    strategyResponse: strategy({
      targets: [{ phrase: "references", keys: ["references"] }],
      referenceActions: ["refresh"],
      // The model missed the explicit no-online ban; that syntax-level
      // restriction is enforced regardless of the classification.
      referenceSourcePolicy: "web_required",
      fillMissingRequested: true,
      fillMissingScope: "document",
      existingContentPolicy: "preserve_existing",
      preserveExplicit: true,
    }),
  });

  assert.equal(calls.length, 1);
  assert.equal(result.interpretationMode, "model");
  assert.equal(result.strategy, "regenerate_sections");
  assert.equal(result.referenceAction, "refresh");
  assert.equal(result.referenceSourcePolicy, "catalog_only");
  assert.equal(result.preserveExplicit, true);
  assert.ok(result.sectionKeys.includes("references"));
  assert.ok(result.sectionKeys.includes("course_requirements"));
  assert.ok(result.sectionKeys.includes("grading_system"));
  assert.ok(result.fillMissingKeys.includes("course_requirements"));
  assert.ok(result.fillMissingKeys.includes("grading_system"));
  assert.ok(result.regenerateKeys.includes("references"));
});

test("a confident classification is not overridden by the semantic regexes", async () => {
  const { result } = await resolve({
    // Wording a regex used to read as a reference refresh plus a document fill.
    instruction: "update the references section, then list all empty fields in the form",
    strategyResponse: strategy({
      targets: [{ phrase: "references", keys: ["references"] }],
      action: "edit",
    }),
  });

  assert.equal(result.interpretationMode, "model");
  assert.equal(result.referenceAction, "none");
  assert.equal(result.fillMissingRequested, false);
  assert.equal(result.strategy, "operations");
  assert.deepEqual(result.scopeKeys, ["references"]);
});

test("an unconfident classification does not let the rules add a reference action", async () => {
  const { result } = await resolve({
    instruction: "update the references to recent sources and fill the remaining empty fields",
    strategyResponse: strategy({
      targets: [{ phrase: "references", keys: ["references"] }],
      confidence: 0.6,
    }),
    verifierResponse: verification({ targetKeys: ["references"] }),
  });

  assert.equal(result.interpretationMode, "supplement");
  assert.equal(result.referenceAction, "none", "scope can only narrow beside a model");
  assert.equal(result.fillMissingRequested, true);
  assert.equal(result.sectionKeys.includes("references"), false, "an unconfirmed reference action leaves the section out rather than guessing");
});

test("preserveExplicit outranks a model-side rewrite preference", async () => {
  const { result } = await resolve({
    instruction: "refresh the references, fill other empty fields, and do not change existing topics",
    strategyResponse: strategy({
      targets: [{ phrase: "references", keys: ["references"] }],
      referenceActions: ["refresh"],
      fillMissingRequested: true,
      fillMissingScope: "document",
      existingContentPolicy: "rewrite_existing",
      preserveExplicit: true,
    }),
  });

  assert.equal(result.existingContentPolicy, "preserve_existing");
  assert.ok(result.regenerateKeys.includes("references"));
  assert.equal(result.sectionKeys.includes("course_outcomes"), false);
});

test("a failed classification falls back to the rule interpretation", async () => {
  const { result, calls } = await resolve({
    instruction: "Update the references to sources from the last five years. Fill other empty fields. Do not change existing topics.",
    strategyResponse: new Error("model unavailable"),
  });

  assert.equal(calls.length, 1);
  assert.equal(result.fallback, true);
  assert.equal(result.interpretationMode, "regex");
  assert.equal(result.referenceAction, "refresh");
  assert.equal(result.fillMissingRequested, true);
  assert.equal(result.preserveExplicit, true);
  assert.ok(result.regenerateKeys.includes("references"));
  assert.ok(result.fillMissingKeys.includes("course_requirements"));
  assert.equal(result.sectionKeys.includes("course_outcomes"), false);
});

test("a schema-invalid classification falls back to the rule interpretation", async () => {
  const { result } = await resolve({
    instruction: "adjust the number of weeks to 19",
    strategyResponse: strategy({ coverage: "sometimes" }),
  });

  assert.equal(result.fallback, true);
  assert.equal(result.requestedTermWeeks, 19);
  assert.ok(result.sectionKeys.includes("learning_plan"));
});

test("preserveExplicit forces populated-content preservation when results merge", () => {
  const generated = {
    course_outcomes: [{ outcome: "CO1. Rewritten by the model." }],
    course_requirements: [{ timeframe: "Weeks 1-2", tasks: "Report, 10%" }],
  };

  // A fill request paired with an explicit preserve directive: populated cells
  // are kept and only blanks are taken from the generated content.
  const preserved = mergeMissingGeneratedContent({
    generated,
    currentContents,
    structure,
    strategy: {
      preserveExplicit: true,
      fillMissingRequested: true,
      scopeKeys: ["course_outcomes"],
      regenerateKeys: [],
    },
  });
  assert.equal(preserved.course_outcomes[0].outcome, currentContents.course_outcomes[0].outcome);

  const filled = mergeMissingGeneratedContent({
    generated,
    currentContents,
    structure,
    strategy: { fillMissingKeys: ["course_requirements"] },
  });
  assert.equal(filled.course_requirements[0].tasks, "Report, 10%");

  // A bounded edit with no fill request is not merged back, or the preserve
  // directive would silently turn the edit into a no-op.
  const edited = mergeMissingGeneratedContent({
    generated,
    currentContents,
    structure,
    strategy: { preserveExplicit: true, scopeKeys: ["course_outcomes"], regenerateKeys: [] },
  });
  assert.equal(edited.course_outcomes[0].outcome, "CO1. Rewritten by the model.");

  // A section the plan regenerates on purpose is never merged back.
  const refreshed = mergeMissingGeneratedContent({
    generated: { ...generated, references: [{ citation: "Kurose, J. (2024). Computer Networking." }] },
    currentContents,
    structure,
    strategy: {
      preserveExplicit: true,
      fillMissingRequested: true,
      scopeKeys: [],
      sectionKeys: ["references"],
      regenerateKeys: ["references"],
      fillMissingKeys: [],
    },
  });
  assert.equal(refreshed.references[0].citation, "Kurose, J. (2024). Computer Networking.");
});

test("an explicit preserve directive protects populated sections outside the requested scope", () => {
  const merged = mergeMissingGeneratedContent({
    generated: {
      references: [{ citation: "Kurose, J. (2024). Computer Networking." }],
      learning_plan: [{ week: "Weeks 1-2", topic: "Rewritten topic the instructor never asked about" }],
      grading_system: [{ category: "Exams", percentage: "60%" }, { category: "Projects", percentage: "40%" }],
    },
    currentContents,
    structure,
    strategy: {
      preserveExplicit: true,
      fillMissingRequested: true,
      sectionKeys: ["references", "grading_system"],
      regenerateKeys: ["references"],
      fillMissingKeys: ["grading_system"],
    },
  });

  // A citation column inside a mixed table is not the bibliography collection,
  // so refreshing references never rewrites the topics beside it.
  assert.equal(merged.learning_plan[0].topic, "Networking overview");
  assert.equal(merged.grading_system[1].percentage, "40%");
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
      targets: [
        { phrase: "references", keys: ["references"] },
        { phrase: "the necessary fields", keys: ["grading_system"] },
      ],
      referenceActions: ["refresh"],
      referenceSourcePolicy: "web_required",
      fillMissingRequested: true,
      fillMissingScope: "document",
      preserveExplicit: true,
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

test("an explicit empty-cell selection ignores the generated other-sections summary", async () => {
  const selected = [
    "course_outcomes",
    "learning_plan",
    "course_requirements",
    "grading_system",
    "references",
  ];
  const { result } = await resolve({
    instruction: "Fill every empty cell in Course Outcomes, Learning Plan, Course Requirements and 2 other sections without changing existing content.",
    mode: "segment",
    includeKeys: selected,
    currentContents: {
      course_outcomes: [{ outcome: "" }],
      learning_plan: [{ week: "Week 1", topic: "" }],
      course_requirements: [{ timeframe: "", tasks: "" }],
      grading_system: [{ category: "", percentage: "" }],
      references: [{ citation: "" }],
    },
    strategyResponse: strategy({
      coverage: "targets",
      targets: [
        { phrase: "Course Outcomes", keys: ["course_outcomes"] },
        { phrase: "Learning Plan", keys: ["learning_plan"] },
        { phrase: "Course Requirements", keys: ["course_requirements"] },
      ],
      unresolvedTargets: ["2 other sections"],
      fillMissingRequested: true,
    }),
  });

  assert.equal(result.requiresClarification ?? false, false);
  assert.equal(result.coverage, "selection");
  const touched = new Set([
    ...(result.sectionKeys ?? []),
    ...(result.scopeKeys ?? []),
    ...(result.regenerateKeys ?? []),
    ...(result.fillMissingKeys ?? []),
  ]);
  for (const key of selected) assert.ok(touched.has(key), key);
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

test("fallbackRequestStrategy interprets a compound request when a catalogue exists", () => {
  const policy = fallbackRequestStrategy({
    instruction: "Update the references to recent sources. Fill other empty fields. Do not change existing topics.",
    mode: "full",
    structure,
    currentContents,
  });

  assert.equal(policy.fallback, true);
  assert.equal(policy.interpretationMode, "regex");
  assert.equal(policy.referenceAction, "refresh");
  assert.equal(policy.fillMissingRequested, true);
  assert.equal(policy.preserveExplicit, true);
  assert.ok(policy.regenerateKeys.includes("references"));
  assert.ok(policy.fillMissingKeys.includes("grading_system"));
  assert.equal(policy.sectionKeys.includes("course_outcomes"), false);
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

test("literal week citations are read and bounded by the term", () => {
  assert.deepEqual(extractWeekReferences("add a row labelled Week 25"), [{ start: 25, end: 25 }]);
  assert.deepEqual(extractWeekReferences("revise weeks 2-3 and week 8"), [{ start: 2, end: 3 }, { start: 8, end: 8 }]);
  assert.deepEqual(extractWeekReferences("24 contact hours across 19 weeks"), []);
  assert.deepEqual(extractWeekReferences("academic year 2026-2027"), []);

  assert.deepEqual(outOfTermWeekReference("set the last row to Week 25", 19), { start: 25, end: 25 });
  assert.deepEqual(outOfTermWeekReference("plan weeks 18-20", 19), { start: 18, end: 20 });
  assert.equal(outOfTermWeekReference("revise week 8", 19), null);
  assert.equal(outOfTermWeekReference("revise week 8", 19, 25), null);
  assert.equal(outOfTermWeekReference("Week 25", null), null);
});

test("a row-shape structural request stays on the bounded engine", async () => {
  const { result } = await resolve({
    instruction: "add a new row after weeks 1-2 about troubleshooting",
    strategyResponse: strategy({
      action: "structural",
      structuralScope: "rows",
      targets: [{ phrase: "learning plan", keys: ["learning_plan"] }],
    }),
  });
  assert.equal(result.strategy, "operations");
  assert.deepEqual(result.scopeKeys, ["learning_plan"]);
});

test("an unnamed row or week request follows the learning plan, not another schedule section", async () => {
  const unnamedRow = await resolve({
    instruction: "add a new row after weeks 1-2 about troubleshooting",
    strategyResponse: strategy({
      action: "structural",
      structuralScope: "rows",
      targets: [{ phrase: "weeks 1-2", keys: ["course_requirements"] }],
    }),
  });
  assert.equal(unnamedRow.result.strategy, "operations");
  assert.deepEqual(unnamedRow.result.scopeKeys, ["learning_plan"]);

  const unnamedWeek = await resolve({
    instruction: "replace the week 1 requirement with debugging practice",
    strategyResponse: strategy({
      targets: [{ phrase: "week 1", keys: ["course_requirements"] }],
    }),
  });
  assert.deepEqual(unnamedWeek.result.scopeKeys, ["learning_plan"]);

  const named = await resolve({
    instruction: "add a row to the course requirements after weeks 1-2",
    strategyResponse: strategy({
      action: "structural",
      structuralScope: "rows",
      targets: [{ phrase: "course requirements", keys: ["course_requirements"] }],
    }),
  });
  assert.deepEqual(named.result.scopeKeys, ["course_requirements"]);

  const emptyPlan = await resolve({
    instruction: "add a new row after weeks 1-2 about troubleshooting",
    strategyResponse: strategy({
      action: "structural",
      structuralScope: "rows",
      targets: [{ phrase: "weeks 1-2", keys: ["course_requirements"] }],
    }),
    currentContents: { ...currentContents, learning_plan: [] },
  });
  assert.deepEqual(emptyPlan.result.scopeKeys, ["course_requirements"]);
});

test("a bounded replace keeps its rewrite authorization without a section rebuild", async () => {
  const { result } = await resolve({
    instruction: "replace Variables with Variables and Types in week 2",
    strategyResponse: strategy({
      targets: [{ phrase: "week 2", keys: ["learning_plan"] }],
      existingContentPolicy: "rewrite_existing",
    }),
  });
  assert.equal(result.strategy, "operations");
  assert.equal(result.sectionOwnership.learning_plan, undefined);
  assert.equal(planEngineSplit({ strategy: result, hasInstruction: true, scopeKeys: result.scopeKeys }).opsRouteBlocked, false);
});

test("a term adjustment includes an outline whose week column is untyped", async () => {
  const outline = {
    name: "outline",
    label: "Course Outline",
    aiConfig: { enabled: true },
    fields: [
      { name: "weeks", semantic: { id: "outline-weeks", role: "generic", confirmed: true } },
      { name: "topics", semantic: { id: "outline-topics", role: "generic", confirmed: true } },
    ],
  };
  const { result } = await resolve({
    instruction: "Adjust the learning plan to cover all 19 weeks.",
    strategyResponse: strategy({
      targets: [{ phrase: "learning plan", keys: ["learning_plan"] }],
      requestedTermWeeks: 19,
      preserveExplicit: true,
    }),
    structure: { ...structure, loops: [...structure.loops, outline] },
    currentContents: {
      ...currentContents,
      outline: [
        { weeks: "Week 1", topics: "Intro" },
        { weeks: "Week 2 - 3", topics: "Basics" },
      ],
    },
  });
  assert.equal(result.strategy, "regenerate_sections");
  assert.ok(result.sectionKeys.includes("outline"), `expected outline in ${JSON.stringify(result.sectionKeys)}`);
  assert.equal(result.sectionKeys.includes("course_outcomes"), false);
});

test("schedule and collection rebuilds keep whole-section regeneration", async () => {
  const schedule = await resolve({
    instruction: "add a new row for week 20",
    strategyResponse: strategy({
      action: "structural",
      structuralScope: "rows",
      requestedTermWeeks: 20,
      targets: [{ phrase: "learning plan", keys: ["learning_plan"] }],
    }),
  });
  assert.equal(schedule.result.strategy, "regenerate_sections");

  const rebuild = await resolve({
    instruction: "rework the learning plan table",
    strategyResponse: strategy({
      action: "structural",
      structuralScope: "table",
      targets: [{ phrase: "learning plan", keys: ["learning_plan"] }],
    }),
  });
  assert.equal(rebuild.result.strategy, "regenerate_sections");

  const unknown = await resolve({
    instruction: "rework the learning plan",
    strategyResponse: strategy({
      action: "structural",
      targets: [{ phrase: "learning plan", keys: ["learning_plan"] }],
    }),
  });
  assert.equal(unknown.result.strategy, "regenerate_sections");
});

test("the rule tables cannot widen a fill the classifier scoped to named targets", async () => {
  const { result } = await resolve({
    instruction: "Fill the other empty cells in the course requirements only.",
    strategyResponse: strategy({
      targets: [{ phrase: "course requirements", keys: ["course_requirements"] }],
      fillMissingRequested: true,
      fillMissingScope: "targets",
      confidence: 0.6,
    }),
  });

  // "other empty cells" matches the widening rule, and an unconfident
  // classification is supplemented per-facet — but the facet that owns scope
  // stays the model's, so no unnamed section joins the fill.
  assert.equal(result.interpretationMode, "supplement");
  assert.equal(result.coverage, "targets");
  assert.ok(result.fillMissingKeys.includes("course_requirements"));
  assert.equal(result.fillMissingKeys.includes("grading_system"), false);
});

test("a column named inside a section narrows the fill to that column", async () => {
  const contents = { ...currentContents, learning_plan: [
    { week: "Weeks 1-2", topic: "Networking overview" },
    { week: "", topic: "" },
  ] };
  const { result } = await resolve({
    instruction: "Fill only the empty topic cells in the learning plan.",
    strategyResponse: strategy({
      targets: [{ phrase: "learning plan", keys: ["learning_plan"], fieldKeys: ["topic"] }],
      fillMissingRequested: true,
    }),
    currentContents: contents,
  });
  assert.deepEqual(result.fillFieldKeys, { learning_plan: ["topic"] });

  const merged = mergeMissingGeneratedContent({
    generated: { learning_plan: [
      { week: "Weeks 1-2", topic: "Networking overview" },
      { week: "Weeks 3-4", topic: "Data link layer" },
    ] },
    currentContents: contents,
    structure,
    strategy: result,
  });
  assert.equal(merged.learning_plan[1].topic, "Data link layer");
  assert.equal(merged.learning_plan[1].week, "");
});

test("a column name that is not in the template cannot silence a fill", async () => {
  const contents = { ...currentContents, learning_plan: [
    { week: "Weeks 1-2", topic: "Networking overview" },
    { week: "", topic: "" },
  ] };
  const { result } = await resolve({
    instruction: "Fill only the empty mission cells in the learning plan.",
    strategyResponse: strategy({
      targets: [{ phrase: "learning plan", keys: ["learning_plan"], fieldKeys: ["missions"] }],
      fillMissingRequested: true,
    }),
    currentContents: contents,
  });
  assert.deepEqual(result.fillFieldKeys, {});
  assert.ok(result.fillMissingKeys.includes("learning_plan"));

  const merged = mergeMissingGeneratedContent({
    generated: { learning_plan: [
      { week: "Weeks 1-2", topic: "Networking overview" },
      { week: "Weeks 3-4", topic: "Data link layer" },
    ] },
    currentContents: contents,
    structure,
    strategy: result,
  });
  assert.equal(merged.learning_plan[1].week, "Weeks 3-4");
  assert.equal(merged.learning_plan[1].topic, "Data link layer");
});

const { resolveSectionOwnership, planEngineSplit, OWNER_BULK_REGENERATE, OWNER_BULK_FILL, OWNER_BOUNDED_OPS } =
  require("../src/modules/ai/generation/request-strategy");
const { resolveInterpretation } = require("../src/modules/ai/generation/request-interpretation");

const section = (key, overrides = {}) => ({
  key, label: key, semanticRole: null, resourceContent: null, kind: "field",
  populated: true, editableFieldRoles: [], hasMissingContent: false, hasPartialContent: false, ...overrides,
});

const owned = (sections, plan = {}) => {
  const facetPlan = { referenceActions: [], requestedTermWeeks: null, preserveExplicit: false, ...plan };
  return resolveSectionOwnership({ sections, plan: facetPlan });
};

test("ownership assigns one engine per facet set, from declared semantics only", () => {
  const collection = section("refs_a", { semanticRole: "references" });
  const columnHolder = section("plan_a", { kind: "table", editableFieldRoles: ["learning_content"], hasMissingContent: true });
  const emptySection = section("outcome_a", { populated: false, hasMissingContent: true });

  assert.deepEqual(owned([collection], { referenceActions: ["add"] }).refs_a,
    { owner: OWNER_BOUNDED_OPS, facets: ["append_or_restyle"], basis: "declared" });
  assert.equal(owned([collection], { referenceActions: ["refresh"], preserveExplicit: true }).refs_a.owner, OWNER_BULK_REGENERATE);
  assert.equal(owned([columnHolder], { fillRequested: true }).plan_a.owner, OWNER_BULK_FILL);
  assert.equal(owned([emptySection], {}).outcome_a.owner, OWNER_BULK_REGENERATE);
  assert.equal(owned([section("plan_b", { semanticRole: "learning_plan", kind: "table", hasMissingContent: true })], { wholeDocument: true }).plan_b.owner,
    OWNER_BULK_REGENERATE);
  // Whole-document coverage claimed over a populated section nobody classified
  // is not a licence to rewrite it.
  const unclaimed = owned([columnHolder], { wholeDocument: true }).plan_a;
  assert.equal(unclaimed.owner, null);
  assert.equal(unclaimed.conflict, true);
});

test("appending and rebuilding the same populated collection conflicts instead of guessing", () => {
  const collection = section("refs_b", { semanticRole: "references" });
  const entry = owned([collection], { referenceActions: ["add"], wholeDocument: true }).refs_b;
  assert.equal(entry.owner, null);
  assert.equal(entry.conflict, true);
  // An empty collection has nothing to preserve, so it is not a conflict.
  const fresh = section("refs_c", { semanticRole: "references", populated: false });
  assert.equal(owned([fresh], { referenceActions: ["add"], wholeDocument: true }).refs_c.owner, OWNER_BOUNDED_OPS);
});

test("structural evidence alone never earns a wholesale rebuild of populated content", () => {
  const citationColumn = section("misc_a", { kind: "table", editableFieldRoles: ["references"], hasMissingContent: true });
  const entry = owned([citationColumn], { referenceActions: ["refresh"] }).misc_a;
  assert.equal(entry.basis, "structural");
  assert.equal(entry.conflict, true);
});

test("restyling and extending one collection is one engine's job, not a conflict", () => {
  const collection = section("refs_d", { semanticRole: "references" });
  const composed = owned([collection], { referenceActions: ["reformat", "add"] }).refs_d;
  assert.equal(composed.owner, OWNER_BULK_REGENERATE);
  assert.equal(composed.composed, true);
  assert.notEqual(composed.conflict, true);
  assert.deepEqual(composed.facets, ["restyle_collection", "append_or_restyle"]);

  // Composition never widens authority: a restyle claimed only from a column's
  // name still asks rather than rewriting populated content.
  const structural = section("misc_f", { kind: "table", editableFieldRoles: ["references"], hasMissingContent: true });
  const guarded = owned([structural], { referenceActions: ["reformat", "add"] }).misc_f;
  assert.equal(guarded.basis, "structural");
  assert.equal(guarded.conflict, true);

  // Discarding the list and appending named sources to it are contradictory, so
  // only a style restyle composes; a replace or refresh still has to be settled.
  const replaced = owned([collection], { referenceActions: ["replace", "add"] }).refs_d;
  assert.equal(replaced.owner, null);
  assert.equal(replaced.conflict, true);
  assert.equal(owned([collection], { referenceActions: ["refresh", "add"] }).refs_d.conflict, true);
});

test("a reference request can carry several verbs without losing one", () => {
  const both = resolveInterpretation({
    raw: { referenceActions: ["reformat", "add"], confidence: 0.9 },
    instruction: "Reformat the reference list to IEEE and add two recent sources.",
    interpretationMode: "model",
  });
  assert.deepEqual(both.referenceActions, ["reformat", "add"]);
  assert.equal(both.referenceAction, "reformat", "the collection rewrite decides the engine");

  // With no usable model answer the rule tables read both verbs from one sentence.
  const regex = resolveInterpretation({
    raw: null,
    instruction: "Refresh the bibliography and add two sources on the same topics.",
    interpretationMode: "regex",
  });
  assert.deepEqual(regex.referenceActions, ["refresh", "add"]);
  assert.equal(regex.referenceAction, "refresh");

  const none = resolveInterpretation({ raw: null, instruction: "Fill the empty cells.", interpretationMode: "regex" });
  assert.deepEqual(none.referenceActions, []);
  assert.equal(none.referenceAction, "none");
});

test("the resolved strategy carries the ownership map its facets imply", async () => {
  const contents = {
    ...currentContents,
    learning_plan: [{ week: "Weeks 1-2", topic: "" }],
  };
  const { result } = await resolve({
    instruction: "Add three recent references about networking. Fill the empty cells in the learning plan. Keep the course outline as it is.",
    strategyResponse: strategy({
      targets: [
        { phrase: "references", keys: ["references"], fieldKeys: [] },
        { phrase: "learning plan", keys: ["learning_plan"], fieldKeys: [] },
      ],
      referenceActions: ["add"],
      fillMissingRequested: true,
      preserveExplicit: true,
    }),
    currentContents: contents,
  });
  assert.equal(result.sectionOwnership.references.owner, OWNER_BOUNDED_OPS);
  assert.equal(result.sectionOwnership.learning_plan.owner, OWNER_BULK_FILL);
  assert.equal(result.sectionOwnership.course_outcomes, undefined);
});

test("a table with nothing the AI may write is never offered as a target", async () => {
  // Locked tables used to reach the classifier, which could target them for a
  // fill; generation then aborted the whole request with "no editable template
  // fields". They are not candidates, so neither scope nor ownership names them.
  const lockedTable = {
    name: "locked_matrix", label: "Locked Matrix", binding: "table_instruction",
    semantic: { id: "locked-id", role: "generic", confirmed: true },
    fields: [
      { name: "a", binding: "week_range", locked: true },
      { name: "b", binding: "learning_content", locked: true },
    ],
  };
  const { result } = await resolve({
    instruction: "Fill the empty cells in the locked matrix.",
    strategyResponse: strategy({
      targets: [{ phrase: "locked matrix", keys: ["locked_matrix"], fieldKeys: [] }],
      fillMissingRequested: true,
      fillMissingScope: "targets",
    }),
    structure: { ...structure, loops: [...structure.loops, lockedTable] },
    currentContents: { ...currentContents, locked_matrix: [{ a: "", b: "" }] },
  });
  assert.equal(result.sectionOwnership?.locked_matrix, undefined);
  assert.equal((result.includeKeys ?? []).includes("locked_matrix"), false);
});

test("an unqualified append targets the dedicated collection, not every citation column", () => {
  const collection = section("refs_d", { semanticRole: "references" });
  const mixed = section("plan_d", { kind: "table", resourceContent: "mixed", editableFieldRoles: ["references"], hasMissingContent: true });
  const both = owned([collection, mixed], { referenceActions: ["add"] });
  assert.equal(both.refs_d.owner, OWNER_BOUNDED_OPS);
  // An append request never claims an empty cell in a mixed table: filling is a
  // request, not a content shape.
  assert.equal(both.plan_d, undefined);
  assert.equal(owned([collection, mixed], { referenceActions: ["add"], fillRequested: true }).plan_d.owner, OWNER_BULK_FILL);
  // With no collection in scope, the table that carries citations may receive it.
  assert.equal(owned([mixed], { referenceActions: ["add"] }).plan_d.owner, OWNER_BOUNDED_OPS);
});

test("a blank cell does not hand a bounded edit to the fill engine", () => {
  const holder = section("plan_e", { kind: "table", editableFieldRoles: ["learning_content"], hasMissingContent: true });
  const ownership = owned([holder], {});
  assert.equal(ownership.plan_e, undefined);
  const split = planEngineSplit({ strategy: { sectionOwnership: ownership }, hasInstruction: true, scopeKeys: ["plan_e"] });
  assert.equal(split.opsRouteBlocked, false);
});

test("an unclaimed section stays with the bounded engine in a split", () => {
  const split = planEngineSplit({
    strategy: { sectionOwnership: { refs: { owner: OWNER_BOUNDED_OPS } } },
    hasInstruction: true,
    scopeKeys: ["refs", "course_requirements"],
  });
  assert.deepEqual(split.opsOwned, ["refs"]);
  assert.deepEqual(split.bulkKeys, []);
  assert.equal(split.multiEngine, false);
});

test("strategy scope outside an explicit selection is reported", () => {
  assert.deepEqual(strategyOutsideSelection({
    strategy: { strategy: "operations", scopeKeys: ["course_requirements", "learning_plan"] },
    requestedKeys: ["course_requirements"],
  }), ["learning_plan"]);
  assert.deepEqual(strategyOutsideSelection({
    strategy: { strategy: "regenerate_sections", sectionKeys: ["course_outline"] },
    requestedKeys: ["learning_plan"],
  }), ["course_outline"]);
  assert.deepEqual(strategyOutsideSelection({
    strategy: { strategy: "regenerate_full" },
    requestedKeys: ["learning_plan"],
  }), ["learning_plan"]);
  assert.deepEqual(strategyOutsideSelection({
    strategy: { strategy: "operations", scopeKeys: ["learning_plan"] },
    requestedKeys: ["learning_plan"],
  }), []);
});

test("an explicit selection is not retargeted by a row phrase", async () => {
  const { result } = await resolve({
    instruction: "Add a row for the final project demonstration in Week 10.",
    mode: "segment",
    includeKeys: ["course_requirements"],
    strategyResponse: strategy({
      coverage: "selection",
      action: "structural",
      structuralScope: "rows",
      targets: [],
    }),
  });
  assert.deepEqual(result.scopeKeys, ["course_requirements"]);
});

test("the split decision assigns engines per section and refuses unsafe shapes", () => {
  const strategy = {
    sectionOwnership: {
      refs: { owner: OWNER_BOUNDED_OPS, facets: ["append_or_restyle"], basis: "declared" },
      plan: { owner: OWNER_BULK_FILL, facets: ["fill"], basis: "declared" },
    },
  };
  const base = { strategy, hasInstruction: true, scopeKeys: ["refs", "plan"] };
  assert.deepEqual(planEngineSplit(base), {
    multiEngine: true, opsOwned: ["refs"], bulkKeys: ["plan"], conflicts: [], opsRouteBlocked: false,
  });
  // Without an instruction there are no facets to split, so one engine stands.
  assert.equal(planEngineSplit({ ...base, hasInstruction: false }).multiEngine, false);
  // Ownership also constrains the single-engine route: work the table hands to
  // the bulk engine is not offered to the bounded engine just because the
  // classifier called the request an edit.
  const bulkOnly = {
    strategy: { sectionOwnership: { plan: { owner: OWNER_BULK_REGENERATE, facets: ["rebuild"], basis: "declared" } } },
    hasInstruction: true, scopeKeys: [],
  };
  assert.equal(planEngineSplit(bulkOnly).opsRouteBlocked, true);
  assert.equal(planEngineSplit({ ...bulkOnly, hasInstruction: false }).opsRouteBlocked, false);
  // A section with no facet at all is unclaimed, so a named-cell edit keeps its
  // engine instead of being blocked.
  assert.equal(planEngineSplit({
    ...base, strategy: { sectionOwnership: {} }, scopeKeys: ["plan"],
  }).opsRouteBlocked, false);
  // Handing a wide scope to the bounded engine is slower than the route it
  // replaces, so the split is refused rather than quietly accepted.
  const many = { sectionOwnership: Object.fromEntries(["a", "b", "c", "d"].map(key => [key, { owner: OWNER_BOUNDED_OPS }])) };
  assert.equal(planEngineSplit({ ...base, strategy: many, scopeKeys: ["a", "b", "c", "d"] }).multiEngine, false);
  const conflicting = { sectionOwnership: { refs: { owner: OWNER_BOUNDED_OPS }, plan: { conflict: true } } };
  const verdict = planEngineSplit({ ...base, strategy: conflicting, scopeKeys: ["refs", "plan"] });
  assert.deepEqual(verdict.conflicts, ["plan"]);
  assert.equal(verdict.multiEngine, false);
});

test("restyling a reference list is bulk work while appending stays bounded", () => {
  const collection = section("refs_e", { semanticRole: "references" });
  assert.equal(owned([collection], { referenceActions: ["add"] }).refs_e.owner, OWNER_BOUNDED_OPS);
  assert.equal(owned([collection], { referenceActions: ["reformat"] }).refs_e.owner, OWNER_BULK_REGENERATE);
});

test("a references-only request leaves a citation-column section out of scope", async () => {
  const wideStructure = {
    ...structure,
    loops: [
      ...structure.loops,
      {
        name: "plan_x", label: "V. LEARNING PLAN X", aiConfig: { enabled: true },
        fields: [
          { name: "topic", binding: "learning_content", semantic: { role: "learning_content" } },
          { name: "refs", binding: "references", semantic: { role: "references" } },
        ],
      },
    ],
  };
  const { result } = await resolve({
    instruction: "Reformat the references to IEEE style.",
    strategyResponse: strategy({ referenceActions: ["reformat"] }),
    structure: wideStructure,
    currentContents: { ...currentContents, plan_x: [{ topic: "Authored topic", refs: "" }] },
  });

  // Scope membership is the invariant; which engine serves it follows from that.
  const scoped = new Set([...(result.sectionKeys ?? []), ...(result.scopeKeys ?? []),
    ...(result.regenerateKeys ?? []), ...(result.fillMissingKeys ?? [])]);
  assert.ok(scoped.has("references"), "the declared bibliography stays in scope");
  assert.equal(scoped.has("plan_x"), false, "a table that only carries a citation column is not pulled in");
});
