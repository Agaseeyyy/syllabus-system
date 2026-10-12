"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { completePolicyRowMappings } = require("../src/modules/templates/analysis/policy-row-mappings");
const { normalizeValueSources } = require("../src/modules/templates/structure/value-sources");
const { withSemanticMappings, confirmSemanticMappings } = require("../src/modules/templates/structure/semantic-mappings");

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
    return { text: JSON.stringify({ rows: [{ id: "stable:1", binding: "midterm" }, { id: "stable:0", binding: "final" }] }) };
  } });
  assert.equal(calls, 1);
  assert.deepEqual(structure.loops[0].requirementRowBindings, ["final", "midterm", "template"]);
  assert.equal(structure.loops[1].requirementRowBindings, undefined);
});

test("completion retries invalid addresses and preserves ambiguous mappings as null", async () => {
  const structure = { loops: [{ semantic: { id: "stable", role: "grading_system" }, fields: [], templateRows: [{ z: "Ambiguous" }] }] };
  let calls = 0;
  await completePolicyRowMappings(structure, { modelOptions: {}, callText: async () => ({ text: JSON.stringify({ rows: [{ id: ++calls === 1 ? "wrong" : "stable:0", binding: null }] }) }) });
  assert.equal(calls, 2);
  assert.deepEqual(structure.loops[0].gradingRowBindings, [null]);
});
