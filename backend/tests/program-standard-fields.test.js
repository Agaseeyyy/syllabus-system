const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveStandardFields, applySnapshot } = require("../src/modules/settings/standard-fields");
const { courseGrading } = require("../src/modules/settings/standards.service");
const { normalizeValueSources } = require("../src/modules/templates/structure/value-sources");
const { hydrateLoopDefaults } = require("../src/modules/templates/analysis/derive/sections");
const { createGradingComputationTemplate, fillGradingComputationTemplate } = require("@syllabus-system/shared");

test("collapsing legacy PO rows retains authored outcomes and removes duplicate static cells", () => {
  const structure = { loops: [{ name: "matrix", fields: [{ name: "pos" }, { name: "cos" }, { name: "core" }] }] };
  const previous = { rowIdentities: { matrix: ["a", "b", "c"] }, managedValues: { matrix: [{ pos: "PO1" }, { pos: "PO2" }, { pos: "PO3" }] } };
  const snapshot = { rowIdentities: { matrix: ["stacked"] }, managedValues: { matrix: [{ pos: "Selected outcomes" }] } };
  const contents = { matrix: [
    { pos: "PO1", cos: "CO1: First", core: "Institution" },
    { pos: "PO2", cos: "CO2: Second", core: "Institution" },
    { pos: "PO3", cos: "CO1: First", core: "Institution" },
  ] };
  const result = applySnapshot(contents, structure, snapshot, previous);
  assert.deepEqual(result.matrix, [{ pos: "Selected outcomes", cos: "CO1: First\n\nCO2: Second", core: "Institution" }]);
  assert.deepEqual(applySnapshot(result, structure, snapshot), result);
});

test("grading preserves row order and static rows while seeding only mapped category labels", () => {
  const templateRows = [
    { detail: "Overall", weight: "100%", notes: "Keep this note" },
    { detail: "Output assessment", weight: "20%", notes: "Course project" },
    { detail: "Institutional reminder", weight: "", notes: "Original reminder" },
    { detail: "Exam", weight: "30%", notes: "Written assessment" },
    { detail: "Participation", weight: "50%", notes: "Weekly activities" },
  ];
  const mapped = normalizeValueSources({ variables: [], loops: [{ name: "grades", binding: "grading_system", valueSource: "grading",
    templateRows, gradingRowBindings: ["total", "project", "template", "examination", "classStanding"],
    fields: [{ name: "detail", binding: "grading_criteria" }, { name: "weight", binding: "grading_percentage" }, { name: "notes", valueSource: "user" }],
  }] });
  const result = resolve({ structure: mapped, selectedIds: [], choiceSelections: {}, context: { grading: courseGrading([{ type: "LAB", hours: 3 }]) } });
  assert.equal(result.contents.grades.length, 5);
  assert.deepEqual(result.contents.grades.map(row => row.detail), ["<strong>TOTAL</strong>", "<strong>Project</strong>", "Institutional reminder", "<strong>Examination</strong>", "<strong>Class Standing</strong>"]);
  assert.deepEqual(result.contents.grades.map(row => row.weight), ["100%", "30%", "", "30%", "40%"]);
  assert.equal(result.contents.grades[2].notes, "Original reminder");
  assert.deepEqual(result.snapshot.readiness, []);
});

test("computation replaces only mapped coefficients, preserving formula text and rich formatting", () => {
  const original = '<p><strong>Local formula</strong></p><p>Midterm = Class Standing (0.40) + Exam (30%) + Project (0.30)</p><p>Final = (M + F) / 2. Pass: 75%.</p>';
  const template = createGradingComputationTemplate(original);
  const filled = fillGradingComputationTemplate(template, { classStanding: 50, examination: 30, project: 20 });
  assert.equal(filled, original.replace("0.40", "0.50").replace("Project (0.30)", "Project (0.20)"));
});

test("old Grade Source columns stay editable descriptions rather than percentages", () => {
  const oldStructure = normalizeValueSources({ variables: [], loops: [{ name: "grades", binding: "grading_system",
    valueSource: "grading", fields: [{ name: "criteria", label: "Criteria", valueSource: "grading" },
      { name: "grade_source", label: "Grade Source", valueSource: "grading" }],
    exampleRows: [{ criteria: "Class Standing", grade_source: "Deliverables score" }, { criteria: "Examination", grade_source: "Exam rubric" }, { criteria: "Project", grade_source: "Project rubric" }],
  }] });
  assert.equal(oldStructure.loops[0].fields[1].locked, false);
  const result = resolve({ structure: oldStructure, selectedIds: [], choiceSelections: {} });
  assert.equal(result.contents.grades.length, 3);
  assert.deepEqual(result.contents.grades[0], { criteria: "Class Standing", grade_source: "Deliverables score" });
  result.contents.grades[0].grade_source = "Course-specific activities";
  const saved = resolve({ structure: oldStructure, contents: result.contents, previousSnapshot: result.snapshot, selectedIds: [], choiceSelections: {} });
  assert.equal(saved.contents.grades[0].grade_source, "Course-specific activities");
});

