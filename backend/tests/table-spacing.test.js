const test = require("node:test");
const assert = require("node:assert/strict");

const {
  ensureTableSeparation,
  ensureTableSeparationInContents,
} = require("../src/modules/ai/generation/table-spacing");

const table = "<table><tbody><tr><td>Cell</td></tr></tbody></table>";

test("adds one blank paragraph after each table", () => {
  const output = ensureTableSeparation(`<p>Heading</p>${table}<p>Next heading</p>${table}`);
  assert.ok(output.includes(`</table><p></p><p>Next heading</p>`));
  assert.ok(output.endsWith(`</table><p></p>`));
  assert.equal((output.match(/<p><\/p>/g) ?? []).length, 2);
});

test("does not duplicate an existing blank paragraph", () => {
  const output = ensureTableSeparation(`${table}<p></p><p>Next heading</p>`);
  assert.equal((output.match(/<p><\/p>/g) ?? []).length, 1);
});

test("treats br and nbsp paragraphs as blank separators", () => {
  const br = ensureTableSeparation(`${table}<p><br></p><p>Next</p>`);
  const nbsp = ensureTableSeparation(`${table}<p>&nbsp;</p><p>Next</p>`);
  assert.equal((br.match(/<p><br\s*\/?><\/p>/g) ?? []).length, 1);
  assert.doesNotMatch(br, /<p><\/p>/);
  assert.equal((nbsp.match(/<p>(?:&nbsp;|\u00a0)<\/p>/g) ?? []).length, 1);
  assert.doesNotMatch(nbsp, /<p><\/p>/);
});

test("keeps non-table HTML unchanged", () => {
  const html = "<p>No table here.</p><ul><li>Item</li></ul>";
  assert.equal(ensureTableSeparation(html), html);
});

test("applies only to string variables that contain tables", () => {
  const structure = {
    variables: [{ name: "rubric" }, { name: "notes" }],
    loops: [{ name: "matrix" }],
  };
  const contents = {
    rubric: `${table}<p>Next</p>`,
    notes: "<p>No table.</p>",
    matrix: [{ cell: table }],
  };
  const output = ensureTableSeparationInContents(contents, structure);
  assert.ok(output.rubric.includes(`</table><p></p><p>Next</p>`));
  assert.equal(output.notes, contents.notes);
  assert.equal(output.matrix, contents.matrix);
  assert.equal(contents.rubric, `${table}<p>Next</p>`);
});
