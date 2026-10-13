"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveEditScopes } = require("../src/modules/ai/generation/edit-scope");
const { contentNodes, applyContentEdits, applyContentListAppend, buildContentDeltaTask } = require("../src/modules/ai/generation/content-edit");
const { applyGroupToContents } = require("../src/modules/ai/generation/delta-merger");
const { verifyPreservationInvariants } = require("../src/modules/ai/generation/delta-validator");

function plan(sectionId, action, target = {}) {
  return { sectionId, action, ranges: [], cells: [], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 1, ...target };
}

for (const [name, label, role] of [
  ["cqi_opaque", "Continuous improvement", "cqi_measures"],
  ["refs_opaque", "Evidence inventory", "references"],
  ["rubric_opaque", "Assessment instruments", "rubric"],
  ["x73", "Unfamiliar section title", "generic"],
]) {
  test(`shared text editing preserves markup and unrelated content for ${role}, independent of its label`, async () => {
    const text = `${"Detailed original wording ".repeat(12)}& specific evidence.`;
    const html = `<h2>${label}</h2><p style="font:11pt Arial"><strong>Preserved lead.</strong><span>${text.replaceAll("&", "&amp;")}</span></p>`;
    const structure = { variables: [{ name, label, semantic: { id: `id-${name}`, role, confirmed: true } }] };
    const target = contentNodes(html).find(node => node.text === text);
    let calls = 0;
    const scopes = await resolveEditScopes({ instruction: `Replace and improve the long descriptor to make it more measurable; preserve its reference-list wording and every other field.`, keys: [`id-${name}`], currentContents: { [name]: html }, structure, locked: new Set(), callModel: async args => {
      calls++;
      if (args.systemPrompt.startsWith("Verify")) return { approved: true, clarification: null };
      assert.ok(args.syllabusPrompt.includes(label));
      return { clarification: null, plans: [plan(`id-${name}`, "REFINE", { ranges: [{ nodeId: target.id, findText: text }] })] };
    } });
    assert.equal(calls, 2);
    assert.equal(scopes[0].authorization.mode, "content_ranges");
    const group = { targetSection: name, operation: "REFINE", authorization: scopes[0].authorization, changes: { edits: [{ nodeId: target.id, findText: text, replaceText: "Observable & verifiable evidence." }] } };
    const baseline = { [name]: html, untouched: "Retain this" };
    const candidate = applyGroupToContents({ contents: baseline, group }).updatedContents;
    assert.equal(candidate[name], html.replace(text.replaceAll("&", "&amp;"), "Observable &amp; verifiable evidence."));
    assert.equal(verifyPreservationInvariants({ baselineContents: baseline, candidateContents: candidate, operation: "REFINE", targetSection: name, group }).preserved, true);
  });
}

test("plain text edits retain literal symbols rather than converting them to HTML entities", async () => {
  const value = "A & B < 20; keep the suffix.";
  const nodes = contentNodes(value);
  const range = { nodeId: nodes[0].id, findText: "A & B < 20" };
  assert.equal(applyContentEdits(value, { ranges: [range] }, { edits: [{ ...range, replaceText: "C & D < 30" }] }), "C & D < 30; keep the suffix.");
  assert.throws(() => applyContentEdits(value, { ranges: [range] }, { edits: [{ ...range, replaceText: "<script>alert(1)</script>" }] }), /cannot introduce HTML/);
});

test("one plan edits multiple cells across different rows while preserving HTML styles and managed timeframes", async () => {
  const rows = [
    { q7: "<p><b>Original outcome A</b></p>", k2: "<p style=\"color:blue\">Original activity A</p>", t9: "Aug-Dec" },
    { q7: "<p><b>Original outcome B</b></p>", k2: "<p style=\"color:blue\">Original activity B</p>", t9: "Jan-May" },
  ];
  const structure = { loops: [{ name: "opaque_grid", label: "An arbitrary plan", valueSource: "calendar", semantic: { id: "grid-id", role: "generic", confirmed: true }, fields: [{ name: "q7", label: "Intended result" }, { name: "k2", label: "Approach" }, { name: "t9", label: "Time frame", valueSource: "calendar", locked: true }] }] };
  const scopes = await resolveEditScopes({ instruction: "Revise the first intended result and the second approach. Keep the semester dates and everything else.", keys: ["grid-id"], currentContents: { opaque_grid: rows }, structure, locked: new Set(), callModel: async args => args.systemPrompt.startsWith("Verify") ? { approved: true, clarification: null } : { clarification: null, plans: [plan("grid-id", "REFINE", { cells: [{ rowNumber: 1, field: "q7" }, { rowNumber: 2, field: "k2" }] })] } });
  const authorization = scopes[0].authorization;
  const changes = { edits: authorization.ranges.map((range, index) => ({ ...range, replaceText: index === 0 ? "Revised outcome A" : "Revised activity B" })) };
  const candidate = applyContentEdits(rows, authorization, changes);
  assert.deepEqual(candidate, [{ ...rows[0], q7: "<p><b>Revised outcome A</b></p>" }, { ...rows[1], k2: "<p style=\"color:blue\">Revised activity B</p>" }]);
  assert.equal(verifyPreservationInvariants({ baselineContents: { opaque_grid: rows }, candidateContents: { opaque_grid: candidate }, operation: "REFINE", targetSection: "opaque_grid", group: { authorization, changes } }).preserved, true);
});