test("stacked curriculum matrix keeps template cells once and does not manage course outcomes", () => {
  const matrix = { variables: [], lockedFields: [], loops: [{
    name: "alignment",
    binding: "constructive_alignment",
    valueSource: "program",
    outcomeLayout: "stacked_cell",
    source: { tableBlockId: "tbl_alignment", templateRowIndex: 2, rowSpan: 1 },
    fields: [
      { name: "core_values", cellIndex: 0, valueSource: "template", locked: true },
      { name: "ilos", cellIndex: 1, valueSource: "template", locked: true },
      { name: "peos", cellIndex: 2, valueSource: "template", locked: true },
      { name: "pos", cellIndex: 3, binding: "program_outcomes", valueSource: "program" },
      { name: "cos", cellIndex: 4, binding: "course_outcomes", valueSource: "user" },
    ],
  }] };
  hydrateLoopDefaults(matrix, { sections: [{
    blockId: "tbl_alignment",
    type: "table",
    fullRows: [
      ["Intended Learning Outcomes", "", "", "", ""],
      ["Core Values", "Institutional Learning Outcomes", "Program Educational Objectives", "Program Outcomes", "Course Outcomes"],
      ["Core text", "ILO1: Template text", "PEO1: Template text", "PO1: Uploaded example", "CO1: Uploaded example"],
    ],
  }] });
  const normalizedMatrix = normalizeValueSources(matrix);
  assert.deepEqual(normalizedMatrix.loops[0].templateRows[0], {
    core_values: "Core text",
    ilos: "ILO1: Template text",
    peos: "PEO1: Template text",
    pos: "PO1: Uploaded example",
    cos: "CO1: Uploaded example",
  });
  const initial = resolve({
    structure: normalizedMatrix,
    contents: {},
    selectedIds: ["a", "b"],
    choiceSelections: {},
  });
  assert.equal(initial.contents.alignment.length, 1);
  assert.equal(initial.contents.alignment[0].core_values, "Core text");
  assert.equal(initial.contents.alignment[0].ilos, "ILO1: Template text");
  assert.equal(initial.contents.alignment[0].peos, "PEO1: Template text");
  assert.match(initial.contents.alignment[0].pos, /<strong>PO1:<\/strong> Outcome a/);
  assert.match(initial.contents.alignment[0].pos, /<strong>PO2:<\/strong> Outcome b/);
  assert.equal(initial.contents.alignment[0].cos, "");
  assert.deepEqual(Object.keys(initial.snapshot.managedValues.alignment[0]), ["pos"]);

  const edited = { ...initial.contents, alignment: [{
    ...initial.contents.alignment[0],
    core_values: "Forged core",
    ilos: "Forged ILO",
    peos: "Forged PEO",
    cos: "AI generated COs",
  }] };
  const saved = resolve({
    structure: normalizedMatrix,
    contents: edited,
    previousSnapshot: initial.snapshot,
    selectedIds: ["a", "b"],
    choiceSelections: {},
  });
  assert.equal(saved.contents.alignment[0].core_values, "Core text");
  assert.equal(saved.contents.alignment[0].ilos, "ILO1: Template text");
  assert.equal(saved.contents.alignment[0].peos, "PEO1: Template text");
  assert.equal(saved.contents.alignment[0].cos, "AI generated COs");

  const newerTemplate = structuredClone(normalizedMatrix);
  newerTemplate.loops[0].templateRows[0].ilos = "Later template revision";
  const historical = applySnapshot(saved.contents, newerTemplate, saved.snapshot);
  assert.equal(historical.alignment[0].ilos, "ILO1: Template text");
  assert.equal(historical.alignment[0].cos, "AI generated COs");
});

test("explicit grading column and row mappings preserve edited criteria", () => {
  const mapped = normalizeValueSources({ variables: [], loops: [{ name: "grades", binding: "grading_system",
    gradingRowBindings: ["classStanding", "examination", "project", "total"],
    valueSource: "grading", fields: [{ name: "weight", label: "Weight", binding: "grading_percentage", cellIndex: 0 },
      { name: "activities", label: "Activities", binding: "grading_criteria", cellIndex: 1 }],
    templateRows: [{ activities: "Class Standing (Journal)", weight: "50%" }, { activities: "Examination", weight: "30%" }, { activities: "Project", weight: "20%" }, { activities: "TOTAL", weight: "100%" }],
  }] });
  assert.equal(mapped.loops[0].fields[1].locked, false);
  const initial = resolve({ structure: mapped, selectedIds: [], choiceSelections: {} });
  initial.contents.grades[0].activities = "Class Standing (Research journal)";
  const saved = resolve({ structure: mapped, contents: initial.contents, previousSnapshot: initial.snapshot,
    selectedIds: [], choiceSelections: {}, context: { grading: courseGrading([{ type: "LAB", hours: 3 }]) } });
  assert.equal(saved.contents.grades[0].weight, "40%");
  assert.equal(saved.contents.grades[0].activities, "<strong>Class Standing</strong> (Research journal)");
});

