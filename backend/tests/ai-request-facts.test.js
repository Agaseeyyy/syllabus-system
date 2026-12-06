"use strict";

// Deterministic request facts and the three live defects they close (retest-r4b).
//
//  B1 — "Add the selected books to Weeks 4-5 of the Learning Plan." with a
//       learning_plan-only selection hard-failed 422 because the reference-
//       action branch widened scope to suggested_additional_references.
//  B3 — "Add the selected book to Suggested Additional References." silently
//       produced "no reviewable changes" with no reason (a whole-list
//       REGENERATE cannot express an append).
//  B4 — "Replace the citation in Weeks 2-3 of the Learning Plan. Only use
//       references published in 2019 or later." rebuilt the whole references
//       column plus Section VI and left the named cell unchanged.
//
// One fact-extraction pass is consumed by the strategy / fill / scope rules:
// facts (named sections, named weeks resolved to rows, selected book ids, the
// resolved action) win over the model interpretation.

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  resolveRequestStrategy,
  strategyOutsideSelection,
  mergeMissingGeneratedContent,
} = require("../src/modules/ai/generation/request-strategy");
const { extractRequestFacts, resolveWeekRowIndices } = require("../src/modules/ai/generation/request-facts");
const { resolveInterpretation } = require("../src/modules/ai/generation/request-interpretation");

// Real-shaped catalogue: the weekly learning plan carries its own references
// column, and the template declares a dedicated bibliography (Section VI).
const structure = {
  loops: [
    {
      name: "learning_plan", label: "V. LEARNING PLAN", aiConfig: { enabled: true },
      semantic: { confirmed: true, role: "learning_plan" },
      fields: [
        { name: "week", binding: "week_range", semantic: { confirmed: true, role: "week_range" } },
        { name: "topic", binding: "learning_content", semantic: { confirmed: true, role: "learning_content" } },
        { name: "references", binding: "references", semantic: { confirmed: true, role: "references" } },
      ],
    },
    {
      name: "suggested_additional_references", label: "VI. SUGGESTED ADDITIONAL REFERENCES",
      aiConfig: { enabled: true }, semantic: { confirmed: true, role: "references" },
      resourceContent: "references",
      fields: [{ name: "citation", binding: "references", semantic: { confirmed: true, role: "references" } }],
    },
  ],
  variables: [],
};

const currentContents = {
  learning_plan: [
    { week: "Week 1", topic: "Orientation", references: "" },
    { week: "Weeks 2-3", topic: "OSI/TCP-IP models", references: "Tomsho (2020)" },
    { week: "Weeks 4-5", topic: "IPv4 and subnetting", references: "Jena (2023)" },
    { week: "Week 6", topic: "Routing", references: "" },
  ],
  suggested_additional_references: [
    { citation: "Byrne (2019)" }, { citation: "Jena (2023)" }, { citation: "Huawei (2023)" },
    { citation: "Almaweri (2022)" }, { citation: "Shin (2021)" }, { citation: "Minella (2020)" },
    { citation: "Tomsho (2020)" }, { citation: "Forouzan (2022)" },
  ],
};

const course = { title: "Data Communications", courseCode: "IT 1211" };

const B1 = "Add the selected books to Weeks 4-5 of the Learning Plan.";
const B3 = "Add the selected book to Suggested Additional References.";
const B4 = "Replace the citation in Weeks 2-3 of the Learning Plan. Only use references published in 2019 or later.";

const B1_BOOKS = ["cmua6pvec021hfu8kj5qnmfaw", "cmu7buefd025n7q8k2gc8hutj", "cmu1j0cma018b9g8k0cl0vf4b"];
const B3_BOOK = ["cmu1j0cma018b9g8k0cl0vf4b"];
const B4_BOOK = ["cmu1mlzzt06aif18kn07og7m2"];

function classification(overrides = {}) {
  return {
    coverage: "targets", wholeDocumentEvidence: null, targets: [], namedEntities: [], excludedKeys: [],
    unresolvedTargets: [], action: "edit", structuralScope: "other", requestedTermWeeks: null,
    referenceActions: [], referenceSourcePolicy: "catalog_verified", existingContentPolicy: "preserve_existing",
    fillMissingRequested: false, fillMissingScope: "targets", preserveExplicit: false, confidence: 0.9,
    ...overrides,
  };
}

