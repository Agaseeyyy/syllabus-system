"use strict";

// APPEND owns teaching cells only. Weekly citations are server-planned, and a
// new row has no saved bibliography, so requiring a non-empty references cell
// forces the model to fabricate one or burn the repair retry budget.

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildAppendDeltaSchema,
  buildAppendPrompt,
  buildRowsDeltaSchema,
} = require("../src/modules/ai/generation/delta-prompts");

const LOOP = {
  name: "learning_plan",
  fields: [
    { name: "week", label: "Week", semantic: { role: "week_range", confirmed: true } },
    { name: "topic", label: "Topic", semantic: { role: "learning_content", confirmed: true } },
    { name: "outcomes", label: "Outcomes", semantic: { role: "learning_outcome", confirmed: true } },
    { name: "references", label: "References", semantic: { role: "references", confirmed: true } },
  ],
};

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

test("section_rows still asks for the full saved row shape", () => {
  const schema = buildRowsDeltaSchema(LOOP, { minimumAdditions: 1 });
  const row = { week: "Week 19", topic: "Review", outcomes: "Summarize the term." };
  const parsed = schema.safeParse({ rows: [row] });
  assert.equal(parsed.success, false, "the full-section path still keeps references in its row contract");
  assert.ok(parsed.error.issues.some(issue => issue.path.join(".") === "rows.0.references"));
});
