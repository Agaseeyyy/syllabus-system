const test = require("node:test");
const assert = require("node:assert/strict");
const { applyRubricStructureEdit } = require("../src/modules/ai/generation/rubric-structure-edit");

test("criterion additions preserve an empty auxiliary score cell", () => {
  const source = '<table><tr><th rowspan="2">Criteria</th><th colspan="2">Rating</th><th rowspan="2">Score</th></tr><tr><th>20</th><th>10</th></tr><tr><td>Research</td><td>Complete</td><td>Partial</td><td></td></tr></table>';
  const result = applyRubricStructureEdit(source, {
    tableIndex: 0, headerRowIndex: 1, criterionRowIndices: [2], mode: "html_append_criteria", minimumAdditions: 1,
  }, { criteria: [{ criterionName: "Timeliness", descriptors: { 20: "On time", 10: "Late" } }] });
  assert.equal(result, source.replace('</table>', '<tr><td>Timeliness</td><td>On time</td><td>Late</td><td></td></tr></table>'));
});
