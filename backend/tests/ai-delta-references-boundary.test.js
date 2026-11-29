"use strict";

// The references column is server-owned for loop rows. APPEND has no saved
// bibliography; REGENERATE keeps each saved citation through the merger; and
// replace_row carries the saved row forward. Requiring a non-empty references
// cell from the model forces fabrication or burns the repair retry budget.

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildAppendDeltaSchema,
  buildAppendPrompt,
  buildReplaceRowDeltaSchema,
  buildReplaceRowPrompt,
  buildRowsDeltaSchema,
  buildSectionRewritePrompt,
} = require("../src/modules/ai/generation/delta-prompts");
const { applyGroupToContents } = require("../src/modules/ai/generation/delta-merger");
const { validateProposal } = require("../src/modules/ai/generation/proposal-service");

const LOOP = {
  name: "learning_plan",
  fields: [
    { name: "week", label: "Week", semantic: { role: "week_range", confirmed: true } },
    { name: "topic", label: "Topic", semantic: { role: "learning_content", confirmed: true } },
    { name: "outcomes", label: "Outcomes", semantic: { role: "learning_outcome", confirmed: true } },
    { name: "references", label: "References", semantic: { role: "references", confirmed: true } },
  ],
};
const STRUCTURE = { loops: [LOOP], variables: [] };

function regenerate(contents, changes) {
  return applyGroupToContents({
    contents,
    group: {
      id: "g1",
      operation: "REGENERATE",
      targetSection: "learning_plan",
      authorization: { mode: "section_rows" },
      changes,
    },
    structure: STRUCTURE,
  }).updatedContents;
}

test("APPEND does not require the server-owned references cell", () => {
  const schema = buildAppendDeltaSchema(LOOP, { minimumAdditions: 1 });
  const row = { week: "Week 19", topic: "Review", outcomes: "Summarize the term." };
  const parsed = schema.safeParse({ newRows: [row] });
  assert.equal(parsed.success, true);
  const prompt = buildAppendPrompt({ targetSection: "learning_plan", loop: LOOP, minimumAdditions: 1, existingRows: [] });
  assert.doesNotMatch(prompt, /"references":/);
  assert.match(prompt, /"week":/);
  assert.match(prompt, /"topic":/);
});

test("section_rows does not require the server-owned references cell", () => {
  const schema = buildRowsDeltaSchema(LOOP, { minimumAdditions: 1 });
  const row = { week: "Week 19", topic: "Review", outcomes: "Summarize the term." };
  assert.equal(schema.safeParse({ rows: [row] }).success, true);
  // A model that still writes a citation is not rejected: the merger keeps a
  // non-blank model-provided reference instead of overwriting it. An explicit
  // empty cell is blank too — it is restored from the saved row, not retried.
  assert.equal(schema.safeParse({ rows: [{ ...row, references: "A model citation." }] }).success, true);
  assert.equal(schema.safeParse({ rows: [{ ...row, references: "" }] }).success, true);

  const prompt = buildSectionRewritePrompt({ targetSection: "learning_plan", loop: LOOP, minimumAdditions: 1, existingValue: [] });
  assert.doesNotMatch(prompt, /"references":/);
  assert.doesNotMatch(prompt, /"references": non-empty text/);
  assert.match(prompt, /"week":/);
  assert.match(prompt, /"topic":/);
  assert.match(prompt, /TEMPLATE FIELDS:/);
});

test("REGENERATE preserves saved references by _rowId even after a reorder", () => {
  const contents = { learning_plan: [
    { _rowId: "r1", week: "Week 1", topic: "A", outcomes: "O1", references: "REF-1" },
    { _rowId: "r2", week: "Week 2", topic: "B", outcomes: "O2", references: "REF-2" },
  ] };
  const changes = [
    { _rowId: "r2", week: "Week 2", topic: "B2", outcomes: "O2b", references: "" },
    { _rowId: "r1", week: "Week 1", topic: "A2", outcomes: "O1b" },
  ];
  const out = regenerate(contents, changes);
  assert.equal(out.learning_plan[0].references, "REF-2", "blank cell filled from the matching saved id");
  assert.equal(out.learning_plan[1].references, "REF-1", "omitted cell filled from the matching saved id");
  assert.equal(changes[0].references, "", "the proposal's own changes object is not mutated");
});