const structure = {
  variables: [
    { name: "chair", binding: "program_chair_name", valueSource: "program" },
    { name: "formula", binding: "grading_computation", valueSource: "grading", richText: true,
      gradingTemplate: '<p style="line-height:12pt"><strong>COMPUTATION FOR FINAL MIDTERM GRADE</strong></p><p>Class Standing ({{grading.classStanding}}) + Examination ({{grading.examination}}) + Project ({{grading.project}})</p><p>Must obtain at least 75%</p>' },
    { name: "sdgs", binding: "sdg_focus", valueSource: "choice", required: true },
  ],
  loops: [
    { name: "outcomes", fields: [
      { name: "po", binding: "program_outcomes", valueSource: "program" },
      { name: "pi", binding: "program_indicators", valueSource: "program" },
      { name: "activity", valueSource: "user" },
    ] },
    { name: "weights", binding: "grading_system", valueSource: "grading", gradingRowBindings: ["classStanding", "examination", "project", "total"], fields: [
      { name: "criterion", binding: "grading_criteria", cellIndex: 0 }, { name: "percentage", binding: "grading_percentage", cellIndex: 1 },
    ], templateRows: [{ criterion: "Class Standing", percentage: "50%" }, { criterion: "Examination", percentage: "30%" }, { criterion: "Project", percentage: "20%" }, { criterion: "TOTAL", percentage: "100%" }] },
  ],
};
const outcomes = ["a", "b"].map((id, index) => ({
  id, code: `PO${index + 4}`, text: `Outcome ${id}`,
  indicators: [{ id: `${id}-pi`, code: `PI${index + 4}`, text: `Indicator ${id}` }],
}));
function resolve(overrides = {}) {
  return resolveStandardFields({
    structure, contents: {}, selectedIds: ["a", "b"], choiceSelections: { sdgs: ["SDG4"] },
    context: {
      programId: "cs", revision: "r1", outcomes, readiness: [],
      grading: courseGrading([]), signatories: { programChair: { name: "CS Chair" } },
      choiceCatalogs: [{ key: "sdg", selectionMode: "multiple", options: [{ id: "SDG4", label: "Quality Education" }] }],
      ...overrides.context,
    },
    ...Object.fromEntries(Object.entries(overrides).filter(([key]) => key !== "context")),
  });
}

test("non-lab and positive lab hours produce matching tables and formulas", () => {
  for (const [classes, weights, standing, project] of [
    [[], ["50%", "30%", "20%", "100%"], "0.50", "0.20"],
    [[{ type: "LAB", hours: 3 }], ["40%", "30%", "30%", "100%"], "0.40", "0.30"],
  ]) {
    const grading = courseGrading(classes);
    const result = resolve({ context: { grading } });
    assert.deepEqual(result.contents.weights.map(row => row.percentage), weights);
    assert.match(result.contents.formula, new RegExp(`Class Standing \\(${standing}\\)`));
    assert.match(result.contents.formula, new RegExp(`Project \\(${project}\\)`));
    assert.match(result.contents.formula, /at least 75%/);
    assert.match(result.contents.formula, /<strong>COMPUTATION FOR FINAL MIDTERM GRADE<\/strong>/);
    assert.match(result.contents.formula, /line-height:12pt/);

  }
  assert.equal(courseGrading([{ type: "LAB", hours: 0 }]).type, "NON_LAB");
});

test("selection renumbers PO/PI display while stable identities preserve authored cells", () => {
  const initial = resolve();
  initial.contents.outcomes[0].activity = "Authored for A";
  initial.contents.outcomes[1].activity = "Authored for B";
  const reordered = resolve({ contents: initial.contents, previousSnapshot: initial.snapshot, selectedIds: ["b", "a"] });
  assert.deepEqual(reordered.snapshot.rowIdentities.outcomes, ["b", "a"]);
  assert.equal(reordered.contents.outcomes[0].po, "<p><strong>PO1:</strong> Outcome b</p>");
  assert.equal(reordered.contents.outcomes[0].pi, "<p><strong>PI1:</strong> Indicator b</p>");
  assert.equal(reordered.contents.outcomes[0].activity, "Authored for B");
  assert.equal(reordered.contents.outcomes[1].activity, "Authored for A");
  assert.equal(reordered.snapshot.selectedProgramOutcomes[0].catalogCode, "PO5");
});

