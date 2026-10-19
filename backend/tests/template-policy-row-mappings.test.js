"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { completePolicyRowMappings } = require("../src/modules/templates/analysis/policy-row-mappings");
const { normalizeValueSources } = require("../src/modules/templates/structure/value-sources");
const { withSemanticMappings, confirmSemanticMappings } = require("../src/modules/templates/structure/semantic-mappings");

test("legacy aggregate source rows survive selected-PO prefilling without requiring a saved layout flag", () => {
  for (const rowSpan of [undefined, 1]) {
    const matrix = { name: "opaque", source: { tableBlockId: "tbl_1", rowSpan }, templateRows: [{ a: "Institution", b: "Source outcomes" }], fields: [
      { name: "a", semantic: { id: "institution", role: "institutional_learning_outcome", confirmed: true }, valueSource: "template" },
      { name: "b", binding: "program_outcomes", valueSource: "program" },
    ] };
    assert.equal(normalizeValueSources({ loops: [matrix] }).loops[0].outcomeLayout, "stacked_cell");
    assert.equal(normalizeValueSources({ loops: [{ ...matrix, templateRows: [{ a: "One" }, { a: "Two" }] }] }).loops[0].outcomeLayout, undefined);
    assert.equal(normalizeValueSources({ loops: [{ ...matrix, fields: [{ name: "b", binding: "program_outcomes" }, { name: "c", binding: "program_indicators" }] }] }).loops[0].outcomeLayout, undefined);
  }
});

test("automatic policy columns cannot leak into another table regardless of field wording", () => {
  for (const [binding, sectionRole] of [["grading_description", "alignment"], ["requirement_timeframe", "learning_plan"], ["grading_percentage", "generic"]]) {
    const result = withSemanticMappings({ loops: [{ name: "opaque", semantic: { id: "table", role: sectionRole, confirmed: false }, fields: [{ name: "z", label: "Details", binding, valueSource: "grading", locked: true }] }] });
    assert.equal(result.loops[0].fields[0].semantic.role, "generic");
    assert.equal(result.loops[0].fields[0].valueSource, "user");
    assert.equal(result.loops[0].fields[0].locked, false);
  }
});

test("unconfirmed incompatible semantic suggestions are corrected while explicit choices remain guarded", () => {
  const structure = { loops: [{ name: "opaque", semantic: { id: "table", role: "alignment", confirmed: false }, fields: [{ name: "z", binding: "grading_description", semantic: { id: "field", role: "grading_description", confirmed: false } }] }] };
  const corrected = withSemanticMappings(structure);
  assert.equal(corrected.loops[0].fields[0].semantic.role, "generic");
  assert.equal(corrected.loops[0].fields[0].semantic.id, "field");
  structure.loops[0].fields[0].semantic.confirmed = true;
  assert.equal(withSemanticMappings(structure).loops[0].fields[0].semantic.role, "grading_description");
});

test("reanalysis keeps a cell semantic ID but resets confirmation when its role changes", () => {
  const previous = { loops: [{
    name: "alignment",
    source: { tableBlockId: "tbl_1", templateRowIndex: 2 },
    semantic: { id: "11111111-1111-4111-8111-111111111111", role: "curriculum_matrix", confirmed: true },
    fields: [{ name: "peos", cellIndex: 2, binding: "program_outcomes",
      semantic: { id: "22222222-2222-4222-8222-222222222222", role: "program_outcome", confirmed: true } }],
  }] };
  const current = { loops: [{
    name: "alignment",
    source: { tableBlockId: "tbl_1", templateRowIndex: 2 },
    binding: "constructive_alignment",
    semanticRole: "curriculum_matrix",
    fields: [{ name: "peos", cellIndex: 2, binding: "user_input", valueSource: "template",
      semanticRole: "program_educational_objective", locked: true }],
  }] };
  const mapped = withSemanticMappings(current, previous);
  assert.equal(mapped.loops[0].fields[0].semantic.id, "22222222-2222-4222-8222-222222222222");
  assert.equal(mapped.loops[0].fields[0].semantic.role, "program_educational_objective");
  assert.equal(mapped.loops[0].fields[0].semantic.confirmed, false);
});

test("confirmed matrix column roles set canonical ownership and bindings", () => {
  const structure = { variables: [], loops: [{
    name: "alignment",
    binding: "constructive_alignment",
    semantic: { id: "11111111-1111-4111-8111-111111111111", role: "curriculum_matrix", confirmed: true },
    fields: [
      ["core", "core_value", "program_outcomes", "program"],
      ["ilos", "institutional_learning_outcome", "program_outcomes", "program"],
      ["peos", "program_educational_objective", "program_outcomes", "program"],
      ["pos", "program_outcome", "user_input", "template"],
      ["cos", "course_outcome", "course_outcomes", "course"],
    ].map(([name, role, binding, valueSource], index) => ({
      name, label: name, cellIndex: index, binding, valueSource, locked: role === "program_outcome",
      semantic: { id: `22222222-2222-4222-8222-00000000000${index + 1}`, role, confirmed: false },
    })),
  }] };
  const saved = confirmSemanticMappings(structure);
  const fields = saved.loops[0].fields;
  assert.deepEqual(fields.map(field => [field.binding, field.valueSource, field.locked]), [
    ["user_input", "template", true],
    ["user_input", "template", true],
    ["user_input", "template", true],
    ["program_outcomes", "program", true],
    ["course_outcomes", "user", false],
  ]);
  const normalized = normalizeValueSources({ variables: [], loops: saved.loops });
  assert.equal(normalized.loops[0].fields[4].valueSource, "user");
});

