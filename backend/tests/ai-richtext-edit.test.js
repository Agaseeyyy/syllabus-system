"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { richtextNodes, applyRichtextEdits } = require("../src/modules/ai/generation/richtext-edit");
const { buildContentDeltaTask } = require("../src/modules/ai/generation/content-edit");
const { resolveIntent } = require("../src/modules/ai/generation/intent-resolver");
const { applyGroupToContents } = require("../src/modules/ai/generation/delta-merger");
const { verifyPreservationInvariants } = require("../src/modules/ai/generation/delta-validator");
const { inspectRubricTarget, applyRubricStructureEdit } = require("../src/modules/ai/generation/rubric-structure-edit");

const html = '<h3>First rubric</h3><table style="width:100%"><tr><td rowspan="2">Content</td><td><strong>Depth &amp; Quality</strong></td></tr></table><h3>Final rubric</h3><table><tr><td>Content</td><td><span style="font:11pt Arial">Depth &#38; Quality</span></td></tr></table>';
const structure = { variables: [{ name: "arbitrary_key", semantic: { id: "71846c1c-dec0-432b-a930-e03c2357edc1", role: "rubric", confirmed: true }, type: "richtext" }] };

test("selected rubric defers natural wording, long quotes and reference terminology to the LLM", () => {
  for (const instruction of ['Make the final rubric Content more measurable using reference-list evidence.', `Replace and improve "${'long descriptor '.repeat(20)}" while preserving everything else.`]) {
    const intent = resolveIntent({ instruction, selectedTargetSection: structure.variables[0].semantic.id, structure, currentContents: { arbitrary_key: html } });
    assert.equal(intent.requiresClarification, false);
    assert.equal(intent.targetSection, "arbitrary_key");
    assert.equal(intent.authorization.mode, "semantic_update");
  }
});

test("decoded text addresses distinguish repeated wording across tables without changing markup", () => {
  const target = richtextNodes(html).find(node => node.table === 1 && node.cell === 1);
  const ranges = [{ nodeId: target.id, findText: "Depth & Quality" }];
  const authorization = { mode: "html_text_ranges", targetSection: "rubric", ranges };
  const changes = { edits: [{ ...ranges[0], replaceText: "Coverage < evidence" }] };
  const result = applyRichtextEdits(html, authorization, changes);
  assert.equal(result, html.replace("Depth &#38; Quality", "Coverage &lt; evidence"));
  const baseline = { rubric: html, unrelated: "Keep me" };
  const group = { operation: "REFINE", targetSection: "rubric", authorization, changes };
  const merged = applyGroupToContents({ contents: baseline, group }).updatedContents;
  assert.equal(merged.rubric, result);
  assert.equal(verifyPreservationInvariants({ baselineContents: baseline, candidateContents: merged, operation: "REFINE", targetSection: "rubric", group }).preserved, true);
  merged.rubric += "<p>Unauthorized</p>";
  assert.equal(verifyPreservationInvariants({ baselineContents: baseline, candidateContents: merged, operation: "REFINE", targetSection: "rubric", group }).preserved, false);
});

test("entity spelling outside the authorized substring remains byte-identical", () => {
  const source = '<p style="color:black">A &#38; B &amp; C</p>';
  const ranges = [{ nodeId: "text_0", findText: "B & C" }];
  assert.equal(applyRichtextEdits(source, { ranges }, { edits: [{ ...ranges[0], replaceText: "D & E" }] }), '<p style="color:black">A &#38; D &amp; E</p>');
});

test("ranges can span separate formatting runs through separate edits", () => {
  const source = '<p><strong>Keep bold</strong><span> original descriptor </span><em>Keep italic</em></p>';
  const ranges = [{ nodeId: "text_1", findText: "original descriptor" }];
  assert.equal(applyRichtextEdits(source, { ranges }, { edits: [{ ...ranges[0], replaceText: "revised descriptor" }] }), source.replace("original descriptor", "revised descriptor"));
});

test("forged targets, overlapping ranges and markup injection cannot escape the selected text", () => {
  const ranges = [{ nodeId: "text_2", findText: "Depth & Quality" }];
  assert.throws(() => applyRichtextEdits(html, { ranges }, { edits: [{ nodeId: "text_5", findText: "Depth & Quality", replaceText: "Wrong table" }] }), /outside/);
  assert.throws(() => applyRichtextEdits(html, { ranges: [ranges[0], ranges[0]] }, { edits: [ranges[0], ranges[0]].map(range => ({ ...range, replaceText: "x" })) }), /overlap/);
  assert.ok(applyRichtextEdits(html, { ranges }, { edits: [{ ...ranges[0], replaceText: "<script>alert(1)</script>" }] }).includes("&lt;script&gt;"));
});

const mergedRubric = '<p>Midterm</p><table><colgroup><col width="20%"><col width="40%"><col width="40%"></colgroup><tbody><tr><td rowspan="2">Criteria</td><td colspan="2">RATING</td></tr><tr><td><b>5</b></td><td><b>1</b></td></tr><tr><td><b>Content</b></td><td><span style="font:11pt Arial">Complete</span></td><td><span style="font:11pt Arial">Missing</span></td></tr><tr><td></td><td>TOTAL: 5</td><td></td></tr></tbody></table>';

