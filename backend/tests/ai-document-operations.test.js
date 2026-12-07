const test = require("node:test");
const assert = require("node:assert/strict");
const { buildOperationDocument, descendants, parse, tableGrid } = require("../src/modules/ai/generation/operation-document");
const { applyOperationGroup, assertWeekChanges } = require("../src/modules/ai/generation/operation-executor");
const { weekSpanFrom } = require("../src/modules/ai/generation/delta-validator");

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

test("complete descriptor replacement retains its paragraph and inline styling", () => {
  const source = '<table><tr><td><p style="font-size:11pt"><span style="font-family:Arial"><strong>Old descriptor.</strong></span></p></td><td>Keep.</td></tr></table>';
  const a = setup(source);
  const cell = a.targets.find(target => target.kind === "embedded_cell");
  const replace = a.operation("replace_text", cell);
  assert.equal(a.apply([replace], [{ operationId: replace.id, value: "Observable descriptor." }]), source.replace("Old descriptor.", "Observable descriptor."));
});

test("complete block replacement removes stale inline formatting before applying requested marks", () => {
  const a = setup('<p><strong>CO1:</strong> Old statement.</p>');
  const block = a.targets.find(target => target.kind === "block");
  const replace = a.operation("replace_text", block);
  const output = a.apply([replace], [{ operationId: replace.id, value: {
    text: "CO1: New statement.",
    marks: [{ findText: "CO1:", mark: "bold" }],
  } }]);
  assert.equal(output, '<p><strong>CO1:</strong> New statement.</p>');
});

test("inserted criteria inherit the anchor styling instead of the following total row", () => {
  const a = setup('<table><tr><td><p style="font-size:11pt">Existing</p></td><td><p><span style="font-family:Arial">Descriptor</span></p></td></tr><tr><td colspan="2"><p><strong>Total</strong></p></td></tr></table>');
  const insert = a.operation("insert_rows", a.targets.find(target => target.kind === "embedded_table"), { anchorId: a.targets.find(target => target.kind === "embedded_row").id, position: "after" });
  const output = a.apply([insert], [{ operationId: insert.id, value: [["New criterion", "New descriptor"]] }]);
  assert.match(output, /<p style="font-size:11pt">New criterion<\/p>/);
  assert.match(output, /<span style="font-family:Arial">New descriptor<\/span>/);
  assert.match(output, /<td colspan="2"><p><strong>Total<\/strong><\/p><\/td>/);
});

test("column insertion at a grouped-header boundary extends the anchored group", () => {
  const a = setup('<table><tr><th rowspan="2">Category</th><th colspan="2">Levels</th><th rowspan="2">Score</th></tr><tr><th>2</th><th>1</th></tr><tr><td>Evidence</td><td>Complete</td><td>Partial</td><td>___</td></tr></table>');
  const insert = a.operation("insert_columns", a.targets.find(target => target.kind === "embedded_table"), { anchorId: a.targets.find(target => target.kind === "embedded_column" && target.index === 2).id, position: "after" });
  const output = a.apply([insert], [{ operationId: insert.id, value: [["", "0", "Missing"]] }]);
  const grid = tableGrid(descendants(parse(output), "table")[0]);
  assert.equal(grid.width, 5);
  assert.equal(grid.grid[0][3].colspan, 3);
  assert.equal(grid.grid[0][3].node, grid.grid[0][1].node);
  assert.equal(grid.grid[1][3].node.childNodes[0].value, "0");
  assert.match(output, />Missing</);
  assert.match(output, /<th rowspan="2">Score<\/th>/);
});

test("format and list operations produce actual document elements", () => {
  const a = setup("First\nSecond");
  assert.equal(a.apply([a.operation("set_list", a.document.sections[0], { listType: "unordered" })]), "<ul><li>First</li><li>Second</li></ul>");
  const b = setup("Preserve these words");
  assert.equal(b.apply([b.operation("format_text", b.document.sections[0], { findText: "these", mark: "bold" })]), "Preserve <strong>these</strong> words");
});

test("plain-text formatting retains line breaks, entities and block structure", () => {
  const a = setup("First line.\nPreserve anonymous feedback &amp; evidence.\nLast line.");
  const format = a.operation("format_text", a.document.sections[0], { findText: "anonymous feedback", mark: "bold" });
  assert.equal(a.apply([format]), "First line.\nPreserve <strong>anonymous feedback</strong> &amp; evidence.\nLast line.");
});