function verification() {
  return {
    approved: true, coverage: "targets", wholeDocumentEvidence: null, targetKeys: [],
    excludedKeys: [], action: "edit", confidence: 0.9, reason: "",
  };
}

async function resolve({ instruction, mode = "full", includeKeys, strategyResponse, selectedBookIds = null, exclusiveBooks = false }) {
  return resolveRequestStrategy({
    instruction, mode, includeKeys, currentContents, structure, course,
    selectedBookIds, exclusiveBooks, llmModel: {},
    callModel: async args => String(args.systemPrompt).includes("Independently verify")
      ? verification() : strategyResponse,
  });
}

// ---------------------------------------------------------------------------
// The one fact-extraction pass
// ---------------------------------------------------------------------------

test("facts: named weeks resolve to real rows through the mapped week column", () => {
  const indices = resolveWeekRowIndices({
    weekRefs: [{ start: 2, end: 3 }],
    rows: currentContents.learning_plan,
    weekField: "week",
  });
  assert.deepEqual(indices, [1], "Weeks 2-3 is row index 1 (the Tomsho row)");
  assert.deepEqual(resolveWeekRowIndices({ weekRefs: [{ start: 4, end: 5 }], rows: currentContents.learning_plan, weekField: "week" }), [2]);
  // A week the plan never names resolves to no row; a missing week field is safe.
  assert.deepEqual(resolveWeekRowIndices({ weekRefs: [{ start: 99, end: 99 }], rows: currentContents.learning_plan, weekField: "week" }), []);
  assert.deepEqual(resolveWeekRowIndices({ weekRefs: [{ start: 2, end: 3 }], rows: currentContents.learning_plan, weekField: null }), []);
});

test("facts: action comes from the resolved interpretation, not re-matched prose", () => {
  const interpretation = resolveInterpretation({ raw: { referenceActions: ["add"], confidence: 0.9 }, instruction: B1 });
  const facts = extractRequestFacts({ instruction: B1, interpretation, raw: null, structure, currentContents,
    selectedBookIds: B1_BOOKS, sections: [], targetKeys: ["learning_plan"], explicitSections: ["learning_plan"] });
  assert.equal(facts.action.referenceAction, "add");
  assert.deepEqual(facts.action.referenceActions, ["add"]);
  assert.equal(facts.action.addAffirmative, true);
  assert.deepEqual(facts.selectedBooks, B1_BOOKS);
  assert.deepEqual(facts.targetSections, ["learning_plan"]);
  assert.equal(facts.targetWeeks[0].rowIndices.length > 0, true);
});

// ---------------------------------------------------------------------------
// B1 — learning_plan-only selection must not be widened to Section VI
// ---------------------------------------------------------------------------

test("B1: the exact prompt with a learning_plan-only selection never widens to Section VI", async () => {
  const result = await resolve({
    instruction: B1, mode: "segment", includeKeys: ["learning_plan"],
    selectedBookIds: B1_BOOKS, exclusiveBooks: true,
    strategyResponse: classification({
      targets: [{ phrase: "Learning Plan", keys: ["learning_plan"], fieldKeys: [] }],
      referenceActions: ["add"],
    }),
  });

  const scoped = new Set([...(result.sectionKeys ?? []), ...(result.scopeKeys ?? [])]);
  assert.ok(scoped.has("learning_plan"), "the named section stays in scope");
  assert.equal(scoped.has("suggested_additional_references"), false,
    "the dedicated bibliography is NOT added when the request names the Learning Plan");
  assert.equal(strategyOutsideSelection({ strategy: result, requestedKeys: ["learning_plan"] }).length, 0,
    "the ai.service scope guard finds nothing outside the selection — no 422");
  assert.equal(result.facts.targetSections.includes("learning_plan"), true);
  // Named weeks resolve to their rows rather than the whole column.
  assert.deepEqual(result.facts.targetWeeks[0].rowIndices, [2], "Weeks 4-5 is row index 2");
});