test("criterion additions target one table, precede totals and inherit its cell formatting", () => {
  const source = html + mergedRubric;
  const authorization = { mode: "html_append_criteria", tableIndex: 2, headerRowIndex: 1, criterionRowIndices: [2], minimumAdditions: 1 };
  assert.deepEqual(inspectRubricTarget(source, authorization).levelNames, ["5", "1"]);
  const output = applyRubricStructureEdit(source, authorization, { criteria: [{ criterionName: "Evidence", descriptors: { 5: "Verifiable", 1: "Absent" } }] });
  assert.ok(output.startsWith(html));
  assert.ok(output.includes('<td><b>Evidence</b></td><td><span style="font:11pt Arial">Verifiable</span></td>'));
  assert.ok(output.indexOf('>Evidence<') < output.indexOf('TOTAL: 5'));
  assert.ok(output.includes('<td><b>Content</b></td><td><span style="font:11pt Arial">Complete</span></td>'));
});

test("rating additions expand merged headers and column definitions without changing existing descriptors or totals", () => {
  const source = html + mergedRubric;
  const authorization = { mode: "html_append_levels", tableIndex: 2, headerRowIndex: 1, criterionRowIndices: [2], minimumAdditions: 1 };
  const changes = { levels: [{ levelName: "0", levelDescriptors: { Content: "No submission" } }] };
  const output = applyRubricStructureEdit(source, authorization, changes);
  assert.ok(output.startsWith(html));
  assert.ok(output.includes('colspan="3">RATING'));
  assert.ok(output.includes('<td><b>1</b></td><td><b>0</b></td>'));
  assert.ok(output.includes('<span style="font:11pt Arial">No submission</span>'));
  assert.ok(output.includes('TOTAL: 5'));
  const baseline = { rubric: source, other: "Keep" };
  const group = { operation: "APPEND", targetSection: "rubric", authorization, changes };
  const candidate = applyGroupToContents({ contents: baseline, group }).updatedContents;
  assert.equal(verifyPreservationInvariants({ baselineContents: baseline, candidateContents: candidate, operation: "APPEND", targetSection: "rubric", group }).preserved, true);
});

test("a proposed edit must change wording, cannot echo unchanged context, and can request clarification", () => {
  const range = { nodeId: "node_section_text_text_0", findText: "target" };
  const task = buildContentDeltaTask({ authorization: { ranges: [range] }, baseValue: "<p>Preserved prefix: target</p>", instruction: "Revise target" });
  assert.ok(task.ground({ clarification: null, edits: [{ ...range, replaceText: "target" }] }).error);
  assert.ok(task.ground({ clarification: null, edits: [{ ...range, replaceText: "Preserved prefix: new wording" }] }).error);
  assert.equal(task.ground({ clarification: null, edits: [{ ...range, replaceText: "new wording" }] }).error, null);
  assert.throws(() => task.ground({ clarification: "Which table?", edits: [] }), error => error.requiresClarification);
  assert.throws(() => task.zodSchema.parse({ clarification: null, edits: [{ ...range, nodeId: "wrong", replaceText: "new" }] }), /Copy the authorized/);
});

test("Windows newlines map to original text positions without editing surrounding bytes", () => {
  const source = "<p>First line\r\nSecond &amp; final</p>";
  const ranges = [{ nodeId: "text_0", findText: "Second & final" }];
  assert.equal(applyRichtextEdits(source, { ranges }, { edits: [{ ...ranges[0], replaceText: "Revised" }] }), "<p>First line\r\nRevised</p>");
});

test("criterion additions align merged rating headers and preserve a separate score column", () => {
  const source = '<h4>Project rubric</h4><table><tbody><tr><th rowspan="2">Criteria</th><th colspan="4">Rating</th><th rowspan="2">Score</th></tr><tr><th>20</th><th>15</th><th>10</th><th>5</th></tr><tr><td>Research</td><td>Complete</td><td>Relevant</td><td>Partial</td><td>Incomplete</td><td>____ / 20</td></tr><tr><td>Ethics</td><td>Complete ethics</td><td>Relevant ethics</td><td>Partial ethics</td><td>Incomplete ethics</td><td>____ / 20</td></tr><tr><td colspan="5">Total</td><td>____ / 100</td></tr></tbody></table><p>Keep the note.</p>';
  const target = { tableIndex: 0, headerRowIndex: 1, criterionRowIndices: [2, 3] };
  const inspected = inspectRubricTarget(source, target);
  assert.deepEqual(inspected.levelNames, ['20', '15', '10', '5']);
  assert.deepEqual(inspected.levelColumns, [1, 2, 3, 4]);
  const output = applyRubricStructureEdit(source, { ...target, mode: 'html_append_criteria', minimumAdditions: 1 }, {
    criteria: [{ criterionName: 'Timeliness', descriptors: { 20: 'On time', 15: 'One day late', 10: 'Two days late', 5: 'More than two days late' } }],
  });
  const added = '<tr><td>Timeliness</td><td>On time</td><td>One day late</td><td>Two days late</td><td>More than two days late</td><td>____ / 20</td></tr>';
  assert.equal(output, source.replace('<tr><td colspan="5">Total', added + '<tr><td colspan="5">Total'));
  assert.throws(() => inspectRubricTarget(source, { ...target, headerRowIndex: 0 }), /unmerged rating-level header/);
});