test("planning repairs a repeated range before generating replacement values", async () => {
  const { resolveOperationScopes } = require("../src/modules/ai/generation/operation-planner");
  const a = setup('<p>Repeated descriptor</p><p>Repeated descriptor</p>');
  const blocks = a.targets.filter(target => target.kind === "block");
  let calls = 0;
  const result = await resolveOperationScopes({ instruction: "Rephrase the second paragraph only.", keys: ["renamed"], currentContents: { renamed: a.document.contents.renamed }, structure, callModel: async args => {
    calls++;
    if (calls === 3) return { approved: true, reason: "valid", message: null };
    if (calls === 2) {
      const feedback = JSON.parse(args.syllabusPrompt).feedback;
      assert.ok(feedback.error.includes("exactly once"));
      assert.ok(feedback.details.matchingTargets.some(target => target.id === blocks[1].id));
    }
    const plan = a.operation("replace_text", calls === 1 ? a.document.sections[0] : blocks[1], { findText: "Repeated descriptor" });
    delete plan.id;
    delete plan.dependsOn;
    return { outcome: "plan", message: null, citationRequest: require("../src/modules/ai/references/citation-policy").defaultCitationRequest(), operations: [plan] };
  } });
  assert.equal(calls, 3);
  assert.equal(result.scopes[0].operations[0].targetId, blocks[1].id);
});

for (const [outcome, reasonCode, requiresClarification] of [
  ["ambiguous", "AMBIGUOUS_TARGET", true],
  ["constraint", "CONSTRAINT_VIOLATION", true],
  ["unsupported", "UNSUPPORTED_OPERATION", false],
]) {
  test(`${outcome} responses without operations retain their decision instead of failing plan validation`, async () => {
    const { resolveOperationScopes } = require("../src/modules/ai/generation/operation-planner");
    const currentContents = { renamed: "Original." };
    await assert.rejects(resolveOperationScopes({ instruction: "Requested change", keys: ["renamed"], currentContents, structure,
      callModel: async () => ({ outcome, message: "A specific explanation." }),
    }), error => error.reasonCode === reasonCode && error.requiresClarification === requiresClarification && error.message === "A specific explanation.");
    assert.deepEqual(currentContents, { renamed: "Original." });
  });
}

test("a plan missing operations is repaired without accepting an empty edit plan", async () => {
  const { resolveOperationScopes } = require("../src/modules/ai/generation/operation-planner");
  const currentContents = { renamed: "Original." };
  const a = setup(currentContents.renamed);
  const plan = a.operation("replace_text", a.document.sections[0], { findText: "Original." });
  delete plan.id;
  delete plan.dependsOn;
  let calls = 0;
  const result = await resolveOperationScopes({ instruction: "Rephrase the paragraph.", keys: ["renamed"], currentContents, structure,
    callModel: async args => {
      calls++;
      if (calls === 1) return { outcome: "plan", message: null };
      if (calls === 2) {
        assert.match(JSON.parse(args.syllabusPrompt).feedback.error, /operations/);
        return { outcome: "plan", message: null, citationRequest: require("../src/modules/ai/references/citation-policy").defaultCitationRequest(), operations: [plan] };
      }
      return { approved: true, reason: "valid", message: null };
    },
  });
  assert.equal(calls, 3);
  assert.equal(result.scopes[0].operations.length, 1);
  assert.deepEqual(currentContents, { renamed: "Original." });
  await assert.rejects(resolveOperationScopes({ instruction: "Rephrase the paragraph.", keys: ["renamed"], currentContents, structure,
    callModel: async () => ({ outcome: "plan", message: null }),
  }), error => error.reasonCode === "INVALID_PLAN");
});

