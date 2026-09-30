"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { enforceEditRunStructure } = require("../src/modules/ai/generation/enforce-edit-structure");

test("row-count mismatch restores the source section verbatim", () => {
  const currentContents = {
    grading_system: [
      { criteria: "Quizzes", percentage: "20%" },
      { criteria: "Lab Exercises", percentage: "25%" },
      { criteria: "Major Exams", percentage: "25%" },
      { criteria: "Project", percentage: "30%" },
      { criteria: "Total", percentage: "100%" },
    ],
  };
  // Model consolidated 5 rows to 4 — a structure violation we cannot re-align safely.
  const suggestion = {
    grading_system: [
      { criteria: "Class Standing", percentage: "45%" },
      { criteria: "Major Examinations", percentage: "25%" },
      { criteria: "Project", percentage: "30%" },
      { criteria: "Total", percentage: "100%" },
    ],
  };

  enforceEditRunStructure(suggestion, currentContents, ["grading_system"]);

  assert.equal(suggestion.grading_system.length, 5, "row count restored to source");
  assert.deepEqual(
    suggestion.grading_system.map((r) => r.percentage),
    ["20%", "25%", "25%", "30%", "100%"],
    "no weight is corrupted",
  );
  assert.equal(suggestion.grading_system[0].criteria, "Quizzes", "source rows restored, not mis-paired");
});

test("equal row count keeps reworded text and pins weights by index", () => {
  const currentContents = { rows: [{ n: "1", label: "A" }, { n: "2", label: "B" }] };
  const suggestion = {
    rows: [{ n: "9", label: "A reworded" }, { n: "8", label: "B reworded" }],
  };
  enforceEditRunStructure(suggestion, currentContents, ["rows"]);
  assert.equal(suggestion.rows[0].n, "1", "numeric field pinned to source");
  assert.equal(suggestion.rows[1].n, "2", "numeric field pinned to source");
  assert.equal(suggestion.rows[0].label, "A reworded", "text field kept from model");
  assert.equal(suggestion.rows[1].label, "B reworded", "text field kept from model");
});

test("leaves non-numeric rows and absent sections untouched", () => {
  const currentContents = { course_outcomes: ["a", "b"], grading_system: [{ p: "10%" }] };
  const suggestion = { course_outcomes: ["a reworded", "b reworded"] };
  enforceEditRunStructure(suggestion, currentContents, ["course_outcomes", "grading_system"]);
  assert.deepEqual(suggestion.course_outcomes, ["a reworded", "b reworded"], "string rows are not restored");
  assert.equal(suggestion.grading_system, undefined, "model-dropped section left as-is");
});
