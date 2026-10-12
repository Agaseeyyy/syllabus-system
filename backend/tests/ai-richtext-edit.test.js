"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { richtextNodes, applyRichtextEdits, resolveRichtextAuthorization, buildRichtextDeltaTask } = require("../src/modules/ai/generation/richtext-edit");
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
    assert.equal(intent.authorization.mode, "semantic_richtext");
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

test("target resolver validates real node IDs and freezes ranges before generating wording", async () => {
  const target = richtextNodes(html).find(node => node.table === 1 && node.cell === 1);
  const authorization = await resolveRichtextAuthorization({ html, targetSection: "rubric", instruction: "Revise final descriptor", callModel: async args => {
    assert.ok(args.syllabusPrompt.includes('"table":1'));
    if (args.systemPrompt.startsWith("You verify")) return { approved: true, clarification: null };
    return { operation: "REFINE", tableTarget: null, minimumAdditions: 1, clarification: null, ranges: [{ nodeId: target.id, findText: target.text }] };
  } });
  const task = buildRichtextDeltaTask({ authorization, baseValue: html, instruction: "Revise final descriptor" });
  assert.throws(() => task.zodSchema.parse({ edits: [{ nodeId: "text_0", findText: target.text, replaceText: "Wrong target" }] }));
  await assert.rejects(resolveRichtextAuthorization({ html, targetSection: "rubric", callModel: async () => ({ operation: "REFINE", tableTarget: null, minimumAdditions: 1, clarification: null, ranges: [{ nodeId: "missing", findText: "Content" }] }) }), /does not exist/);
});

test("ambiguous, contradictory and structural requests clarify without authorizing a rewrite", async () => {
  await assert.rejects(resolveRichtextAuthorization({ html, targetSection: "rubric", callModel: async () => ({ operation: "CLARIFY", tableTarget: null, minimumAdditions: 1, clarification: "Which rubric?", ranges: [] }) }), error => error.requiresClarification && error.message === "Which rubric?");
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

test("structural target resolver uses actual rating and criterion labels, not template naming", async () => {
  const result = await resolveRichtextAuthorization({ html: mergedRubric, targetSection: "rubric", callModel: async () => ({ operation: "APPEND_CRITERIA", clarification: null, ranges: [], tableTarget: { tableIndex: 0, headerRowIndex: 1, criterionRowIndices: [2] }, minimumAdditions: 1 }) });
  assert.equal(result.mode, "html_append_criteria");
  assert.deepEqual(result.levelNames, ["5", "1"]);
  assert.deepEqual(result.criterionNames, ["Content"]);
});

test("a proposed edit must change wording, cannot echo unchanged context, and can request clarification", () => {
  const range = { nodeId: "text_0", findText: "target" };
  const task = buildRichtextDeltaTask({ authorization: { ranges: [range] }, baseValue: "<p>Preserved prefix: target</p>", instruction: "Revise target" });
  assert.ok(task.ground({ clarification: null, edits: [{ ...range, replaceText: "target" }] }).error);
  assert.ok(task.ground({ clarification: null, edits: [{ ...range, replaceText: "Preserved prefix: new wording" }] }).error);
  assert.equal(task.ground({ clarification: null, edits: [{ ...range, replaceText: "new wording" }] }).error, null);
  assert.throws(() => task.ground({ clarification: "Which table?", edits: [] }), error => error.requiresClarification);
  assert.throws(() => task.zodSchema.parse({ clarification: null, edits: [{ ...range, nodeId: "wrong", replaceText: "new" }] }), /copy the authorized/);
});

test("Windows newlines map to original text positions without editing surrounding bytes", () => {
  const source = "<p>First line\r\nSecond &amp; final</p>";
  const ranges = [{ nodeId: "text_0", findText: "Second & final" }];
  assert.equal(applyRichtextEdits(source, { ranges }, { edits: [{ ...ranges[0], replaceText: "Revised" }] }), "<p>First line\r\nRevised</p>");
});

test("a separate ambiguity check can reject an editor's arbitrary choice among repeated descriptors", async () => {
  const target = richtextNodes(html).find(node => node.table === 1 && node.cell === 1);
  await assert.rejects(resolveRichtextAuthorization({ html, targetSection: "rubric", instruction: "Improve the Quality descriptor", callModel: async args => {
    if (args.systemPrompt.startsWith("You verify")) return { approved: false, clarification: "Which rubric table should change?" };
    return { operation: "REFINE", tableTarget: null, minimumAdditions: 1, clarification: null, ranges: [{ nodeId: target.id, findText: target.text }] };
  } }), error => error.requiresClarification && error.message === "Which rubric table should change?");
});