test("a general syllabus revision is reconsidered against existing context without widening selected scope", async () => {
  const { resolveOperationScopes } = require("../src/modules/ai/generation/operation-planner");
  const currentContents = { renamed: "Original course objective.", unrelated: "Keep this content." };
  const schema = { variables: [definition, { name: "unrelated" }], loops: [] };
  const a = setup(currentContents.renamed, schema);
  const plan = a.operation("replace_text", a.document.sections[0], { findText: "Original course objective.", instruction: "Improve the existing objective while retaining its topic and outcome code." });
  delete plan.id;
  delete plan.dependsOn;
  let calls = 0;
  const result = await resolveOperationScopes({
    instruction: "revise the sections of this old syllabus, make sure that other contents added will be aligned",
    keys: ["renamed"], currentContents, structure: schema,
    callModel: async args => {
      calls++;
      if (calls === 1) return { outcome: "ambiguous", message: "The request is too broad. Specify each section." };
      const prompt = JSON.parse(args.syllabusPrompt);
      assert.deepEqual(prompt.selectedSections.map(section => section.key), ["renamed"]);
      if (calls === 2) {
        assert.match(prompt.feedback.requirement, /bounded academic revision/);
        return { outcome: "plan", message: null, citationRequest: require("../src/modules/ai/references/citation-policy").defaultCitationRequest(), operations: [plan] };
      }
      return { approved: true, reason: "valid", message: null };
    },
  });
  assert.equal(calls, 3);
  assert.deepEqual(result.scopes.map(scope => scope.key), ["renamed"]);
  assert.deepEqual(currentContents, { renamed: "Original course objective.", unrelated: "Keep this content." });
});

test("an incorrect model action is repaired using the editable cell catalogue", async () => {
  const { resolveOperationScopes } = require("../src/modules/ai/generation/operation-planner");
  const loop = { ...definition, fields: [{ name: "editable", label: "Any editable column" }, { name: "managed", valueSource: "calendar" }] };
  const schema = { variables: [], loops: [loop] };
  const value = [{ _rowId: "row-one", editable: "Original.", managed: "Fixed." }];
  const a = setup(value, schema);
  let calls = 0;
  const resolved = await resolveOperationScopes({ instruction: "Revise the first row editable cell.", keys: ["renamed"], currentContents: { renamed: value }, structure: schema, callModel: async args => {
    calls++;
    if (calls === 3) return { approved: true, reason: "valid", message: null };
    if (calls === 2) assert.ok(args.syllabusPrompt.includes("does not permit"));
    const target = calls === 1 ? a.targets.find(target => target.kind === "regular_row") : a.targets.find(target => target.kind === "cell");
    const plan = a.operation("replace_text", target, { findText: "Original." });
    delete plan.id;
    delete plan.dependsOn;
    return { outcome: "plan", message: null, citationRequest: require("../src/modules/ai/references/citation-policy").defaultCitationRequest(), operations: [plan] };
  } });
  assert.equal(resolved.scopes[0].operations[0].targetId, a.targets.find(target => target.kind === "cell").id);
});

test("planning permits text introduced by a prerequisite replacement", async () => {
  const { resolveOperationScopes } = require("../src/modules/ai/generation/operation-planner");
  const a = setup("Old wording.");
  let calls = 0;
  const result = await resolveOperationScopes({ instruction: "Replace the wording and make the new wording bold.", keys: ["renamed"], currentContents: { renamed: "Old wording." }, structure, callModel: async () => {
    if (++calls === 2) return { approved: true, reason: "valid", message: null };
    return { outcome: "plan", message: null, citationRequest: require("../src/modules/ai/references/citation-policy").defaultCitationRequest(), operations: [
      a.operation("replace_text", a.document.sections[0], { findText: "Old wording." }),
      a.operation("format_text", a.document.sections[0], { findText: "New wording.", mark: "bold" }),
    ].map(plan => { delete plan.id; delete plan.dependsOn; return plan; }) };
  } });
  const operations = result.scopes[0].operations;
  assert.deepEqual(operations[1].dependsOn, [operations[0].id]);
  assert.equal(a.apply(operations, [{ operationId: operations[0].id, value: "New wording." }]), "<strong>New wording.</strong>");
});

