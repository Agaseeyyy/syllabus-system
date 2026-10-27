"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { learningPlanColumnRoles } = require("../src/modules/templates");
const { validateLearningPlanDelta, validateCourseOutcomesDelta } = require("../src/modules/ai/generation/delta-validator");
const { alignPlanReferencesToCitedBooks } = require("../src/modules/ai/references/plan-reference-alignment");

// The engine reads a column's MEANING from what the template declares, never
// from its name: an undeclared meaning is reported as a gap, not guessed.
test("column meanings resolve from confirmed roles and from bindings", () => {
  assert.deepEqual(learningPlanColumnRoles({
    fields: [
      { name: "weeks", binding: "week_range" },
      { name: "content_area", binding: "learning_content" },
      { name: "row_type", binding: "care_week_flag" },
      { name: "works_cited", binding: "references" },
    ],
  }), { weekField: "weeks", topicField: "content_area", careWeekField: "row_type", referencesField: "works_cited" });

  assert.equal(learningPlanColumnRoles({
    fields: [
      { name: "duration", semantic: { id: "d", role: "week_range", confirmed: true } },
      { name: "topic", binding: "week_range" },
    ],
  }).weekField, "duration");

  // A column that is merely called "week" declares nothing.
  assert.deepEqual(learningPlanColumnRoles({ fields: [{ name: "week" }, { name: "topic" }] }),
    { weekField: null, topicField: null, careWeekField: null, referencesField: null });
});

test("an undeclared week column is reported as a template gap, not a bad row", () => {
  const result = validateLearningPlanDelta({
    newRows: [{ week: "Week 3", topic: "Sorting" }],
    termWeeks: 18,
  });
  assert.equal(result.valid, false);
  assert.match(result.errors[0], /does not declare which column carries the week range/);
  assert.ok(!result.errors.some(error => /invalid week/.test(error)));
});

test("CARE weeks are checked only through the declared marker column", () => {
  const row = { weeks: "Week 9", content: "Graph traversal" };

  const undeclaredMarker = validateLearningPlanDelta({
    newRows: [row], weekField: "weeks", careWeeks: [9],
  });
  assert.equal(undeclaredMarker.valid, false);
  assert.match(undeclaredMarker.errors[0], /does not declare a CARE-week column/);

  const declaredMarker = validateLearningPlanDelta({
    newRows: [{ ...row, flag: "normal" }], weekField: "weeks", careWeekField: "flag", careWeeks: [9],
  });
  assert.equal(declaredMarker.valid, false);
  assert.match(declaredMarker.errors[0], /institutional CARE week/);

  assert.equal(validateLearningPlanDelta({
    newRows: [{ ...row, flag: "care_week" }], weekField: "weeks", careWeekField: "flag", careWeeks: [9],
  }).valid, true);

  // A topic that merely contains the word "care" is not a CARE week.
  assert.equal(validateLearningPlanDelta({
    newRows: [{ ...row, content: "Care ethics", flag: "normal" }],
    weekField: "weeks", careWeekField: "flag", careWeeks: [9],
  }).valid, false);
});

test("outcome statements need a declared column, outcome codes do not", () => {
  const undeclared = validateCourseOutcomesDelta({
    newOutcomes: [{ code: "CO3", description: "Apply sorting" }],
    existingOutcomes: [],
  });
  assert.equal(undeclared.valid, false);
  assert.match(undeclared.errors[0], /does not declare which column carries the course outcome statement/);

  // A template without a code column still gets its statements checked, and
  // simply goes without the duplicate-code rule.
  const statementsOnly = validateCourseOutcomesDelta({
    newOutcomes: [{ statement: "Apply sorting" }, { statement: "Analyse trade-offs" }],
    existingOutcomes: [{ statement: "Apply sorting" }],
    descriptionField: "statement",
    minimumAdditions: 2,
  });
  assert.equal(statementsOnly.valid, false);
  assert.match(statementsOnly.errors[0], /Required at least 2 new course outcomes/);

  assert.equal(validateCourseOutcomesDelta({
    newOutcomes: [{ statement: "Analyse trade-offs" }],
    existingOutcomes: [{ statement: "Analyse trade-offs" }],
    descriptionField: "statement",
  }).qualifying.length, 0);
});

test("plan-reference alignment writes only into a declared citation column", async () => {
  const rows = [{ topic: "Sorting", references: "old" }];
  const before = JSON.stringify(rows);

  assert.equal(await alignPlanReferencesToCitedBooks(rows, "Author. (2024). A Book.", {}), null);
  assert.equal(await alignPlanReferencesToCitedBooks(rows, "Author. (2024). A Book.",
    { topicField: "topic" }), null);
  assert.equal(JSON.stringify(rows), before, "no cell may be invented on a skipped alignment");
});