test("managed cells reject even when their names and labels do not resemble protected academic fields", async () => {
  const structure = { loops: [{ name: "r81", fields: [{ name: "a", label: "Instructor detail" }, { name: "z", label: "Unfamiliar label", valueSource: "grading" }] }] };
  await assert.rejects(resolveEditScopes({ instruction: "Change z", keys: ["r81"], currentContents: { r81: [{ a: "Editable", z: "50%" }] }, structure, locked: new Set(), callModel: async () => ({ clarification: null, plans: [plan("r81", "REFINE", { cells: [{ rowNumber: 1, field: "z" }] })] }) }), /missing or managed/);
});

test("managed row structures permit cell edits but reject additions and removals", async () => {
  const structure = { loops: [{ name: "r81", valueSource: "calendar", fields: [{ name: "a" }, { name: "z", valueSource: "calendar" }] }] };
  for (const action of ["APPEND", "DELETE", "REGENERATE"]) await assert.rejects(resolveEditScopes({ instruction: "Modify the structure", keys: ["r81"], currentContents: { r81: [{ a: "Editable", z: "Aug-Dec" }] }, structure, locked: new Set(), callModel: async () => ({ clarification: null, plans: [plan("r81", action, { rowIndex: action === "DELETE" ? 0 : null })] }) }), /row structure is managed/);
});

test("unknown targets, forged node IDs and targets outside the selected sections reject before wording generation", async () => {
  const structure = { variables: [{ name: "selected" }, { name: "other" }] };
  for (const requested of [plan("other", "REFINE"), plan("selected", "REFINE", { ranges: [{ nodeId: "forged", findText: "Original" }] })]) await assert.rejects(resolveEditScopes({ instruction: "Revise one field", keys: ["selected"], currentContents: { selected: "Original", other: "Other" }, structure, locked: new Set(), callModel: async () => ({ clarification: null, plans: [requested] }) }), /outside|editable content ranges/);
});

test("independent ambiguity validation protects text, cells, replacement and deletion equally", async () => {
  const structure = { loops: [{ name: "grid", fields: [{ name: "value" }] }] };
  for (const action of ["REFINE", "REPLACE", "DELETE"]) {
    let calls = 0;
    await assert.rejects(resolveEditScopes({ instruction: "Change the repeated entry", keys: ["grid"], currentContents: { grid: [{ value: "Repeated" }, { value: "Repeated" }] }, structure, locked: new Set(), callModel: async args => {
      calls++;
      return args.systemPrompt.startsWith("Verify") ? { approved: false, clarification: "Which entry should change?" } : { clarification: null, plans: [plan("grid", action, action === "REFINE" ? { cells: [{ rowNumber: 1, field: "value" }] } : { rowIndex: 0 })] };
    } }), error => error.requiresClarification);
    assert.equal(calls, 2);
  }
});

test("an invalid cell append plan is repaired against the same scope before wording generation", async () => {
  const structure = { loops: [{ name: "opaque_table", fields: [{ name: "opaque_cell" }] }] };
  const currentContents = { opaque_table: [{ opaque_cell: "Keep this topic." }, { opaque_cell: "Keep the other row." }] };
  let plans = 0;
  const scopes = await resolveEditScopes({ instruction: "Add one sentence inside the first cell; preserve everything else.",
    keys: ["opaque_table"], currentContents, structure, locked: new Set(), callModel: async args => {
      if (args.systemPrompt.startsWith("Verify")) return { approved: true, clarification: null };
      plans++;
      if (plans === 1) return { clarification: null, plans: [plan("opaque_table", "APPEND", { rowIndex: 0, field: "opaque_cell" })] };
      assert.ok(args.syllabusPrompt.includes("rejectedPlans"));
      assert.ok(args.syllabusPrompt.includes("Row operations must use a row address"));
      return { clarification: null, plans: [plan("opaque_table", "REFINE", { cells: [{ rowNumber: 1, field: "opaque_cell" }] })] };
    } });
  assert.equal(plans, 2);
  assert.equal(scopes[0].authorization.mode, "content_ranges");
  assert.equal(scopes[0].authorization.ranges.length, 1);
  assert.equal(scopes[0].authorization.ranges[0].findText, "Keep this topic.");
  assert.deepEqual(currentContents.opaque_table, [{ opaque_cell: "Keep this topic." }, { opaque_cell: "Keep the other row." }]);
});