test("B1: a failed classification (regex fallback) also keeps the selection narrow", async () => {
  const result = await resolveRequestStrategy({
    instruction: B1, mode: "segment", includeKeys: ["learning_plan"], currentContents, structure, course,
    selectedBookIds: B1_BOOKS, exclusiveBooks: true, llmModel: {},
    callModel: async () => { throw new Error("model unavailable"); },
  });
  const scoped = new Set([...(result.sectionKeys ?? []), ...(result.scopeKeys ?? [])]);
  assert.equal(scoped.has("suggested_additional_references"), false);
  assert.equal(strategyOutsideSelection({ strategy: result, requestedKeys: ["learning_plan"] }).length, 0);
});

test("B1: an unqualified add still targets the dedicated bibliography", async () => {
  // The widen is correct only when NO section is named. This is the control.
  const result = await resolve({
    instruction: "Add three recent references about sampling.", mode: "full",
    strategyResponse: classification({ coverage: "targets", referenceActions: ["add"] }),
  });
  const scoped = new Set([...(result.sectionKeys ?? []), ...(result.scopeKeys ?? [])]);
  assert.ok(scoped.has("suggested_additional_references"), "with no named section the bibliography is the target");
  assert.equal(scoped.has("learning_plan"), false, "a citation-column table is not pulled in");
});

// ---------------------------------------------------------------------------
// B4 — named weeks bound the replace to those rows' cells, not Section VI
// ---------------------------------------------------------------------------

test("B4: the exact replace prompt scopes to Weeks 2-3 rows and not Section VI", async () => {
  const result = await resolve({
    instruction: B4, mode: "full", selectedBookIds: B4_BOOK,
    strategyResponse: classification({
      targets: [{ phrase: "Learning Plan", keys: ["learning_plan"], fieldKeys: ["references"] }],
      referenceActions: ["replace"], action: "rewrite_sections",
    }),
  });

  const scoped = new Set([...(result.sectionKeys ?? []), ...(result.scopeKeys ?? [])]);
  assert.deepEqual([...scoped], ["learning_plan"], "only the named section is in scope — Section VI is untouched");
  assert.equal(scoped.has("suggested_additional_references"), false,
    "Section VI is NOT rebuilt alongside the named-week cell edit");
  assert.deepEqual(result.scopedRowIndices, { learning_plan: [1] },
    "the write is pinned to the Weeks 2-3 row, not the whole references column");
  assert.equal(result.strategy, "operations",
    "a named-week replace is a bounded cell edit, not a whole-column regeneration");
  assert.equal(result.strategyOutsideSelection, undefined);
  assert.equal(strategyOutsideSelection({ strategy: result, requestedKeys: ["learning_plan"] }).length, 0);
});

test("B4: the merge consumer writes only the named-week row's column", () => {
  const generated = {
    learning_plan: currentContents.learning_plan.map((row, index) => ({
      ...row,
      // Model tried to rewrite every references cell; only row 1 may take it.
      references: index === 1 ? "Jena (2023)" : `Rewrite ${index}`,
    })),
    suggested_additional_references: [{ citation: "Wholesale replacement (2026)" }],
  };
  const merged = mergeMissingGeneratedContent({
    generated, currentContents, structure,
    strategy: { fillMissingKeys: ["learning_plan"], fillFieldKeys: { learning_plan: ["references"] },
      scopedRowIndices: { learning_plan: [1] }, preserveExplicit: false, fillMissingRequested: false, sectionKeys: [], scopeKeys: [] },
  });
  assert.equal(merged.learning_plan[1].references, "Jena (2023)", "the named week's cell receives the edit");
  assert.equal(merged.learning_plan[0].references, "", "an unnamed row is unchanged");
  assert.equal(merged.learning_plan[2].references, "Jena (2023)", "an unnamed row keeps its authored citation");
  assert.equal(merged.learning_plan[3].references, "", "an unnamed row is unchanged");
  assert.deepEqual(merged.suggested_additional_references, generated.suggested_additional_references,
    "Section VI is outside the protected/authorized keys and is not merged back");
});

