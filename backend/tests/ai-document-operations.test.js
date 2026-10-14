const test = require("node:test");
const assert = require("node:assert/strict");
const { buildOperationDocument, descendants, parse, tableGrid } = require("../src/modules/ai/generation/operation-document");
const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");

const definition = { name: "renamed", label: "Any heading", semantic: { id: "section-uuid", role: "generic", confirmed: true } };
const structure = { variables: [definition], loops: [] };
function setup(value, schema = structure) {
  const document = buildOperationDocument({ contents: { renamed: value }, structure: schema, keys: ["renamed"] });
  const operation = (kind, target, extra = {}) => ({ id: "op-1", kind, targetId: target.id, selectionIds: [], anchorId: null, position: "end", findText: null, mark: null, listType: null, count: 1, instruction: "Requested edit", dependsOn: [], ...extra });
  const apply = (operations, values = []) => applyOperationGroup(value, { targetSection: "renamed", definition: schema.loops[0] ?? definition, operations }, { values }, schema);
  return { document, operation, apply, targets: [...document.targets.values()] };
}

test("text ranges preserve source markup and entity spelling", () => {
  const source = '<p class="original">A &amp; <strong>B</strong> remains.</p>';
  const { operation, apply, targets } = setup(source);
  const op = operation("replace_text", targets.find(t => t.kind === "block"), { findText: "B" });
  assert.equal(apply([op], [{ operationId: op.id, value: "C" }]), source.replace(">B<", ">C<"));
});

test("format and list operations produce actual document elements", () => {
  const a = setup("First\nSecond");
  assert.equal(a.apply([a.operation("set_list", a.document.sections[0], { listType: "unordered" })]), "<ul><li>First</li><li>Second</li></ul>");
  const b = setup("Preserve these words");
  assert.equal(b.apply([b.operation("format_text", b.document.sections[0], { findText: "these", mark: "bold" })]), "<p>Preserve <strong>these</strong> words</p>");
});

test("embedded insert retains auxiliary empty cells and all original rows", () => {
  const source = '<h3>Unchanged title</h3><table><tr><th>Criteria</th><th>Rating</th><th>Score</th></tr><tr><td>Research</td><td>Good</td><td></td></tr></table>';
  const { operation, apply, targets } = setup(source);
  const op = operation("insert_rows", targets.find(t => t.kind === "embedded_table"));
  const result = apply([op], [{ operationId: op.id, value: [["Timeliness", "On time", ""]] }]);
  assert.ok(result.startsWith(source.slice(0, -8)));
  const grid = tableGrid(descendants(parse(result), "table")[0]);
  assert.equal(grid.rows.length, 3);
  assert.equal(grid.width, 3);
});

test("regular row moves preserve identities and metadata; columns stay fixed", () => {
  const loop = { ...definition, fields: [{ name: "topic", semantic: { id: "field-uuid", role: "learning_content", confirmed: true } }] };
  const rows = [{ _rowId: "row-a", _sdgIds: "[4]", topic: "A" }, { _rowId: "row-b", _sdgIds: "[]", topic: "B" }];
  const { operation, apply, document } = setup(rows, { variables: [], loops: [loop] });
  const table = document.sections[0];
  assert.deepEqual(apply([operation("move_rows", table, { selectionIds: ["row-a"] })]), [rows[1], rows[0]]);
  assert.throws(() => apply([operation("insert_columns", table)]), /defined by the template/);
});

test("merged cell split and merge retain text and valid geometry", () => {
  const source = '<table><tr><td colspan="2">Keep me</td></tr><tr><td>A</td><td>B</td></tr></table>';
  const a = setup(source);
  const cell = a.targets.find(t => t.kind === "embedded_cell" && t.colspan === 2);
  const split = a.apply([a.operation("split_cell", cell)]);
  assert.equal(tableGrid(descendants(parse(split), "table")[0]).width, 2);
  assert.equal((split.match(/Keep me/g) ?? []).length, 1);
  const b = setup(split);
  const table = b.targets.find(t => t.kind === "embedded_table");
  const cells = b.targets.filter(t => t.kind === "embedded_cell" && t.row === 1);
  const merged = b.apply([b.operation("merge_cells", table, { selectionIds: cells.map(c => c.id) })]);
  assert.match(merged, /colspan="2"/);
  assert.match(merged, /A/); assert.match(merged, /B/);
});

test("removed targets and unmet dependencies are rejected", () => {
  const source = '<table><tr><td>A</td></tr><tr><td>B</td></tr></table>';
  const a = setup(source);
  const table = a.targets.find(t => t.kind === "embedded_table");
  const row = a.targets.find(t => t.kind === "embedded_row");
  const cell = a.targets.find(t => t.kind === "embedded_cell");
  const remove = a.operation("delete_rows", table, { selectionIds: [row.id] });
  const edit = a.operation("replace_text", cell, { id: "op-2" });
  assert.throws(() => a.apply([remove, edit], [{ operationId: edit.id, value: "C" }]), /removed/);
  assert.throws(() => a.apply([{ ...edit, dependsOn: ["missing"] }]), /dependent/);
});