test("row replacement selects an opaque content address instead of confusing Week 1 with row index 1", async () => {
  const rows = [{ x: "Week 1", y: "Orientation" }, { x: "Weeks 2-8", y: "Programming" }];
  const structure = { loops: [{ name: "opaque", label: "Instruction grid", semantic: { id: "section-id", role: "learning_plan", confirmed: true }, fields: [{ name: "x", semantic: { role: "week_range" } }, { name: "y", semantic: { role: "learning_content" } }] }] };
  const scopes = await resolveEditScopes({ instruction: "Replace Week 1 in the Learning Plan", keys: ["section-id"], currentContents: { opaque: rows }, structure, locked: new Set(), callModel: async args => {
    if (args.systemPrompt.startsWith("Verify")) {
      const review = JSON.parse(args.syllabusPrompt);
      assert.equal(review.sections[0].role, "learning_plan");
      assert.deepEqual(review.scopes[0].authorization.expectedRow, rows[0]);
      return { approved: true, clarification: null };
    }
    const catalogue = JSON.parse(args.syllabusPrompt.split("\n").find(line => line.startsWith('{"instruction"'))).catalogue;
    assert.equal(catalogue[0].rows[0].values.x, "Week 1");
    return { clarification: null, plans: [plan("section-id", "REPLACE", { rowId: catalogue[0].rows[0].id })] };
  } });
  const authorization = scopes[0].authorization;
  assert.equal(authorization.rowIndex, 0);
  const group = { targetSection: "opaque", operation: "REPLACE", targetRowIndex: 0, authorization, changes: { replacement: { y: "New orientation" } } };
  assert.deepEqual(applyGroupToContents({ contents: { opaque: rows }, group }).updatedContents.opaque, [{ ...rows[0], y: "New orientation" }, rows[1]]);
  assert.throws(() => applyGroupToContents({ contents: { opaque: rows }, group: { ...group, targetRowIndex: 1 } }), /differs from the authorized target/);
  assert.throws(() => applyGroupToContents({ contents: { opaque: [rows[1], rows[0]] }, group }), /changed after authorization/);
});

test("malformed structural scope retries with the complete schema before any edit is authorized", async () => {
  const structure = { variables: [{ name: "generic", semantic: { id: "generic-id", role: "generic", confirmed: true } }] };
  const html = "<table><tr><th>Item</th><th>Complete</th></tr><tr><td>Original</td><td>Done</td></tr></table>";
  let attempts = 0;
  const scopes = await resolveEditScopes({ instruction: "Add one item", keys: ["generic-id"], currentContents: { generic: html }, structure, locked: new Set(), callModel: async args => {
    if (args.systemPrompt.startsWith("Verify")) return { approved: true, clarification: null };
    attempts++;
    assert.ok(args.syllabusPrompt.includes('"requiredValues"'));
    assert.ok(args.syllabusPrompt.includes('"criterionRowIndices"'));
    if (attempts === 1) return { clarification: null, plans: [plan("generic-id", "ADD_TABLE_ROWS", { requiredValues: [{ Criteria: "New" }], tableTarget: { tableIndex: 0, ratingHeaderRow: 0, criterionRowIndices: [1] } })] };
    assert.ok(args.syllabusPrompt.includes("OUTPUT REJECTED"));
    return { clarification: null, plans: [plan("generic-id", "ADD_TABLE_ROWS", { tableTarget: { tableIndex: 0, headerRowIndex: 0, criterionRowIndices: [1] } })] };
  } });
  assert.equal(attempts, 2);
  assert.equal(scopes[0].authorization.mode, "content_table_rows");
});

test("a clearly wrong proposed row is repaired once using the same catalogue", async () => {
  const structure = { loops: [{ name: "grid", fields: [{ name: "value" }] }] };
  let calls = 0;
  const scopes = await resolveEditScopes({ instruction: "Revise only the second row", keys: ["grid"], currentContents: { grid: [{ value: "First" }, { value: "Second" }] }, structure, locked: new Set(), callModel: async args => {
    calls++;
    if (calls === 1) return { clarification: null, plans: [plan("grid", "REFINE", { cells: [{ rowNumber: 1, field: "value" }] })] };
    if (calls === 2) return { approved: false, clarification: "The second data row has rowIndex 1, not 0.", needsClarification: false };
    if (calls === 3) {
      assert.ok(args.syllabusPrompt.includes("scopeFeedback"));
      return { clarification: null, plans: [plan("grid", "REFINE", { cells: [{ rowNumber: 2, field: "value" }] })] };
    }
    return { approved: true, clarification: null, needsClarification: false };
  } });
  assert.equal(calls, 4);
  assert.equal(scopes[0].authorization.ranges[0].nodeId, "node_1_value_text_0");
});