test("removed catalog outcomes retain authored cells and identities across repeated saves", () => {
  const initial = resolve();
  initial.contents.outcomes[1].activity = "Keep removed outcome work";
  const removed = resolve({ contents: initial.contents, previousSnapshot: initial.snapshot, context: { outcomes: outcomes.slice(0, 1) } });
  const savedAgain = resolve({ contents: removed.contents, previousSnapshot: removed.snapshot, context: { outcomes: outcomes.slice(0, 1) } });
  assert.deepEqual(savedAgain.snapshot.rowIdentities.outcomes, ["a", "b"]);
  assert.equal(savedAgain.contents.outcomes[1].activity, "Keep removed outcome work");
  assert.match(savedAgain.snapshot.readiness.join(" "), /no longer/);
});

test("snapshot merging restores catalog values while keeping user-authored cells", () => {
  const initial = resolve();
  const contents = { ...initial.contents, chair: "Authored chair", outcomes: initial.contents.outcomes.map(row => ({ ...row, po: "Forged PO", activity: "Authored" })) };
  const frozen = applySnapshot(contents, structure, initial.snapshot);
  // Managed catalog values are curriculum-owned; only user-authored cells survive.
  assert.equal(frozen.chair, "CS Chair");
  assert.equal(frozen.outcomes[0].po, "<p><strong>PO1:</strong> Outcome a</p>");
  assert.equal(frozen.outcomes[0].activity, "Authored");
});

test("snapshot merging restores catalog values even when their fields were edited", () => {
  const initial = resolve();
  const lockedStructure = {
    ...structure,
    variables: structure.variables.map(field => field.name === "chair" ? { ...field, locked: true } : field),
    loops: structure.loops.map(loop => loop.name === "outcomes" ? { ...loop, fields: loop.fields.map(field =>
      field.name === "activity" ? { ...field, valueSource: "course", locked: true } : field) } : loop),
  };
  const snapshot = { ...initial.snapshot, managedValues: { ...initial.snapshot.managedValues,
    outcomes: initial.snapshot.managedValues.outcomes.map(row => ({ ...row, activity: "Managed activity" })) } };
  const contents = { ...initial.contents, chair: "Edited chair", outcomes: initial.contents.outcomes.map(row =>
    ({ ...row, pi: "Edited indicator", activity: "Edited activity" })) };
  const frozen = applySnapshot(contents, lockedStructure, snapshot, initial.snapshot);
  // Catalog values win for every managed source; locked flags do not turn an
  // edited cell into authored content.
  assert.equal(frozen.chair, "CS Chair");
  assert.equal(frozen.outcomes[0].pi, initial.snapshot.managedValues.outcomes[0].pi);
  assert.equal(frozen.outcomes[0].activity, "Managed activity");
});

test("choices resolve labels, reject unknown fields and mark retired options incomplete", () => {
  assert.equal(resolve().contents.sdgs, "(4) Quality Education");
  assert.throws(() => resolve({ choiceSelections: { invented: ["SDG4"] } }), /Unknown selection field/);
  const retired = resolve({ choiceSelections: { sdgs: ["SDG5"] } });
  assert.equal(retired.contents.sdgs, "");
  assert.match(retired.snapshot.readiness.join(" "), /Choose current options/);
  assert.throws(() => resolve({ choiceSelections: { sdgs: ["SDG4", "SDG5"] }, context: {
    choiceCatalogs: [{ key: "sdg", selectionMode: "single", options: [] }],
  } }), /only one option/);
});

test("fixed template content remains the fallback when a mapped list has no options selected", () => {
  for (const fallback of ["template", undefined]) {
    const templateStructure = {
      ...structure,
      variables: structure.variables.map(field => field.name === "sdgs"
        ? { ...field, locked: true, required: false, choiceFallbackSource: fallback }
        : field),
    };
    const result = resolve({
      structure: templateStructure,
      contents: { sdgs: "SDG 4: Quality Education" },
      choiceSelections: {},
      context: { choiceCatalogs: [] },
    });
    assert.equal(result.contents.sdgs, "SDG 4: Quality Education");
    assert.doesNotMatch(result.snapshot.readiness.join(" "), /Configure a selection list/);
  }
  const requiredWithoutOptions = resolve({
    structure: {
      ...structure,
      variables: structure.variables.map(field => field.name === "sdgs"
        ? { ...field, locked: true, required: true, choiceFallbackSource: "template" }
        : field),
    },
    contents: { sdgs: "SDG 4: Quality Education" },
    choiceSelections: {},
    context: { choiceCatalogs: [] },
  });
  assert.equal(requiredWithoutOptions.contents.sdgs, "SDG 4: Quality Education");
  assert.doesNotMatch(requiredWithoutOptions.snapshot.readiness.join(" "), /Configure a selection list/);
});