// ---------------------------------------------------------------------------
// B3 — an add to a named bibliography must not degrade to a whole-list rebuild
// ---------------------------------------------------------------------------

test("B3: the exact add prompt routes to the append-capable bounded engine regardless of the classifier action", async () => {
  for (const actionShape of [
    { action: "edit" },
    { action: "rewrite_sections" },
    { action: "structural", structuralScope: "references" },
    { action: "edit", existingContentPolicy: "rewrite_existing" },
  ]) {
    const result = await resolve({
      instruction: B3, mode: "segment", includeKeys: ["suggested_additional_references"],
      selectedBookIds: B3_BOOK,
      strategyResponse: classification({ coverage: "selection", referenceActions: ["add"], ...actionShape }),
    });
    assert.equal(result.strategy, "operations",
      `action=${actionShape.action}: an append cannot be expressed by regenerate_sections`);
    const scoped = new Set([...(result.sectionKeys ?? []), ...(result.scopeKeys ?? [])]);
    assert.deepEqual([...scoped], ["suggested_additional_references"]);
    assert.equal(result.sectionOwnership.suggested_additional_references.owner, "bounded_ops");
  }
});

test("B3: a selected-book add that ends in no reviewable change gets an honest named refusal", async () => {
  const { persistFreshGenerationProposal } = require("../src/modules/ai/generation/fresh-generation-proposal");
  // An echo of the saved draft: no group survives. Without the fix this throws
  // the generic "no reviewable changes" with no book or section named.
  await assert.rejects(
    persistFreshGenerationProposal({
      suggestion: { ...currentContents }, structure, currentContents,
      selectionIntent: { referenceAction: "add", selectedBookIds: B3_BOOK,
        targetSections: ["suggested_additional_references"] },
    }),
    error => {
      assert.match(error.message, /selected book was not added/);
      assert.match(error.message, /suggested_additional_references/);
      assert.doesNotMatch(error.message, /^The request produced no reviewable changes/);
      return true;
    },
  );
});

// ---------------------------------------------------------------------------
// Shipped selected-book anchor must not regress (commits 7fa92190 / 2bf2de74)
// ---------------------------------------------------------------------------

test("anchor counter-cases: removal, negation and questions never anchor the add intent", () => {
  const anchor = instruction => resolveInterpretation({
    raw: { referenceActions: [], confidence: 0.5 }, instruction,
  }).referenceActions;
  assert.deepEqual(anchor("Remove the selected books from the Learning Plan."), []);
  assert.deepEqual(anchor("Do not add the selected books this time."), []);
  assert.deepEqual(anchor("Why were the selected books not used in Weeks 2-3?"), []);
  assert.deepEqual(anchor("Add the selected book to Weeks 2-3 of the Learning Plan."), ["add"]);
  // A plain add-references request without the selection phrase stays with the
  // classifier's answer.
  assert.deepEqual(anchor("Add three recent references about sampling."), []);
});

// ---------------------------------------------------------------------------
// B4 (retest-r5): facts must BIND the engine, not just describe the request.
// The live run logged `[ai.service] ownership drift
// [learning_plan:bulk_regenerate->routed_ops]` and then regenerated the whole
// 15-row values array: 8 rows outside Weeks 2-3 changed, the named cell kept
// Tomsho. The scopedRowIndices fact existed but the merge consumer only honored
// it when another protection reason (fill/preserve) happened to be present.
// ---------------------------------------------------------------------------

