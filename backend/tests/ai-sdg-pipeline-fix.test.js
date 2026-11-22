"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");

const { weekSpanFrom } = require("../src/modules/ai/generation/delta-validator");
const { ReplacementTextSchema, visibleText } = require("../src/modules/ai/generation/operation-text");
const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");
const { detectLinkedDrift, hasTeachingChange } = require("../src/modules/ai/generation/linked-sections");
const { runOperationUpdate, promisedMetadataFields, promisedMetadataLanded } = require("../src/modules/ai/generation/operation-run");
const { mapDocumentSdgs } = require("../src/modules/sdg/semantic-mapping");

// ---------------------------------------------------------------------------
// Fix 4a — fragmented span week parsing (delta-validator.js:115)
// ---------------------------------------------------------------------------
test("weekSpanFrom joins split inline spans instead of inventing week numbers", () => {
  assert.deepEqual(weekSpanFrom("<p><span>Week 1</span><span>1</span><span>-12</span></p>"), { start: 11, end: 12 });
  assert.deepEqual(weekSpanFrom("<p><span>Week </span><span>1</span><span>3</span><span>-15</span></p>"), { start: 13, end: 15 });
  assert.deepEqual(weekSpanFrom("<p><span>Week 1</span><span>6-18</span></p>"), { start: 16, end: 18 });
  // ordinary and block-rich cells are unchanged
  assert.deepEqual(weekSpanFrom("<p style='margin-top:0pt'><span>Week 1</span></p>"), { start: 1, end: 1 });
  assert.deepEqual(weekSpanFrom("Weeks 2 - 4"), { start: 2, end: 4 });
  assert.deepEqual(weekSpanFrom("16-18"), { start: 16, end: 18 });
  assert.equal(weekSpanFrom("Contact hours: 3"), null);
});

// ---------------------------------------------------------------------------
// Fix 1a — value schema accepts the structured SDG payload, plain string still valid
// ---------------------------------------------------------------------------
test("the replacement value schema stays backward compatible and carries sdgIds", () => {
  assert.equal(ReplacementTextSchema.parse("Course Orientation"), "Course Orientation");
  assert.deepEqual(ReplacementTextSchema.parse({ text: "Course Orientation", marks: [{ findText: "Course", mark: "bold" }] }).marks, [{ findText: "Course", mark: "bold" }]);
  const structured = ReplacementTextSchema.parse({ text: "Course Orientation", sdgIds: ["SDG4", "SDG9"] });
  assert.deepEqual(structured.sdgIds, ["SDG4", "SDG9"]);
  assert.deepEqual(structured.marks, []);
  assert.throws(() => ReplacementTextSchema.parse({ text: "x", sdgIds: [4] }), /sdgIds/);
});

// ---------------------------------------------------------------------------
// Fixes 1b / 2 — executor writes _sdgIds and keeps the cell byte-identical /
// markup intact when only SDGs change or the topic is reworded.
// ---------------------------------------------------------------------------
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
const ROW_ID = "11111111-1111-4111-a111-111111111111";
const planRow = () => ({ _rowId: ROW_ID, _sdgIds: "[]", time_frame: "<p><span>Week 1</span></p>", content_area: RICH_TOPIC });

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

test("an SDG-only value writes _sdgIds without touching the topic text or HTML", () => {
  const originals = [planRow()];
  const text = visibleText(RICH_TOPIC);
  const { candidate } = applyToTopic({ text, sdgIds: ["SDG4", "SDG9", "SDG11"] }, originals);
  assert.equal(candidate[0]._sdgIds, '["SDG4","SDG9","SDG11"]');
  assert.equal(candidate[0].content_area, RICH_TOPIC, "no cosmetic HTML flattening");
  assert.equal(candidate[0].time_frame, originals[0].time_frame);
  assert.equal(originals[0]._sdgIds, "[]", "baseline is not mutated");
});

test("a genuine reword keeps the cell's block and inline markup", () => {
  const { candidate } = applyToTopic({ text: "Course Orientation\nRevised Capstone Guidelines and Deliverables" });
  assert.match(candidate[0].content_area, /<p style="text-align:left;margin-top:0pt;margin-bottom:10pt;line-height:1\.15">/);
  assert.match(candidate[0].content_area, /<span>Course Orientation<\/span>/);
  assert.match(candidate[0].content_area, /<span>Revised Capstone Guidelines and Deliverables<\/span>/);
  assert.doesNotMatch(candidate[0].content_area, /<p>Course Orientation<br>/);
});

