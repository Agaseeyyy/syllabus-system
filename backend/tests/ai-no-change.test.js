"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  NO_CHANGE_MESSAGE,
  isExplicitNoChangeInstruction,
  isNoChangeOutcome,
} = require("../src/modules/ai/generation/no-op");

test("explicit no-change instructions are recognized", () => {
  for (const instruction of [
    "Do not change anything. The syllabus is complete and correct.",
    "Do not change anything in the learning plan.",
    "No changes are needed.",
    "Leave the syllabus unchanged.",
    "Nothing should change.",
  ]) {
    assert.equal(isExplicitNoChangeInstruction(instruction), true, instruction);
  }
});

test("a preservation clause inside an edit is not a no-op", () => {
  for (const instruction of [
    "Do not change anything else; add a new reference.",
    "Fill the empty assessment task cells.",
    "Update the references and keep the existing topics.",
  ]) {
    assert.equal(isExplicitNoChangeInstruction(instruction), false, instruction);
  }
});

test("a planner no-edit outcome is a successful no-change result", () => {
  const error = Object.assign(new Error("No edits planned. The learning plan will remain unchanged."), {
    reasonCode: "CONSTRAINT_VIOLATION",
  });
  assert.equal(isNoChangeOutcome(error), true);
  assert.equal(isNoChangeOutcome(Object.assign(new Error("Which weighting should win?"), {
    reasonCode: "CONSTRAINT_VIOLATION",
  })), false);
  assert.equal(isNoChangeOutcome(Object.assign(new Error("No edits planned."), {
    reasonCode: "AMBIGUOUS_TARGET",
  })), false);
  assert.equal(NO_CHANGE_MESSAGE, "No changes were requested. The syllabus remains unchanged.");
});