test("saving analysis corrects an automatic Details policy role in an alignment table", () => {
  const structure = { variables: [], loops: [{ name: "opaque", label: "Alignment matrix", semantic: { id: "11111111-1111-4111-8111-111111111111", role: "alignment", confirmed: false }, fields: [{ name: "details", label: "Details", locked: false, cellIndex: 0, binding: "grading_description", semantic: { id: "22222222-2222-4222-8222-222222222222", role: "grading_description", confirmed: false } }] }] };
  const saved = confirmSemanticMappings(structure);
  assert.equal(saved.loops[0].fields[0].semantic.role, "generic");
  assert.equal(saved.loops[0].fields[0].semantic.confirmed, true);
  structure.loops[0].fields[0].semantic.confirmed = true;
  assert.throws(() => confirmSemanticMappings(structure), /mapping does not match/);
});

test("requirements bindings survive normalization before row hydration", () => {
  const structure = { loops: [{ name: "opaque", binding: "course_requirements", requirementRowBindings: ["midterm", "final"], fields: [{ name: "unknown", binding: "requirement_period" }] }] };
  assert.deepEqual(normalizeValueSources(structure).loops[0].requirementRowBindings, ["midterm", "final"]);
});

test("semantic completion maps unfamiliar labels and reversed row order without changing existing mappings", async () => {
  const structure = { loops: [{ name: "unrelated_key", label: "任意名称", semantic: { id: "stable", role: "course_requirements" }, fields: [{ name: "z", semantic: { role: "requirement_period" } }], templateRows: [{ z: "Closing assessment" }, { z: "Halfway review" }, { z: "Note" }], requirementRowBindings: [null, null, "template"] }, { name: "time_frame", semantic: { id: "other", role: "learning_plan" }, fields: [], templateRows: [{ z: "Week 1" }] }] };
  let calls = 0;
  await completePolicyRowMappings(structure, { modelOptions: {}, callText: async args => {
    calls++;
    assert.ok(args.prompt.includes("Closing assessment"));
    assert.ok(!args.prompt.includes("Week 1"));
    return { text: JSON.stringify({ rows: [{ id: "stable:1", binding: "midterm" }, { id: "stable:0", binding: "final" }, { id: "stable:2", binding: "template" }] }) };
  } });
  assert.equal(calls, 1);
  assert.deepEqual(structure.loops[0].requirementRowBindings, ["final", "midterm", "template"]);
  assert.equal(structure.loops[1].requirementRowBindings, undefined);
});

test("separate grading descriptions make category cells managed regardless of header wording", () => {
  const structure = normalizeValueSources({ loops: [{ name: "opaque", binding: "grading_system", valueSource: "grading", fields: [
    { name: "a", label: "Anything", binding: "grading_criteria", semantic: { id: "category-id", role: "grading_criteria", confirmed: true } },
    { name: "b", label: "Something else", binding: "grading_description" },
  ] }] });
  const [category, description] = structure.loops[0].fields;
  assert.equal(category.binding, "grading_category");
  assert.equal(category.semantic.id, "category-id");
  assert.equal(category.semantic.role, "grading_category");
  assert.equal(category.semantic.confirmed, false);
  assert.equal(category.valueSource, "grading");
  assert.equal(description.valueSource, "user");
  const combined = normalizeValueSources({ loops: [{ binding: "grading_system", valueSource: "grading", fields: [{ name: "a", binding: "grading_criteria" }] }] });
  assert.equal(combined.loops[0].fields[0].binding, "grading_criteria");
  assert.equal(combined.loops[0].fields[0].valueSource, "user");
});

test("merged requirement tasks inherit their mapped period and static guesses get context", async () => {
  const loop = { name: "opaque", binding: "course_requirements", semantic: { id: "stable", role: "course_requirements" },
    fields: [{ name: "p", binding: "requirement_period" }, { name: "t", binding: "requirement_tasks" }],
    templateRows: [{ p: "Halfway", t: "Build" }, { p: "", t: "Practice" }, { p: "Closing", t: "Demonstrate" }, { p: "", t: "Participate" }],
    requirementPeriodContinuations: [false, true, false, true],
    requirementRowBindings: ["midterm", "template", "template", "template"],
  };
  await completePolicyRowMappings({ loops: [loop] }, { modelOptions: {}, callText: async ({ prompt }) => {
    assert.ok(prompt.includes('"tableRows"'));
    const request = JSON.parse(prompt.slice(0, prompt.indexOf("\nJSON SCHEMA:")));
    assert.deepEqual(request.rows.map(row => row.id), ["stable:2"]);
    assert.deepEqual(request.rows[0].periodContinuations, [false, true, false, true]);
    return { text: JSON.stringify({ rows: [{ id: "stable:2", binding: "final" }] }) };
  } });
  assert.deepEqual(loop.requirementRowBindings, ["midterm", "midterm", "final", "final"]);
});

test("completion retries invalid addresses and preserves ambiguous mappings as null", async () => {
  const structure = { loops: [{ semantic: { id: "stable", role: "grading_system" }, fields: [], templateRows: [{ z: "Ambiguous" }] }] };
  let calls = 0;
  await completePolicyRowMappings(structure, { modelOptions: {}, callText: async () => ({ text: JSON.stringify({ rows: [{ id: ++calls === 1 ? "wrong" : "stable:0", binding: null }] }) }) });
  assert.equal(calls, 2);
  assert.deepEqual(structure.loops[0].gradingRowBindings, [null]);
});
