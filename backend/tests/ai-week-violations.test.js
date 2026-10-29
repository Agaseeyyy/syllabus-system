"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { weekViolations, rowDeclaresCare } = require("../src/modules/ai/generation/delta-validator");

const rules = { weekField: "week", termWeeks: 19, careWeeks: [9, 19] };

test("a CARE row may move into the CARE week it names", () => {
  const violations = weekViolations({
    ...rules,
    originals: [{ week: "Week 18", content_area: "CARE WEEK" }],
    candidate: [{ week: "Week 19", content_area: "<p>CARE Week</p>" }],
  });
  assert.deepEqual(violations, []);
});

test("an instructional row still cannot enter a CARE week", () => {
  const violations = weekViolations({
    ...rules,
    originals: [{ week: "Weeks 10-17", content_area: "Data management" }],
    candidate: [{ week: "Week 19", content_area: "Final examination" }],
  });
  assert.deepEqual(violations.map(violation => violation.reasonCode), ["CONSTRAINT_VIOLATION"]);
});

test("a CARE row flagged as care_week is exempt", () => {
  const violations = weekViolations({
    ...rules,
    originals: [{ week: "Week 18", row_type: "care_week" }],
    candidate: [{ week: "Week 19", row_type: "care_week" }],
  });
  assert.deepEqual(violations, []);
});

test("an edited CARE row stays exempt when its original is CARE", () => {
  const violations = weekViolations({
    ...rules,
    originals: [{ week: "Week 18", content_area: "CARE WEEK" }],
    candidate: [{ week: "Week 19", content_area: "CARE WEEK Consultation and reflection" }],
  });
  assert.deepEqual(violations, []);
});

test("a topic that merely mentions CARE week is not exempt without a CARE original", () => {
  const violations = weekViolations({
    ...rules,
    originals: [{ week: "Weeks 10-17", content_area: "Data management" }],
    candidate: [{ week: "Week 19", content_area: "CARE week reflection paper" }],
  });
  assert.deepEqual(violations.map(violation => violation.reasonCode), ["CONSTRAINT_VIOLATION"]);
});

test("a moved CARE row still obeys the term bound", () => {
  const violations = weekViolations({
    ...rules,
    originals: [{ week: "Week 18", content_area: "CARE WEEK" }],
    candidate: [{ week: "Week 20", content_area: "CARE WEEK" }],
  });
  assert.deepEqual(violations.map(violation => violation.reasonCode), ["INVALID_GENERATION"]);
});

test("a newly appended CARE row is allowed", () => {
  const violations = weekViolations({
    ...rules,
    originals: [],
    candidate: [{ week: "Week 19", content_area: "CARE WEEK" }],
  });
  assert.deepEqual(violations, []);
});

test("the CARE label marks a cell, not a sentence that mentions it", () => {
  assert.equal(rowDeclaresCare({ week: "Week 10", content_area: "CARE WEEK" }), true);
  assert.equal(rowDeclaresCare({ content_area: "<p>CARE Week</p>" }), true);
  assert.equal(rowDeclaresCare({ content_area: "CARE WEEK Consultation and reflection" }), true);
  assert.equal(rowDeclaresCare({ flag: "care_week" }), true);
  assert.equal(rowDeclaresCare({ content_area: "<p>Guest lecture on CARE week policies</p>" }), false);
  assert.equal(rowDeclaresCare({ content_area: "Pre-Oral Defense" }), false);
  assert.equal(rowDeclaresCare({ content_area: "<p>Caring for the environment</p>" }), false);
});
