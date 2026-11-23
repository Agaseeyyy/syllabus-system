"use strict";

// §87 — SDG-only topic text pinning + whitespace-tolerant equivalence guard.
// Regression coverage for the paraphrase test finding: the value model can echo
// the topic but drop the space at a `</p>` block boundary, which used to defeat
// the exact-string equivalence guard and fuse topic spans.

const test = require("node:test");
const assert = require("node:assert/strict");
const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");

const { ReplacementTextSchema, visibleText, normalizedVisibleText, applyTextOperation } = require("../src/modules/ai/generation/operation-text");
const { parse, render, buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");
const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");

const topicField = { name: "content_area", label: "Content Area", valueSource: "user", binding: "learning_content",
  semantic: { id: "topic-field-id", role: "learning_content", confirmed: true } };
const weekField = { name: "time_frame", label: "Time Frame", valueSource: "user", binding: "week_range",
  semantic: { id: "week-field-id", role: "week_range", confirmed: true } };
const planLoop = { name: "learning_plan", label: "Learning Plan", valueSource: "user",
  semantic: { id: "plan-id", role: "learning_plan", confirmed: true }, topicSdgFieldId: "topic-field-id",
  fields: [weekField, topicField] };
const planStructure = { variables: [], loops: [planLoop] };

const RICH_TOPIC = '<p style="text-align:left;margin-top:0pt;margin-bottom:10pt;line-height:1.15"><span>Course Orientation</span></p>'
  + '<p style="text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1.15"><span>Capstone Project 2 Guidelines an</span><span>d </span><span>D</span><span>eliverables</span></p>';
const CANONICAL = visibleText(RICH_TOPIC);
const DROPPED_SPACE = "Course OrientationCapstone Project 2 Guidelines and Deliverables";
const ROW_ID = "11111111-1111-4111-a111-111111111111";
const planRow = (sdgIds = "[]") => ({ _rowId: ROW_ID, _sdgIds: sdgIds, time_frame: "<p><span>Week 1</span></p>", content_area: RICH_TOPIC });

function applyToTopic(value, originals = [planRow()]) {
  const document = buildOperationDocument({ contents: { learning_plan: originals }, structure: planStructure, keys: ["learning_plan"] });
  const cell = [...document.targets.values()].find(target => target.kind === "cell" && target.field === "content_area" && target.rowIndex === 0);
  assert.ok(cell, "the learning-content cell is an editable operation target");
  const operation = { id: "op-1", kind: "replace_text", targetId: cell.id, selectionIds: [], anchorId: null,
    position: "end", findText: null, mark: null, listType: null, count: 1, instruction: "add topic sdgs", dependsOn: [] };
  const authorization = { mode: "document_operations", targetSection: "learning_plan", definition: planLoop, operations: [operation],
    constraints: { termWeeks: 19, careWeeks: [] } };
  const candidate = applyOperationGroup(originals, authorization, { values: [{ operationId: operation.id, value }] }, planStructure);
  return { candidate, cell, originals };
}

// ---------------------------------------------------------------------------
// Normalization primitive
// ---------------------------------------------------------------------------
test("normalizedVisibleText collapses block-boundary whitespace but not real text changes", () => {
  assert.equal(CANONICAL, "Course Orientation Capstone Project 2 Guidelines and Deliverables");
  assert.equal(normalizedVisibleText(RICH_TOPIC), normalizedVisibleText(CANONICAL));
  assert.equal(normalizedVisibleText(CANONICAL), normalizedVisibleText(DROPPED_SPACE));
  assert.notEqual(normalizedVisibleText(CANONICAL), normalizedVisibleText("Digital Logic capstone"));
  assert.notEqual(normalizedVisibleText(CANONICAL), normalizedVisibleText(CANONICAL + " Extra"));
  assert.notEqual(normalizedVisibleText(CANONICAL), normalizedVisibleText(CANONICAL.slice(0, -1)));
});

// ---------------------------------------------------------------------------
// Fix 2 — executor equivalence guard (operation-text.js)
// ---------------------------------------------------------------------------
test("SDG-only exact echo: 0 rewrites, IDs written", () => {
  const originals = [planRow()];
  const { candidate } = applyToTopic({ text: CANONICAL, sdgIds: ["SDG4", "SDG9", "SDG11"] }, originals);
  assert.equal(candidate[0].content_area, RICH_TOPIC, "topic HTML byte-identical");
  assert.equal(candidate[0]._sdgIds, '["SDG4","SDG9","SDG11"]');
  assert.equal(originals[0].content_area, RICH_TOPIC, "baseline untouched");
});

test("SDG-only dropped </p> boundary space: 0 rewrites, no span fusion", () => {
  const originals = [planRow()];
  const { candidate } = applyToTopic({ text: DROPPED_SPACE, sdgIds: ["SDG4", "SDG9", "SDG11"] }, originals);
  assert.equal(candidate[0].content_area, RICH_TOPIC, "missing block space is a whitespace-only echo, skipped");
  assert.equal(candidate[0]._sdgIds, '["SDG4","SDG9","SDG11"]');
});

test("a genuine reword still rewrites the cell and does not add SDG IDs", () => {
  const originals = [planRow()];
  const { candidate } = applyToTopic({ text: "Digital Logic\nRevised Capstone Guidelines" }, originals);
  assert.notEqual(candidate[0].content_area, RICH_TOPIC);
  assert.match(candidate[0].content_area, /Digital Logic/);
  assert.equal(candidate[0]._sdgIds, "[]");
});

test("genuinely different text is never suppressed as equivalent", () => {
  const originals = [planRow()];
  const { candidate } = applyToTopic({ text: "A completely different topic" }, originals);
  assert.notEqual(candidate[0].content_area, RICH_TOPIC);
  assert.equal(visibleText(candidate[0].content_area), "A completely different topic");
});

test("reword + SDG combined case updates both text and IDs", () => {
  const originals = [planRow()];
  const { candidate } = applyToTopic({ text: "Digital Logic\nRevised Capstone Guidelines", sdgIds: ["SDG9"] }, originals);
  assert.match(candidate[0].content_area, /Digital Logic/);
  assert.notEqual(candidate[0].content_area, RICH_TOPIC);
  assert.equal(candidate[0]._sdgIds, '["SDG9"]');
});

test("clear-SDG value clears metadata while keeping topic text byte-identical", () => {
  const originals = [planRow('["SDG4","SDG9"]')];
  const { candidate } = applyToTopic({ text: DROPPED_SPACE, sdgIds: [] }, originals);
  assert.equal(candidate[0]._sdgIds, "[]");
  assert.equal(candidate[0].content_area, RICH_TOPIC);
});

test("insert_text (APPEND) is unaffected by the whole-cell equivalence guard", () => {
  const doc = parse("<p>Alpha</p>");
  const node = doc.childNodes[0];
  applyTextOperation({ kind: "cell", node, root: doc }, { kind: "insert_text", findText: "", position: "after" }, "Beta", []);
  const html = render(doc);
  assert.match(html, /Beta/);
  assert.match(html, /Alpha/);
});

test("marked replacements still apply their marks (formatting-only change not suppressed)", () => {
  const source = [{ _rowId: "row-1", _sdgIds: "[]", time_frame: "<p>Week 1</p>",
    content_area: '<p><strong>CO1:</strong> Old statement.</p>' }];
  const { candidate } = applyToTopic({ text: "CO1: Old statement.", marks: [{ findText: "CO1:", mark: "bold" }] }, source);
  assert.equal(candidate[0].content_area, "<p><strong>CO1:</strong> Old statement.</p>");
});

// ---------------------------------------------------------------------------
// Fix 1 — value-step pinning (operation-run.js)
// ---------------------------------------------------------------------------
function sdgPlanOperation(input) {
  const cell = input.catalogue[0].rows[0].cells.find(candidate => candidate.label === "Content Area");
  return { kind: "replace_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end",
    findText: null, mark: null, listType: null, count: 1,
    instruction: "Keep the existing content area text exactly as is and set sdgIds; do not add SDG labels to the topic text." };
}

async function runWithEcho(echoText, ids, initialSdgIds = "[]") {
  const currentContents = { learning_plan: [planRow(initialSdgIds)], _courseSdgIds: '["SDG4","SDG9","SDG11"]' };
  let sawTask = false;
  const callModel = async args => {
    if (args.systemPrompt.startsWith("Resolve an instructor")) {
      const input = JSON.parse(args.syllabusPrompt);
      return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [sdgPlanOperation(input)] };
    }
    if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
    const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
    sawTask = input.tasks[0].isTopicSdgTarget === true && input.tasks[0].currentText === CANONICAL;
    return { values: [{ operationId: input.tasks[0].operation.id, value: { text: echoText, sdgIds: ids } }] };
  };
  const result = await runOperationUpdate({ instruction: "add topic sdgs for the content area, do not change already existing topics there",
    keys: ["learning_plan"], currentContents, structure: planStructure, course: {}, curriculumContext: {}, callModel });
  return { result, currentContents, sawTask: () => sawTask };
}

