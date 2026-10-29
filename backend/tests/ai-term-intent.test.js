"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { extractRequestedTermWeeks, resolveInterpretation } = require("../src/modules/ai/generation/request-interpretation");

// The term is named by the term itself. A count attached to a content unit is
// not a term change, and these rules only run when no confident classification
// exists.
test("content units are never read as a term change", () => {
  for (const instruction of [
    "Add a 2-week module on research ethics.",
    "Compress the topics of weeks 5-6 into a 1-week unit.",
    "Cover the last 6 weeks with review sessions.",
    "Add a 4-week capstone preparation module.",
    "Plan a 3-week reading break.",
    "Spread the remaining topics over 19 weeks.",
  ]) {
    assert.equal(extractRequestedTermWeeks(instruction), null, instruction);
  }
});

test("a term change is still read from term-anchored wording", () => {
  assert.equal(extractRequestedTermWeeks("Fit the schedule to the 19-week term."), 19);
  assert.equal(extractRequestedTermWeeks("Make the term 18 weeks."), 18);
  assert.equal(extractRequestedTermWeeks("Set the term length to 16."), 16);
  assert.equal(extractRequestedTermWeeks("Number of weeks: 17"), 17);
});

test("a confident classifier's 'no term change' is not overridden by the rules", () => {
  const result = resolveInterpretation({
    raw: { requestedTermWeeks: null, confidence: 0.95 },
    instruction: "Add a 3-week module on research ethics.",
  });
  assert.equal(result.mode, "model");
  assert.equal(result.requestedTermWeeks, null);
  assert.equal(result.requestedTermWeeksAuthoritative, true);
});

test("a confident classifier's term reading is authoritative", () => {
  const result = resolveInterpretation({
    raw: { requestedTermWeeks: 18, confidence: 0.95 },
    instruction: "Make the term 18 weeks.",
  });
  assert.equal(result.requestedTermWeeks, 18);
  assert.equal(result.requestedTermWeeksAuthoritative, true);
});

test("a rules-only reading never becomes authoritative", () => {
  const result = resolveInterpretation({ raw: null, instruction: "Make the term 18 weeks." });
  assert.equal(result.mode, "regex");
  assert.equal(result.requestedTermWeeks, 18);
  assert.equal(result.requestedTermWeeksAuthoritative, false);
});