test("scopes may select multiple sections without widening beyond the allowed union", async () => {
  const structure = { variables: [{ name: "a", semantic: { id: "id-a" } }, { name: "b", semantic: { id: "id-b" } }, { name: "c" }] };
  const a = contentNodes("A original")[0];
  const scopes = await resolveEditScopes({ instruction: "Revise A and B only", keys: ["id-a", "id-b"], currentContents: { a: "A original", b: "B original", c: "Preserve C" }, structure, locked: new Set(), callModel: async args => args.systemPrompt.startsWith("Verify") ? { approved: true, clarification: null } : { clarification: null, plans: [plan("id-a", "REFINE", { ranges: [{ nodeId: a.id, findText: "A original" }] }), plan("id-b", "REFINE", { ranges: [{ nodeId: a.id, findText: "B original" }] })] } });
  assert.deepEqual(scopes.map(scope => scope.key), ["a", "b"]);
});

test("list additions use a structural anchor instead of heading-word matching", async () => {
  const html = "<h3>Tools</h3><ul><li>Python</li></ul><h3>Evidence inventory</h3><ol><li>Existing citation</li></ol>";
  const anchor = contentNodes(html).find(node => node.text === "Existing citation");
  const result = applyContentListAppend(html, { insertionNodeId: anchor.id }, { citations: ["Verified new citation"] });
  assert.equal(result, html.replace("</ol>", "<li>Verified new citation</li></ol>"));
});

test("text inside a structured row can receive a table addition without modifying sibling cells", async () => {
  const table = "<table><tr><th>Item</th><th>Complete</th><th>Missing</th></tr><tr><td>Existing</td><td>Done</td><td>Absent</td></tr></table>";
  const rows = [{ detail: table, adjacent: "Keep me" }];
  const structure = { loops: [{ name: "generic_grid", fields: [{ name: "detail" }, { name: "adjacent" }] }] };
  const scopes = await resolveEditScopes({ instruction: "Add one item to the table inside detail", keys: ["generic_grid"], currentContents: { generic_grid: rows }, structure, locked: new Set(), callModel: async args => args.systemPrompt.startsWith("Verify") ? { approved: true, clarification: null } : { clarification: null, plans: [plan("generic_grid", "ADD_TABLE_ROWS", { rowIndex: 0, field: "detail", tableTarget: { tableIndex: 0, headerRowIndex: 0, criterionRowIndices: [1] } })] } });
  const group = { targetSection: "generic_grid", operation: "APPEND", authorization: scopes[0].authorization, changes: { criteria: [{ criterionName: "New", descriptors: { Complete: "Verifiable", Missing: "No evidence" } }] } };
  const candidate = applyGroupToContents({ contents: { generic_grid: rows }, group }).updatedContents;
  assert.equal(candidate.generic_grid[0].adjacent, "Keep me");
  assert.ok(candidate.generic_grid[0].detail.includes("<td>New</td>"));
  assert.equal(verifyPreservationInvariants({ baselineContents: { generic_grid: rows }, candidateContents: candidate, operation: "APPEND", targetSection: "generic_grid", group }).preserved, true);
});

test("empty styled cells can be filled without discarding their original markup", async () => {
  const rows = [{ arbitrary: "<p style=\"color:blue\"><b></b></p>" }];
  const node = contentNodes(rows)[0];
  const range = { nodeId: node.id, findText: "" };
  assert.deepEqual(applyContentEdits(rows, { ranges: [range] }, { edits: [{ ...range, replaceText: "New value" }] }), [{ arbitrary: "<p style=\"color:blue\"><b>New value</b></p>" }]);
});

test("delta schemas and preservation checks reject extra ranges, HTML injection, and out-of-scope changes", () => {
  const text = "<p>Original</p>";
  const range = { nodeId: contentNodes(text)[0].id, findText: "Original" };
  const authorization = { mode: "content_ranges", targetSection: "any_section", ranges: [range] };
  const task = buildContentDeltaTask({ authorization, baseValue: text, instruction: "Revise Original" });
  assert.throws(() => task.zodSchema.parse({ clarification: null, edits: [{ ...range, nodeId: "elsewhere", replaceText: "Changed" }] }));
  const changes = { edits: [{ ...range, replaceText: "<script>alert(1)</script>" }] };
  assert.equal(applyContentEdits(text, authorization, changes), "<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>");
  assert.equal(verifyPreservationInvariants({ baselineContents: { any_section: text }, candidateContents: { any_section: "<p>Changed</p><p>Unexpected</p>" }, targetSection: "any_section", operation: "REFINE", group: { authorization, changes } }).preserved, false);
});