test("value step pins a dropped-boundary-space echo to the canonical currentText", async () => {
  const run = await runWithEcho(DROPPED_SPACE, ["SDG4", "SDG9", "SDG11"]);
  assert.equal(run.sawTask(), true);
  const stored = run.result.groups[0].changes.values[0].value;
  assert.equal(stored.text, CANONICAL, "model echo replaced with server canonical text");
  assert.deepEqual(stored.sdgIds, ["SDG4", "SDG9", "SDG11"]);
  const candidate = applyOperationGroup(run.currentContents.learning_plan, run.result.groups[0].authorization, run.result.groups[0].changes, planStructure);
  assert.equal(candidate[0].content_area, RICH_TOPIC, "cell byte-identical after apply");
  assert.equal(candidate[0]._sdgIds, '["SDG4","SDG9","SDG11"]');
});

test("value step pins an exact echo too (no-op pin)", async () => {
  const run = await runWithEcho(CANONICAL, ["SDG4"]);
  assert.equal(run.result.groups[0].changes.values[0].value.text, CANONICAL);
  const candidate = applyOperationGroup(run.currentContents.learning_plan, run.result.groups[0].authorization, run.result.groups[0].changes, planStructure);
  assert.equal(candidate[0].content_area, RICH_TOPIC);
  assert.equal(candidate[0]._sdgIds, '["SDG4"]');
});

