const test = require("node:test");
const assert = require("node:assert/strict");
const { findRubricStructureErrors, findPartialRowDefects } = require("../src/modules/ai/generation/output-quality");
const { pickFormulaHostKey } = require("../src/modules/ai/llm/prompts");
const { validateProposal } = require("../src/modules/ai/generation/proposal-service");
const table = "<table><thead><tr><th>Criterion</th><th>Rating</th></tr></thead><tbody><tr><td>Evidence</td><td>Measurable descriptor</td></tr></tbody></table>";
const structure = { variables: [{ name: "renamed_region", label: "A completely different title", semantic: { id: "rubric-id", role: "rubric", confirmed: true }, source: { regionTables: ["table-a", "table-b"] } }], loops: [] };

test("empty generated tables trigger quality retry regardless of table name", () => {
  assert.deepEqual(findPartialRowDefects({ opaque_table: [] }, [{ name: "opaque_table", minRows: 1, fields: ["opaque_column"] }]),
    [{ key: "opaque_table", rowIndex: -1 }]);
});

test("rubric structure follows semantic metadata and the uploaded table count", () => {
  const contents = { renamed_region: `<h3>Assessment A</h3>${table}<h3>Assessment B</h3>${table}` };
  assert.deepEqual(findRubricStructureErrors(contents, structure), []);
  assert.equal(findRubricStructureErrors({ renamed_region: `<h3>A</h3>${table}` }, structure).length, 1);
});
test("rubric titles accept bold paragraphs and normal editor wrappers", () => {
  for (const title of ["<p><strong>A</strong></p>", "<p><b>A</b></p>",
    '<p style="font-weight:700"><span>A</span></p>', "<strong>A</strong>", "<h2>A</h2>"]) {
    const html = `<div><p><br></p><!-- editor wrapper -->${title}<section>${table}</section><p>&nbsp;</p><article>${title}${table}</article></div>`;
    assert.deepEqual(findRubricStructureErrors({ renamed_region: html }, structure), []);
  }
});
test("partially bold prose and non-text decorations are not rubric titles", () => {
  for (const invalid of ['<p><strong>Introduction:</strong> Description outside the rubric.</p>', '<p><img src="x"></p>', '<h3></h3>']) {
    const errors = findRubricStructureErrors({ renamed_region: `${invalid}${table}<h3>B</h3>${table}` }, structure);
    assert.equal(errors.length, 1);
  }
});
test("rubric feedback identifies missing titles, missing tables and count mismatches", () => {
  assert.match(findRubricStructureErrors({ renamed_region: `${table}<h3>B</h3>${table}` }, structure)[0], /Table 1 has no preceding title/);
  assert.match(findRubricStructureErrors({ renamed_region: `<h3>A</h3><p>Description</p>${table}<h3>B</h3>${table}` }, structure)[0], /Rubric 1 has a title without its following table/);
  assert.match(findRubricStructureErrors({ renamed_region: `<h3>A</h3>${table}` }, structure)[0], /Found 1 rubric tables; the template expects 2/);
});
test("explicitly authorized rubric replacement can change the template's default group count", () => {
  const current = { renamed_region: `<h3>A</h3>${table}<h3>B</h3>${table}` };
  for (const count of [1, 3]) {
    const replacement = Array.from({ length: count }, (_, index) => `<h3>Rubric ${index + 1}</h3>${table}`).join("");
    const validation = validateProposal({ requiresClarification: false, groups: [{
      id: "authorized-rubric-replacement", targetSection: "renamed_region", operation: "REGENERATE",
      authorization: { mode: "section_text", targetSection: "renamed_region" }, changes: replacement,
    }] }, current, { structure });
    assert.equal(validation.valid, true, validation.errors.join(" "));
  }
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