test("contradictory requirements ask for clarification without weakening term constraints", async () => {
  const { resolveOperationScopes } = require("../src/modules/ai/generation/operation-planner");
  await assert.rejects(resolveOperationScopes({ instruction: "Add rows but retain the exact row count and all existing rows.", keys: ["renamed"], currentContents: { renamed: "Original." }, structure, callModel: async () => ({ outcome: "constraint", message: "Should I add rows or preserve the row count?", operations: [] }) }), error => error.requiresClarification === true && error.reasonCode === "CONSTRAINT_VIOLATION");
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

test("formatting existing paragraphs never adds block wrappers", () => {
  for (const mark of ["bold", "italic", "underline", "strike"]) {
    const a = setup('<p class="keep">Use anonymous feedback.</p><p>Unchanged.</p>');
    const target = a.targets.find(target => target.kind === "block");
    const result = a.apply([a.operation("format_text", target, { mark, findText: "anonymous feedback" })]);
    assert.equal(descendants(parse(result), "p").length, 2);
    assert.ok(result.endsWith('<p>Unchanged.</p>'));
    assert.ok(!result.includes("<p><p>"));
  }
});

test("formatting twice preserves valid markup and all original characters", () => {
  const a = setup('<p>Computing foundations and ethical practice.</p>');
  const target = a.targets.find(target => target.kind === "block");
  const bold = a.operation("format_text", target, { mark: "bold", findText: "ethical practice" });
  const italic = a.operation("format_text", target, { id: "op-2", mark: "italic", findText: "ethical practice", dependsOn: [bold.id] });
  assert.equal(a.apply([bold, italic]), '<p>Computing foundations and <strong><em>ethical practice</em></strong>.</p>');
});

test("list conversion uses only selected sibling blocks", () => {
  const source = '<p>First.</p><p>Second.</p><p>Third.</p><ul><li>Keep one.</li><li>Keep two.</li></ul>';
  const a = setup(source);
  const blocks = a.targets.filter(target => target.kind === "block");
  const list = a.operation("set_list", a.document.sections[0], { listType: "unordered", selectionIds: blocks.slice(0, 3).map(block => block.id) });
  assert.equal(a.apply([list]), '<ul><li>First.</li><li>Second.</li><li>Third.</li></ul><ul><li>Keep one.</li><li>Keep two.</li></ul>');
  assert.throws(() => a.apply([{ ...list, selectionIds: [blocks[0].id, blocks[2].id] }]), /consecutive/);
});

test("paragraph insertion is a sibling and its review follows the inserted block", () => {
  const { operationReviewMetadata } = require("../src/modules/ai/generation/operation-executor");
  const source = '<p>Existing.</p><ul><li>Keep.</li></ul>';
  const a = setup(source);
  const insert = a.operation("insert_text", a.targets.find(target => target.kind === "block"), { position: "before" });
  const values = [{ operationId: insert.id, value: "New paragraph." }];
  assert.equal(a.apply([insert], values), '<p>New paragraph.</p>'+source);
  const group = { authorization: { targetSection: "renamed", definition, operations: [insert] }, changes: { values } };
  const location = operationReviewMetadata(group, source, structure)[0].location;
  assert.deepEqual(location.after.path, [0]);
});

test("whole-field replacement removes obsolete structure and creates requested paragraphs", () => {
  const a = setup('<p>Old.</p><ul><li>Obsolete.</li></ul>');
  const replace = a.operation("replace_text", a.document.sections[0]);
  assert.equal(a.apply([replace], [{ operationId: replace.id, value: "First.\n\nSecond." }]), '<p>First.</p><p>Second.</p>');
});

test("list conversion accepts a selected existing list without collapsing its items", () => {
  const a = setup('<p>Keep.</p><ul><li>First.</li><li><strong>Second.</strong></li></ul>');
  const list = a.targets.find(target => target.kind === "block" && target.node.nodeName === "ul");
  const convert = a.operation("set_list", a.document.sections[0], { listType: "ordered", selectionIds: [list.id] });
  assert.equal(a.apply([convert]), '<p>Keep.</p><ol><li>First.</li><li><strong>Second.</strong></li></ol>');
});

test("unrelated paragraphs and embedded cells do not become dependencies", () => {
  const { operationsOverlap } = require("../src/modules/ai/generation/operation-planner");
  const a = setup('<p>One.</p><p>Two.</p><table><tr><td>A</td><td>B</td></tr></table>');
  const blocks = a.targets.filter(target => target.kind === "block");
  const cells = a.targets.filter(target => target.kind === "embedded_cell");
  const first = a.operation("replace_text", blocks[0], { findText: "One." });
  const second = a.operation("replace_text", blocks[1], { findText: "Two." });
  assert.equal(operationsOverlap(a.document, first, second), false);
  assert.equal(operationsOverlap(a.document, a.operation("format_text", cells[0]), a.operation("format_text", cells[1])), false);
  assert.equal(operationsOverlap(a.document, { ...first, kind: "insert_text", findText: null }, second), true);
  assert.equal(operationsOverlap(a.document, a.operation("move_rows", a.targets.find(target => target.kind === "embedded_table")), a.operation("format_text", cells[0])), true);
});

test("independent edits save immediately even while a linked component is pending", () => {
  const { reviewDocumentOperations } = require("../src/modules/ai/generation/operation-review");
  const operations = [{ id: "a", dependsOn: [] }, { id: "b", dependsOn: ["a"] }, { id: "c", dependsOn: [] }];
  const group = { authorization: { operations }, changes: { values: [] } };
  const first = reviewDocumentOperations({ group, decisions: [{ rowIndex: 0, field: "c", decision: "accept" }] });
  assert.deepEqual(first.group.authorization.operations.map(operation => operation.id), ["c"]);
  assert.deepEqual(first.storedGroup.authorization.operations.map(operation => operation.id), ["a", "b"]);
  assert.equal(first.staged, false);
  const pending = reviewDocumentOperations({ group: first.storedGroup, decisions: [{ rowIndex: 0, field: "a", decision: "accept" }] });
  assert.equal(pending.staged, true);
  assert.deepEqual(pending.group.authorization.operations, []);
  const last = reviewDocumentOperations({ group: pending.storedGroup, decisions: [{ rowIndex: 0, field: "b", decision: "reject" }] });
  assert.deepEqual(last.group.authorization.operations.map(operation => operation.id), ["a"]);
  assert.equal(last.complete, true);
});

test("whole-list replacement retains list and item wrappers, attributes and count", () => {
  const a = setup('<h4>Keep heading</h4><ul class="sources"><li data-key="a">Old A</li><li>Old B</li></ul>');
  const list = a.targets.find(target => target.kind === "block" && target.node.nodeName === "ul");
  const replace = a.operation("replace_text", list);
  assert.equal(a.apply([replace], [{ operationId: replace.id, value: "New A\n\nNew B" }]), '<h4>Keep heading</h4><ul class="sources"><li data-key="a">New A</li><li>New B</li></ul>');
  assert.throws(() => a.apply([replace], [{ operationId: replace.id, value: "Only one source" }]), /preserve its item count/);
});

test("invalid list children, orphan items and nested paragraph blocks fail validation", () => {
  const { assertValidDocumentStructure } = require("../src/modules/ai/generation/operation-document");
  assert.throws(() => assertValidDocumentStructure(parse('<ul><p>Invalid</p></ul>')), /must contain list items/);
  assert.throws(() => assertValidDocumentStructure(parse('<li>Orphan</li>')), /inside its list/);
  const paragraph = parse('<p>First</p>').childNodes[0];
  const nested = parse('<ul><li>Nested</li></ul>').childNodes[0];
  paragraph.childNodes.push(nested);
  nested.parentNode = paragraph;
  assert.throws(() => assertValidDocumentStructure(paragraph), /cannot contain/);
});

test("individual list items have stable targets, independent review and linked formatting", () => {
  const { operationsOverlap } = require("../src/modules/ai/generation/operation-planner");
  const source = '<h4>Any heading</h4><ul><li>Old A</li><li>Keep B</li></ul>';
  const a = setup(source);
  const items = a.targets.filter(target => target.kind === "list_item");
  const renamed = setup(source.replace('Any heading', 'Renamed'));
  assert.deepEqual(items.map(target => target.id), renamed.targets.filter(target => target.kind === "list_item").map(target => target.id));
  const replace = a.operation("replace_text", items[0]);
  const format = a.operation("format_text", items[0], { id: "op-2", mark: "italic", findText: "New A", dependsOn: [replace.id] });
  assert.equal(operationsOverlap(a.document, replace, format), true);
  assert.equal(operationsOverlap(a.document, replace, a.operation("replace_text", items[1])), false);
  assert.equal(a.apply([replace, format], [{ operationId: replace.id, value: "New A" }]), '<h4>Any heading</h4><ul><li><em>New A</em></li><li>Keep B</li></ul>');
});

test("formatted text replacement is atomic and preserves list geometry and unrelated entries", () => {
  const a = setup('<h4>Any heading</h4><ul><li>Original source</li><li>Keep source</li></ul>');
  const target = a.targets.find(target => target.kind === "list_item");
  const replace = a.operation("replace_text", target);
  const payload = { text: "Author, A. (2024). Computing foundations. Publisher.", marks: [{ findText: "Computing foundations", mark: "italic" }] };
  assert.equal(a.apply([replace], [{ operationId: replace.id, value: payload }]), '<h4>Any heading</h4><ul><li>Author, A. (2024). <em>Computing foundations</em>. Publisher.</li><li>Keep source</li></ul>');
  assert.throws(() => a.apply([replace], [{ operationId: replace.id, value: { ...payload, marks: [{ findText: "Missing title", mark: "italic" }] } }]), /missing or repeated/);
  assert.throws(() => a.apply([replace], [{ operationId: replace.id, value: { ...payload, marks: [{ findText: "Computing foundations", mark: "red" }] } }]), /Invalid/);
});

test("week spans are read from the words that name them, not every digit in the cell", () => {
  assert.deepEqual(weekSpanFrom("Week 1"), { start: 1, end: 1 });
  assert.deepEqual(weekSpanFrom("Weeks 2-3 (10 contact hours)"), { start: 2, end: 3 });
  // Rich-text cells carry inline CSS: 0pt and 1.15 are styles, not weeks.
  assert.deepEqual(weekSpanFrom('<p style="margin-top:0pt;line-height:1.15">Week 1</p>'), { start: 1, end: 1 });
  assert.deepEqual(weekSpanFrom("Week 1 (5 lecture + 24 lab hours)"), { start: 1, end: 1 });
  assert.deepEqual(weekSpanFrom("4"), { start: 4, end: 4 });
  assert.deepEqual(weekSpanFrom("5-6"), { start: 5, end: 6 });
  assert.equal(weekSpanFrom("Orientation and course policy"), null);
  assert.equal(weekSpanFrom(""), null);
});

test("only week cells the edit changes are judged, and only by the weeks they name", () => {
  const originals = [
    { _rowId: "r1", weeks: '<p style="margin-top:0pt;line-height:1.15">Week 1</p>', outcome: "Old outcome" },
    { _rowId: "r2", weeks: "Weeks 2-3 (10 contact hours)", outcome: "Keep" },
  ];
  // Editing a different cell leaves the styled week cell alone.
  assert.doesNotThrow(() => assertWeekChanges({
    candidate: originals.map((row, index) => index === 0 ? { ...row, outcome: "Revised outcome" } : row),
    originals, weekField: "weeks", termWeeks: 19,
  }));
  // A week cell the edit does change is still bounded by the term.
  assert.throws(() => assertWeekChanges({
    candidate: [{ ...originals[0], weeks: "Week 20" }, originals[1]],
    originals, weekField: "weeks", termWeeks: 19,
  }), /between 1 and 19/);
  // CARE weeks reject a changed row whose named range overlaps one.
  assert.throws(() => assertWeekChanges({
    candidate: [{ ...originals[0], weeks: "Weeks 9-10" }, originals[1]],
    originals, weekField: "weeks", termWeeks: 19, careWeeks: [9],
  }), /CARE week/);
});

test("structured reference groups payload is rejected on a non-reference field", () => {
  const topicDef = { name: "topic", label: "Topic", semantic: { id: "topic-uuid", role: "learning_content", confirmed: true } };
  const topicSchema = { variables: [topicDef], loops: [] };
  const doc = buildOperationDocument({ contents: { topic: "<p>Existing topic.</p>" }, structure: topicSchema, keys: ["topic"] });
  const target = [...doc.targets.values()].find(t => t.kind === "text");
  const op = { id: "op-1", kind: "insert_text", targetId: target.id, selectionIds: [], anchorId: null, position: "end", findText: null, mark: null, listType: null, count: 1, instruction: "Add topic", dependsOn: [] };
  assert.throws(() => applyOperationGroup("<p>Existing topic.</p>", { targetSection: "topic", definition: topicDef, operations: [op] }, {
    values: [{ operationId: op.id, value: { groups: [{ label: "Professional Organizations", entries: ["CHED. (n.d.). https://ched.gov.ph/"] }] } }],
  }, topicSchema), /references or bibliography field/);
});