test("value step does NOT pin a genuine reword that also carries SDG IDs", async () => {
  const REWORD = "Digital Logic capstone revised";
  const run = await runWithEcho(REWORD, ["SDG11"]);
  assert.equal(run.result.groups[0].changes.values[0].value.text, REWORD, "reword preserved verbatim");
  const candidate = applyOperationGroup(run.currentContents.learning_plan, run.result.groups[0].authorization, run.result.groups[0].changes, planStructure);
  assert.match(candidate[0].content_area, /Digital Logic capstone revised/);
  assert.notEqual(candidate[0].content_area, RICH_TOPIC);
  assert.equal(candidate[0]._sdgIds, '["SDG11"]');
});

test("value step supports a clear-SDG task without pinning away the clear", async () => {
  const run = await runWithEcho(DROPPED_SPACE, [], '["SDG4"]');
  assert.equal(run.result.groups[0].changes.values[0].value.text, CANONICAL);
  const candidate = applyOperationGroup(run.currentContents.learning_plan, run.result.groups[0].authorization, run.result.groups[0].changes, planStructure);
  assert.equal(candidate[0]._sdgIds, "[]");
  assert.equal(candidate[0].content_area, RICH_TOPIC);
});

test("ReplacementTextSchema still accepts plain text and marked/SDG values", () => {
  assert.equal(ReplacementTextSchema.parse("plain"), "plain");
  assert.deepEqual(ReplacementTextSchema.parse({ text: CANONICAL, sdgIds: ["SDG4"] }).sdgIds, ["SDG4"]);
});
