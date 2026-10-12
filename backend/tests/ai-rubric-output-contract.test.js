const test = require("node:test");
const assert = require("node:assert/strict");
const { findRubricStructureErrors } = require("../src/modules/ai/generation/output-quality");
const { pickFormulaHostKey } = require("../src/modules/ai/llm/prompts");
const table = "<table><thead><tr><th>Criterion</th><th>Rating</th></tr></thead><tbody><tr><td>Evidence</td><td>Measurable descriptor</td></tr></tbody></table>";
const structure = { variables: [{ name: "renamed_region", label: "A completely different title", semantic: { id: "rubric-id", role: "rubric", confirmed: true }, source: { regionTables: ["table-a", "table-b"] } }], loops: [] };

test("rubric structure follows semantic metadata and the uploaded table count", () => {
  const contents = { renamed_region: `<h3>Assessment A</h3>${table}<h3>Assessment B</h3>${table}` };
  assert.deepEqual(findRubricStructureErrors(contents, structure), []);
  assert.equal(findRubricStructureErrors({ renamed_region: `<h3>A</h3>${table}` }, structure).length, 1);
});
test("rubric titles and tables are allowed; introductions and trailing formulas are rejected by HTML structure", () => {
  const valid = `<h3>A</h3>${table}<h3>B</h3>${table}`;
  for (const extra of ["<p>Project description</p>", "<p>FG = Class Standing + Exam + Project</p>", "<p>Passing threshold: 75%</p>"]) {
    assert.equal(findRubricStructureErrors({ renamed_region: extra + valid }, structure).length, 1);
    assert.equal(findRubricStructureErrors({ renamed_region: valid + extra }, structure).length, 1);
  }
});
test("unmapped prose and unrelated section shapes do not inherit the rubric contract", () => {
  assert.deepEqual(findRubricStructureErrors({ renamed_region: "Ordinary prose" }, { variables: [{ name: "renamed_region", label: "rubric" }] }), []);
});
test("grading formulas never fall back into assessment or requirements based on their names", () => {
  assert.equal(pickFormulaHostKey({ structure: { variables: [
    { name: "course_assessment_measures", semantic: { role: "rubric", confirmed: true } },
    { name: "course_requirements" },
    { name: "mapped_formula", binding: "grading_computation", valueSource: "grading", locked: true },
  ] }, lockedFields: { mapped_formula: "Existing formula" } }), null);
});
test("an editable computation host is resolved by its mapping, regardless of the label", () => {
  const mapped = { variables: [{ name: "opaque_field", label: "Anything", binding: "grading_computation" }], loops: [] };
  assert.equal(pickFormulaHostKey({ structure: mapped, lockedFields: {} }), "opaque_field");
  assert.equal(pickFormulaHostKey({ structure: mapped, lockedFields: {}, includeKeys: ["other"] }), null);
});