test("B4: the real strategy's named-week replace pins ALL generated writes to the named rows", async () => {
  const result = await resolve({
    instruction: B4, mode: "full", selectedBookIds: B4_BOOK,
    strategyResponse: classification({
      targets: [{ phrase: "Learning Plan", keys: ["learning_plan"], fieldKeys: ["references"] }],
      referenceActions: ["replace"], action: "rewrite_sections",
    }),
  });
  // The strategy resolves the facts but the ownership map still drifts to bulk:
  // reproduce the exact live drift shape rather than assuming the map agrees.
  assert.equal(result.strategy, "operations");
  assert.deepEqual(result.scopedRowIndices, { learning_plan: [1] });
  assert.equal(result.sectionOwnership.learning_plan.owner, "bulk_regenerate",
    "the ownership map drifts from the facts-based strategy (live B4)");

  // The engine emitted a WHOLE-SECTION values array (the bulk regenerate shape
  // seen in prop_d85e6bf...): every week's references rewritten, the named cell
  // unchanged. The single-call path filtered the result to `learning_plan`
  // only (includeKeys=[learning_plan]), so Section VI is not in `generated` —
  // the merge must not introduce it either.
  const generated = {
    learning_plan: currentContents.learning_plan.map((row, index) => ({
      ...row,
      topic: `Regenerated topic ${index}`,
      references: index === 1 ? "Tomsho (2020)" : `Huawei (2023) row ${index}`,
    })),
  };
  const merged = mergeMissingGeneratedContent({ generated, currentContents, structure, strategy: result });

  // Cells OUTSIDE the named weeks are byte-identical to the saved draft.
  for (const index of [0, 2, 3]) {
    assert.deepEqual(merged.learning_plan[index], currentContents.learning_plan[index],
      `row ${index} (outside Weeks 2-3) must be byte-identical`);
  }
  // The named week keeps its authored topic and receives only the requested
  // column's generated content (here the model left Tomsho in place).
  assert.equal(merged.learning_plan[1].topic, currentContents.learning_plan[1].topic,
    "the named week's non-column content is preserved");
  assert.equal(merged.suggested_additional_references, undefined,
    "Section VI is never introduced: no force-widen");
});

test("B4: a named-week replace with a working generated cell writes only that cell", async () => {
  const result = await resolve({
    instruction: B4, mode: "full", selectedBookIds: B4_BOOK,
    strategyResponse: classification({
      targets: [{ phrase: "Learning Plan", keys: ["learning_plan"], fieldKeys: ["references"] }],
      referenceActions: ["replace"], action: "rewrite_sections",
    }),
  });
  const generated = {
    learning_plan: currentContents.learning_plan.map((row, index) => ({
      ...row, references: index === 1 ? "Jena (2023)" : `Rewrite ${index}`,
    })),
  };
  const merged = mergeMissingGeneratedContent({ generated, currentContents, structure, strategy: result });
  assert.equal(merged.learning_plan[1].references, "Jena (2023)",
    "the named Weeks 2-3 cell receives the requested replace");
  for (const index of [0, 2, 3]) {
    assert.deepEqual(merged.learning_plan[index], currentContents.learning_plan[index],
      `row ${index} outside the named weeks is byte-identical`);
  }
});

// ---------------------------------------------------------------------------
// D1 (retest-r7c round 7e): a reference add on an imported draft whose
// references AND content cells are all empty must never fill the empty content
// cells. The live plan was fillMissingKeys=["learning_plan"] with no column
// facet, so every empty cell in the section was treated as fillable and the
// durable proposal wrote resources_materials on all 8 rows plus two extra
// content cells — 11 writes outside the requested reference scope.
// ---------------------------------------------------------------------------

// The imported IT-316 shape: a weekly plan with empty reference and content
// cells, plus the dedicated bibliography.
const importedStructure = {
  variables: [],
  loops: [
    {
      name: "learning_plan", label: "V. LEARNING PLAN", aiConfig: { enabled: true },
      semantic: { confirmed: true, role: "learning_plan" },
      fields: [
        { name: "time_frame", binding: "week_range", semantic: { confirmed: true, role: "week_range" } },
        { name: "content_area", binding: "learning_content", semantic: { confirmed: true, role: "learning_content" } },
        { name: "resources_materials", binding: "resources" },
        { name: "teaching_learning_activities", binding: "activities" },
        { name: "assessment_tasks", binding: "assessment" },
        { name: "references", binding: "references", semantic: { confirmed: true, role: "references" } },
      ],
    },
    {
      name: "suggested_additional_references", label: "VI. SUGGESTED ADDITIONAL REFERENCES",
      aiConfig: { enabled: true }, semantic: { confirmed: true, role: "references" },
      resourceContent: "references",
      fields: [{ name: "citation", binding: "references", semantic: { confirmed: true, role: "references" } }],
    },
  ],
};