test("embedded columns insert, move and delete while retaining original cell markup", () => {
  const source = '<table><colgroup><col style="width:30px"><col style="width:70px"></colgroup><tr><th>A</th><th>B</th></tr><tr><td><strong>One</strong></td><td><em>Two</em></td></tr></table>';
  const a = setup(source);
  const table = a.targets.find(t => t.kind === "embedded_table");
  const column = a.targets.find(t => t.kind === "embedded_column" && t.index === 0);
  const inserted = a.apply([a.operation("insert_columns", table, { anchorId: column.id, position: "after" })], [{ operationId: "op-1", value: [["New", "Three"]] }]);
  assert.equal(tableGrid(descendants(parse(inserted), "table")[0]).width, 3);
  assert.match(inserted, /<strong>One<\/strong>/); assert.match(inserted, /<em>Two<\/em>/);
  const b = setup(inserted);
  const moved = b.apply([b.operation("move_columns", b.targets.find(t => t.kind === "embedded_table"), { selectionIds: [b.targets.find(t => t.kind === "embedded_column").id] })]);
  const c = setup(moved);
  const removed = c.apply([c.operation("delete_columns", c.targets.find(t => t.kind === "embedded_table"), { selectionIds: [c.targets.find(t => t.kind === "embedded_column" && t.index === 0).id] })]);
  assert.equal(tableGrid(descendants(parse(removed), "table")[0]).width, 2);
  assert.match(removed, /<strong>One<\/strong>/); assert.match(removed, /<em>Two<\/em>/);
});

test("operation decisions retain structural prerequisites and cascade rejection", () => {
  const { reviewDocumentOperations } = require("../src/modules/ai/generation/operation-review");
  const a = setup("Original");
  const first = a.operation("insert_text", a.document.sections[0]);
  const second = a.operation("format_text", a.document.sections[0], { id: "op-2", dependsOn: [first.id], mark: "bold", findText: "Added" });
  const group = { targetSection: "renamed", authorization: { mode: "document_operations", operations: [first, second] }, changes: { values: [{ operationId: first.id, value: "Added" }] } };
  const accepted = reviewDocumentOperations({ group, decisions: [{ rowIndex: 0, field: first.id, decision: "accept" }] });
  assert.equal(accepted.staged, true);
  assert.equal(accepted.group.authorization.operations.length, 0);
  const rejected = reviewDocumentOperations({ group, decisions: [{ rowIndex: 0, field: first.id, decision: "reject" }] });
  assert.equal(rejected.complete, true);
  assert.equal(rejected.group.authorization.operations.length, 0);
  assert.equal(rejected.storedGroup.metadata.fieldReview['[0,"op-2"]'], "reject");
});

test("catalogue exposes table titles without using their wording as identity", () => {
  const html = '<p><strong>Any first title</strong></p><table><tr><td>Same</td></tr></table><h4>Renamable second title</h4><table><tr><td>Same</td></tr></table>';
  const a = setup(html);
  const b = setup(html.replace("Renamable second title", "Completely changed heading"));
  const tables = a.targets.filter(target => target.kind === "embedded_table");
  assert.equal(tables[1].public.contextBefore, "Renamable second title");
  assert.deepEqual(tables.map(target => target.id), b.targets.filter(target => target.kind === "embedded_table").map(target => target.id));
});

test("merged header row insertion rejects column IDs as row anchors", () => {
  const a = setup('<table><tr><th colspan="2">Rating</th></tr><tr><td>One</td><td>Two</td></tr></table>');
  const table = a.targets.find(target => target.kind === "embedded_table");
  const column = a.targets.find(target => target.kind === "embedded_column");
  assert.throws(() => a.apply([a.operation("insert_rows", table, { anchorId: column.id, position: "after" })], [{ operationId: "op-1", value: [["A", "B"]] }]), /existing row/);
});

test("list conversion preserves list items and never nests a list inside a paragraph", () => {
  const a = setup('<ol class="keep"><li><strong>First</strong></li><li>Second</li></ol>');
  const list = a.targets.find(target => target.kind === "block");
  assert.equal(a.apply([a.operation("set_list", list, { listType: "unordered" })]), '<ul class="keep"><li><strong>First</strong></li><li>Second</li></ul>');
  const b = setup('<p>First\nSecond</p>');
  assert.equal(b.apply([b.operation("set_list", b.targets.find(target => target.kind === "block"), { listType: "ordered" })]), '<ol><li>First</li><li>Second</li></ol>');
});

test("review of a linked section stages its final operation until atomic acceptance", () => {
  const { reviewDocumentOperations } = require("../src/modules/ai/generation/operation-review");
  const a = setup("Original");
  const operation = a.operation("replace_text", a.document.sections[0]);
  const group = { authorization: { operations: [operation] }, changes: { values: [{ operationId: operation.id, value: "New" }] } };
  const reviewed = reviewDocumentOperations({ group, decisions: [{ rowIndex: 0, field: operation.id, decision: "accept" }], stage: true });
  assert.equal(reviewed.complete, false);
  assert.equal(reviewed.group.authorization.operations.length, 0);
  assert.equal(reviewed.storedGroup.authorization.operations.length, 1);
});

test("review locations follow moved rows and anchor deleted rows to their old cells", () => {
  const { operationReviewMetadata } = require("../src/modules/ai/generation/operation-executor");
  const value = '<h4>Rubric</h4><table><tr><td>First</td><td>Descriptor</td></tr><tr><td>Last</td><td>Keep</td></tr></table>';
  const a = setup(value);
  const table = a.targets.find(target => target.kind === "embedded_table");
  const row = a.targets.find(target => target.kind === "embedded_row");
  const move = a.operation("move_rows", table, { selectionIds: [row.id] });
  const group = operation => ({ authorization: { targetSection: "renamed", definition, operations: [operation] }, changes: { values: [] } });
  const location = operationReviewMetadata(group(move), value, structure)[0].location;
  assert.deepEqual(location.before.path, [1, 0, 0, 0]);
  assert.deepEqual(location.after.path, [1, 0, 1, 0]);
  const removed = operationReviewMetadata(group({ ...move, kind: "delete_rows" }), value, structure)[0].location;
  assert.deepEqual(removed.before.path, [1, 0, 0, 0]);
  assert.equal(removed.after, null);
});