test("REGENERATE preserves saved references by row index when ids are absent", () => {
  const contents = { learning_plan: [
    { week: "Week 1", topic: "A", outcomes: "O1", references: "REF-1" },
    { week: "Week 2", topic: "B", outcomes: "O2", references: "REF-2" },
  ] };
  const changes = [
    { week: "Week 1", topic: "A2", outcomes: "O1b", references: "   " },
    { week: "Week 2", topic: "B2", outcomes: "O2b" },
  ];
  const out = regenerate(contents, changes);
  assert.equal(out.learning_plan[0].references, "REF-1", "whitespace-only cell counts as blank");
  assert.equal(out.learning_plan[1].references, "REF-2", "omitted cell filled by index");
});

test("REGENERATE index fallback refuses a row whose week no longer matches", () => {
  const contents = { learning_plan: [
    { _rowId: "r1", week: "Week 1", topic: "A", outcomes: "O1", references: "REF-1" },
    { _rowId: "r2", week: "Week 2", topic: "B", outcomes: "O2", references: "REF-2" },
  ] };
  const changes = [
    { week: "Week 0", topic: "New", outcomes: "O0" },
    { week: "Week 1", topic: "A", outcomes: "O1b" },
  ];
  const out = regenerate(contents, changes);
  assert.equal(Object.hasOwn(out.learning_plan[0], "references"), false, "an inserted Week 0 row must not inherit REF-1");
  assert.equal(Object.hasOwn(out.learning_plan[1], "references"), false, "a shifted Week 1 row is not matched to saved Week 2");
});

test("REGENERATE index fallback matches by topic when there is no week column", () => {
  const topicOnly = {
    name: "learning_plan",
    fields: [
      { name: "topic", semantic: { role: "learning_content", confirmed: true } },
      { name: "references", semantic: { role: "references", confirmed: true } },
    ],
  };
  const contents = { learning_plan: [
    { topic: "Orientation", references: "REF-1" },
    { topic: "Algorithms", references: "REF-2" },
  ] };
  const out = applyGroupToContents({
    contents,
    group: {
      operation: "REGENERATE", targetSection: "learning_plan",
      authorization: { mode: "section_rows" },
      changes: [{ topic: "New topic" }, { topic: "Algorithms" }],
    },
    structure: { loops: [topicOnly], variables: [] },
  }).updatedContents;
  assert.equal(Object.hasOwn(out.learning_plan[0], "references"), false);
  assert.equal(out.learning_plan[1].references, "REF-2");
});

test("REGENERATE keeps a non-blank model-provided reference", () => {
  const contents = { learning_plan: [
    { _rowId: "r1", week: "Week 1", topic: "A", outcomes: "O1", references: "REF-1" },
  ] };
  const changes = [{ _rowId: "r1", week: "Week 1", topic: "A2", outcomes: "O1b", references: "MODEL-REF" }];
  assert.equal(regenerate(contents, changes).learning_plan[0].references, "MODEL-REF");
});

test("REGENERATE does not borrow a citation for an unmatched row id", () => {
  const contents = { learning_plan: [{ _rowId: "r1", week: "Week 1", topic: "A", outcomes: "O1", references: "REF-1" }] };
  const changes = [{ _rowId: "brand-new", week: "Week 2", topic: "B", outcomes: "O2" }];
  const out = regenerate(contents, changes);
  assert.equal(Object.hasOwn(out.learning_plan[0], "references"), false);
});

test("replace_row does not require references when it is not authorized", () => {
  const authorizedLoop = { ...LOOP, fields: LOOP.fields.filter(field => field.name !== "references") };
  const schema = buildReplaceRowDeltaSchema(authorizedLoop);
  const row = { week: "Week 19", topic: "Review", outcomes: "Summarize the term." };
  assert.equal(schema.safeParse({ row }).success, true);

  const prompt = buildReplaceRowPrompt({ targetSection: "learning_plan", rowIndex: 0, loop: LOOP });
  assert.doesNotMatch(prompt, /"references":/);
  assert.match(prompt, /"week":/);

  // Tolerant parsing: even when the field is present in the editable loop, it
  // is optional and accepts an empty cell. The prompt still never asks for it
  // and the merger still restores the saved citation.
  const withRefs = buildReplaceRowDeltaSchema(LOOP);
  assert.equal(withRefs.safeParse({ row }).success, true);
  assert.equal(withRefs.safeParse({ row: { ...row, references: "" } }).success, true);
});