test("marked replacements keep the established strip-then-remark behavior", () => {
  const source = [{ _rowId: "row-1", _sdgIds: "[]", time_frame: "<p>Week 1</p>",
    content_area: '<p><strong>CO1:</strong> Old statement.</p>' }];
  const { candidate } = applyToTopic({ text: "CO1: New statement.", marks: [{ findText: "CO1:", mark: "bold" }] }, source);
  assert.equal(candidate[0].content_area, "<p><strong>CO1:</strong> New statement.</p>");
});

// ---------------------------------------------------------------------------
// Fix 4b/c — no false Week 1 card for an SDG-only plan change, and private
// metadata never counts as a substantive change.
// ---------------------------------------------------------------------------
const field = name => ({ name, label: name, valueSource: "user", semantic: { id: name, role: "generic", confirmed: true } });
const outlineLoop = { name: "course_outline", label: "Course Outline", valueSource: "user",
  semantic: { id: "outline-id", role: "course_outline", confirmed: true },
  fields: [{ ...field("week_range"), binding: "week_range" }, { ...field("learning_content"), binding: "learning_content" }] };
const linkedStructure = { variables: [], loops: [outlineLoop, planLoop] };
const outlineRows = [
  { week_range: "<p><span><strong><em>Week 1</em></strong></span></p>",
    learning_content: "<p><span>Course Orientation</span></p><p><span>Laboratory Manual Orientation</span></p><p><span>Capstone Project 2 Guidelines and Deliverables</span></p>" },
  { week_range: "<p><span>Week 1</span><span>1</span><span>-12</span></p>", learning_content: "<p>Preliminary pages and bibliography formatting</p>" },
  { week_range: "<p><span>Week </span><span>1</span><span>3</span><span>-15</span></p>", learning_content: "<p>Final Oral Defense</p>" },
  { week_range: "<p><span>Week 1</span><span>6-18</span></p>", learning_content: "<p>Paper Publication Preparation</p>" },
];
const linkedPlanRows = [
  { _sdgIds: '["SDG4","SDG9","SDG11"]', time_frame: "<p><span>Week 1</span></p>",
    content_area: "<p>Course Orientation</p><p>Capstone Project 2 Guidelines and Deliverables</p>" },
  { _sdgIds: "[]", time_frame: "<p>Weeks 11-12</p>", content_area: "<p>Preliminary pages and bibliography formatting</p>" },
  { _sdgIds: "[]", time_frame: "<p>Weeks 13-15</p>", content_area: "<p>Final Oral Defense</p>" },
  { _sdgIds: "[]", time_frame: "<p>Weeks 16-18</p>", content_area: "<p>Paper Publication Preparation</p>" },
];

test("an SDG-only plan change never produces a linked Week 1 card", () => {
  const findings = detectLinkedDrift({ contents: { course_outline: outlineRows, learning_plan: linkedPlanRows },
    structure: linkedStructure, changedSections: ["learning_plan"] });
  assert.deepEqual(findings, []);
  assert.equal(hasTeachingChange([{ _sdgIds: "[]", content_area: "<p>A</p>" }], [{ _sdgIds: '["SDG4"]', content_area: "<p>A</p>" }]), false);
  assert.equal(hasTeachingChange([{ _sdgIds: "[]", content_area: "<p>A</p>" }], [{ _sdgIds: "[]", content_area: "<p>B</p>" }]), true);
});

// ---------------------------------------------------------------------------
// Fix 3 — generic vacuity guard and truthful ALREADY_SATISFIED terminal
// ---------------------------------------------------------------------------
test("the operation planner keeps SDG-only requests as metadata-only replacements", async () => {
  const { resolveOperationScopes } = require("../src/modules/ai/generation/operation-planner");
  const simple = { variables: [{ name: "authored", valueSource: "user" }], loops: [] };
  let sawRule = false;
  await resolveOperationScopes({ instruction: "add topic sdgs for the content area, do not change already existing topics there",
    keys: ["authored"], currentContents: { authored: "<p>Original.</p>" }, structure: simple,
    callModel: async args => {
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const input = JSON.parse(args.syllabusPrompt);
        sawRule = input.rules.some(rule => /SDG-only topic request/.test(rule) && /replace_text/.test(rule) && /Never plan insert_text/.test(rule));
        const block = input.catalogue[0].targets.find(target => target.kind === "block");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [{
          kind: "replace_text", targetId: block.id, selectionIds: [], anchorId: null, position: "end",
          findText: "Original.", mark: null, listType: null, count: 1, instruction: "Keep the text and set sdgIds." }] };
      }
      return { approved: true, reason: "valid", message: null };
    } });
  assert.equal(sawRule, true);
});

