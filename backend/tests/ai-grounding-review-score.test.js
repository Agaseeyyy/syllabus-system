"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { scoreGroundingReview } = require("../scripts/score-grounding-review");

test("review scores exclude unknown labels and unavailable predictions", () => {
  const review = { cases: [
    { caseId: "a", facultyLabel: "supported" }, { caseId: "b", facultyLabel: "partial" },
    { caseId: "c", facultyLabel: "supported" }, { caseId: "d", facultyLabel: null },
    { caseId: "e", facultyLabel: "unavailable" }, { caseId: "f", facultyLabel: "unsupported" },
  ] };
  const predictions = { cases: [
    { caseId: "a", verdict: "supported" }, { caseId: "b", verdict: "supported" },
    { caseId: "c", verdict: "partial" }, { caseId: "f", verdict: "unavailable" },
  ] };
  const result = scoreGroundingReview(review, predictions);
  assert.equal(result.selectedPrecision, 0.5);
  assert.equal(result.falseRejectAmongSuitable, 0.5);
  assert.equal(result.counts.unjudged, 1);
  assert.equal(result.counts.cannotJudge, 1);
  assert.equal(result.counts.predictionUnavailable, 1);
  assert.throws(() => scoreGroundingReview(review, { cases: [{ caseId: "a", verdict: "supported" }, { caseId: "a", verdict: "partial" }] }), /unique/);
});