test("production-shaped authorization.fields cannot re-enable model-authored references", () => {
  // edit-scope lists every editable column, including references, for every
  // row operation. That list is not a citation grant and must not leak into
  // the replace prompt.
  const editableFields = LOOP.fields.map(field => field.name);
  assert.ok(editableFields.includes("references"));
  const prompt = buildReplaceRowPrompt({
    targetSection: "learning_plan", rowIndex: 0, loop: LOOP,
    // The builder takes no fields option; passing the production list anyway
    // proves it cannot be used as a back door.
    fields: editableFields,
  });
  assert.doesNotMatch(prompt, /"references":/);
  assert.match(prompt, /Do not emit the references column/);
  assert.match(prompt, /"week":/);
});

test("replace prompt shows the saved row without references or row metadata", () => {
  const savedRow = {
    _rowId: "r1",
    week: "Week 1",
    topic: "Saved topic",
    outcomes: "Saved outcome",
    references: "REF-1",
  };
  const prompt = buildReplaceRowPrompt({
    targetSection: "learning_plan", rowIndex: 0, loop: LOOP, existingRow: savedRow,
  });
  assert.match(prompt, /Saved topic/);
  assert.match(prompt, /Saved outcome/);
  assert.match(prompt, /Week 1/);
  assert.doesNotMatch(prompt, /\(no saved content\)/);
  assert.doesNotMatch(prompt, /REF-1/);
  assert.doesNotMatch(prompt, /"references":/);
  assert.doesNotMatch(prompt, /_rowId/);
  assert.match(prompt, /Do not emit the references column/);
});

test("whole-row REPLACE always keeps a saved non-blank reference", () => {
  const contents = { learning_plan: [
    { _rowId: "r1", week: "Week 1", topic: "A", outcomes: "O1", references: "REF-1" },
    { _rowId: "r2", week: "Week 2", topic: "B", outcomes: "O2", references: "REF-2" },
  ] };
  const replace = (modelReferences) => applyGroupToContents({
    contents,
    group: {
      id: "r",
      operation: "REPLACE", targetSection: "learning_plan", targetRowIndex: 0,
      authorization: { mode: "replace_row", rowIndex: 0 },
      changes: { replacement: {
        week: "Week 1", topic: "A2", outcomes: "O1b",
        ...(modelReferences === undefined ? {} : { references: modelReferences }),
      } },
    },
    structure: STRUCTURE,
  }).updatedContents;

  assert.equal(replace(undefined).learning_plan[0].references, "REF-1", "omitted value keeps the saved citation");
  assert.equal(replace("").learning_plan[0].references, "REF-1", "empty value keeps the saved citation");
  assert.equal(replace("MODEL-REF").learning_plan[0].references, "REF-1", "a fabricated value never overwrites the saved citation");
  assert.equal(replace("MODEL-REF").learning_plan[1].references, "REF-2", "the sibling row is untouched");
});

test("a REGENERATE proposal with a preserved citation still validates", () => {
  const contents = { learning_plan: [
    { _rowId: "r1", week: "Week 1", topic: "A", outcomes: "O1", references: "REF-1" },
  ] };
  const proposal = { groups: [{
    id: "g1",
    operation: "REGENERATE",
    targetSection: "learning_plan",
    authorization: { mode: "section_rows" },
    changes: [{ _rowId: "r1", week: "Week 1", topic: "A2", outcomes: "O1b" }],
  }] };
  const result = validateProposal(proposal, contents, { structure: STRUCTURE });
  assert.deepEqual(result.errors, []);
  assert.equal(result.candidateContents.learning_plan[0].references, "REF-1");
});