test("the vacuity guard is generic and detects an unlanded structured payload", () => {
  assert.deepEqual([...promisedMetadataFields({ values: [{ value: { text: "x", sdgIds: ["SDG4"] } }] })], ["sdgIds"]);
  assert.deepEqual([...promisedMetadataFields({ values: [{ value: "plain text" }] })], []);
  const before = [{ _sdgIds: "[]" }];
  const landed = [{ _sdgIds: '["SDG4"]' }];
  const changes = { values: [{ value: { text: "x", sdgIds: ["SDG4"] } }] };
  assert.equal(promisedMetadataLanded({ changes, before, after: landed }), true);
  assert.equal(promisedMetadataLanded({ changes, before, after: before }), false);
});

function sdgPlanOperation(input) {
  const cell = input.catalogue[0].rows[0].cells.find(candidate => candidate.label === "Content Area");
  return { kind: "replace_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end",
    findText: null, mark: null, listType: null, count: 1,
    instruction: "Keep the existing content area text exactly as is and set _sdgIds to [\"SDG4\",\"SDG9\"]; do not add SDG labels to the topic text." };
}

function sdgRunParams(ids, observed) {
  const currentContents = { learning_plan: [planRow()], _courseSdgIds: '["SDG4","SDG9"]' };
  let sawStructuredTask = false;
  const callModel = async args => {
    if (args.systemPrompt.startsWith("Resolve an instructor")) {
      const input = JSON.parse(args.syllabusPrompt);
      return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [sdgPlanOperation(input)] };
    }
    if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
    const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
    sawStructuredTask = input.tasks[0].isTopicSdgTarget === true && typeof input.tasks[0].currentText === "string";
    return { values: [{ operationId: input.tasks[0].operation.id, value: { text: input.tasks[0].currentText, sdgIds: ids } }] };
  };
  return { params: { instruction: "add topic sdgs for the content area, do not change already existing topics there",
    keys: ["learning_plan"], currentContents, structure: planStructure, course: {}, curriculumContext: {}, callModel },
    currentContents, sawStructuredTask: () => sawStructuredTask, observed };
}

test("the operation value prompt exposes the topic-SDG target and the executor lands the IDs", async () => {
  const run = sdgRunParams(["SDG4", "SDG9"]);
  const result = await runOperationUpdate(run.params);
  assert.equal(run.sawStructuredTask(), true);
  assert.deepEqual(result.groups[0].changes.values[0].value.sdgIds, ["SDG4", "SDG9"]);
  const candidate = applyOperationGroup(run.currentContents.learning_plan, result.groups[0].authorization, result.groups[0].changes, planStructure);
  assert.equal(candidate[0]._sdgIds, '["SDG4","SDG9"]');
  assert.equal(candidate[0].content_area, RICH_TOPIC);
});

test("structured mapping renders the footer from the written _sdgIds", async () => {
  const contents = { learning_plan: [{ _rowId: ROW_ID, _sdgIds: '["SDG4","SDG9"]',
    time_frame: "<p>Week 1</p>", content_area: RICH_TOPIC }] };
  const result = await mapDocumentSdgs(contents, planStructure, { structured: true });
  const cell = result.contents.learning_plan[0].content_area;
  assert.equal(cell.startsWith(RICH_TOPIC), true, "topic text is preserved verbatim before the footer");
  assert.match(cell, /data-sdg-focus="true"/);
  assert.match(cell, /\(4\)/);
  assert.match(cell, /\(9\)/);
  assert.deepEqual(result.mappings[0].ids, ["SDG4", "SDG9"]);
});

test("a promised-but-empty SDG payload ends as ALREADY_SATISFIED, never done with an empty proposal", async () => {
  const run = sdgRunParams([]);
  await assert.rejects(runOperationUpdate(run.params), error => {
    assert.equal(error.reasonCode, "ALREADY_SATISFIED");
    assert.match(error.message, /already present/);
    return true;
  });
});