const importedContents = {
  learning_plan: Array.from({ length: 8 }, (_, index) => ({
    time_frame: `Week ${index + 1}`, content_area: `Topic ${index + 1}`,
    resources_materials: "", teaching_learning_activities: "", assessment_tasks: "", references: "",
  })),
  suggested_additional_references: [{ citation: "Existing (2020)" }],
};

const D1 = "Add the selected books to the weeks they support. Keep everything else unchanged.";
const D1_BOOKS = ["cmua6pvec021hfu8kj5qnmfaw", "cmu7buefd025n7q8k2gc8hutj"];

function changedCells(merged, baseline) {
  const changed = [];
  for (const [key, rows] of Object.entries(merged)) {
    rows.forEach((row, index) => {
      for (const [field, value] of Object.entries(row)) {
        if (value !== baseline[key]?.[index]?.[field]) changed.push(`${key}[${index}].${field}`);
      }
    });
  }
  return changed;
}

test("D1: the facts record the writable reference column for a reference add", () => {
  const interpretation = resolveInterpretation({
    raw: { referenceActions: ["add"], confidence: 0.9 }, instruction: D1,
  });
  const facts = extractRequestFacts({
    instruction: D1, interpretation, structure: importedStructure, currentContents: importedContents,
    selectedBookIds: D1_BOOKS, targetKeys: ["learning_plan"], explicitSections: ["learning_plan"],
  });
  assert.deepEqual(facts.writableFields, { learning_plan: ["references"] },
    "a reference add may write only the citation column of the targeted section");
});

test("D1: a reference add on an all-empty imported plan writes ONLY references cells", async () => {
  const result = await resolve({
    instruction: D1, mode: "segment", includeKeys: ["learning_plan"],
    selectedBookIds: D1_BOOKS, exclusiveBooks: false,
    strategyResponse: classification({
      targets: [{ phrase: "weeks they support", keys: ["learning_plan"], fieldKeys: [] }],
      referenceActions: ["add"], action: "rewrite_sections", preserveExplicit: true,
    }),
  });
  // The bulk engine returns the whole-section shape seen in the live proposal:
  // every content cell filled from the unmapped DOCX section, references filled.
  const generated = {
    learning_plan: importedContents.learning_plan.map((row, index) => ({
      ...row,
      resources_materials: "PowerPoint / CISCO Packet Tracer / GNS3 / SIAS-LMS",
      teaching_learning_activities: `Activity ${index}`,
      assessment_tasks: `Quiz ${index}`,
      references: `Jena (2023) row ${index}`,
    })),
  };
  const merged = mergeMissingGeneratedContent({ generated, currentContents: importedContents, structure: importedStructure, strategy: result });
  const changed = changedCells(merged, importedContents);
  assert.ok(changed.length > 0, "the requested reference cells are written");
  assert.ok(changed.every(cell => cell.endsWith(".references")),
    `a reference-only request never writes content cells (got: ${changed.filter(cell => !cell.endsWith(".references")).join(", ")})`);
  for (const index of [0, 3]) {
    assert.equal(merged.learning_plan[index].resources_materials, "",
      `row ${index} keeps its empty resources cell — content is out of scope`);
    assert.equal(merged.learning_plan[index].assessment_tasks, "",
      `row ${index} keeps its empty assessment cell — content is out of scope`);
  }
  assert.equal(merged.learning_plan[0].references, "Jena (2023) row 0",
    "the requested references cell receives the generated citation");
});

test("D1 control: an explicit content-fill request still fills the content cells", async () => {
  const result = await resolve({
    instruction: "Fill the empty teaching-learning activities in the learning plan.",
    mode: "segment", includeKeys: ["learning_plan"],
    strategyResponse: classification({
      targets: [{ phrase: "teaching-learning activities", keys: ["learning_plan"],
        fieldKeys: ["teaching_learning_activities"] }],
      fillMissingRequested: true,
    }),
  });
  assert.equal(result.writableFields ?? null, null,
    "no reference action: the writable-columns fact stays off");
  const generated = {
    learning_plan: importedContents.learning_plan.map((row, index) => ({
      ...row, teaching_learning_activities: `Generated activity ${index}`,
    })),
  };
  const merged = mergeMissingGeneratedContent({ generated, currentContents: importedContents, structure: importedStructure, strategy: result });
  const changed = changedCells(merged, importedContents);
  assert.deepEqual(changed, importedContents.learning_plan.map((_, index) => `learning_plan[${index}].teaching_learning_activities`),
    "a genuinely requested content fill writes exactly the requested column");
});

// ---------------------------------------------------------------------------
// W4 (retest-r8c round 8d): the selection-bound guard ran against the raw
// classifier target list. For "Add the selected books to Weeks 4-5 of the
// Learning Plan." with a learning_plan-only selection, the classifier attached
// the widened bibliography key and the run died with a clarification claiming
// the request targeted suggested_additional_references — before planning.
// The guard must compare the request's EFFECTIVE targets (the named
// section/weeks), not the pre-narrowing widen list.
// ---------------------------------------------------------------------------

test("facts: prose-named sections are recorded separately from classifier targets", () => {
  const interpretation = resolveInterpretation({
    raw: { referenceActions: ["add"], confidence: 0.9 }, instruction: B1,
  });
  const sections = [
    { key: "learning_plan", semanticRole: "learning_plan", resourceContent: null },
    { key: "suggested_additional_references", semanticRole: "references", resourceContent: "references" },
  ];
  const facts = extractRequestFacts({
    instruction: B1, interpretation, structure, currentContents,
    selectedBookIds: B1_BOOKS, sections, targetKeys: ["suggested_additional_references"],
    explicitSections: ["learning_plan"], availableKeys: new Set(["learning_plan", "suggested_additional_references"]),
  });
  assert.deepEqual(facts.namedSections, ["learning_plan"],
    "the prose names the Learning Plan, whatever the classifier guessed");
  assert.deepEqual(facts.targetWeeks.map(target => target.key), ["learning_plan"]);
});

test("W4: the exact prompt with a learning_plan selection never clarifies on the widened bibliography key", async () => {
  // The live classifier shape for W4: it labeled the selected-books add with
  // the widened suggested_additional_references target.
  const result = await resolve({
    instruction: B1, mode: "segment", includeKeys: ["learning_plan"],
    selectedBookIds: B1_BOOKS, exclusiveBooks: true,
    strategyResponse: classification({
      targets: [{ phrase: "Learning Plan", keys: ["suggested_additional_references"], fieldKeys: [] }],
      referenceActions: ["add"],
    }),
  });
  assert.equal(result.requiresClarification ?? false, false,
    `a Learning Plan request must not be reported as targeting the bibliography (got: ${result.clarificationPrompt ?? "none"})`);
  const scoped = new Set([...(result.sectionKeys ?? []), ...(result.scopeKeys ?? [])]);
  assert.ok(scoped.has("learning_plan"), "the named section carries the work");
  assert.equal(scoped.has("suggested_additional_references"), false);
  assert.equal(strategyOutsideSelection({ strategy: result, requestedKeys: ["learning_plan"] }).length, 0);
  assert.deepEqual(result.facts.targetWeeks[0].rowIndices, [2], "Weeks 4-5 stays pinned to its rows");
});

test("W4 control: a genuine out-of-selection request still clarifies", async () => {
  const result = await resolve({
    instruction: "Add the selected books to Suggested Additional References.",
    mode: "segment", includeKeys: ["learning_plan"], selectedBookIds: B3_BOOK, exclusiveBooks: true,
    strategyResponse: classification({
      coverage: "selection",
      targets: [{ phrase: "Suggested Additional References", keys: ["suggested_additional_references"], fieldKeys: [] }],
      referenceActions: ["add"],
    }),
  });
  assert.equal(result.requiresClarification, true,
    "a request that really targets the bibliography with a learning_plan selection asks, never guesses");
  assert.match(result.clarificationPrompt, /suggested_additional_references/);
  assert.match(result.clarificationPrompt, /learning_plan/);
});
