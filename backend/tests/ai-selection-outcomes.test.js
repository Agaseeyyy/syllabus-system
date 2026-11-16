"use strict";

// Selection applicability guard: a formatting-only or non-citation authorized
// scope keeps the instructor's selection inert so it cannot widen the edit.
// The derived display-only selection summary and its accounting helpers were
// removed end-to-end; the support/citation machinery is unaffected.

const test = require("node:test");
const assert = require("node:assert/strict");

const { selectionScopeApplicable } = require("../src/modules/ai/references/selection-outcomes");

const APPLICABLE_STRUCTURE = {
  variables: [
    { name: "references", semantic: { confirmed: true, role: "references" } },
    { name: "policies", semantic: { confirmed: true, role: "generic" } },
  ],
  loops: [
    { name: "plan", semantic: { confirmed: true, role: "learning_plan" }, fields: [
      { name: "topic", semantic: { confirmed: true, role: "learning_content" } },
      { name: "refs", semantic: { confirmed: true, role: "references" } },
    ] },
    { name: "outcomes", semantic: { confirmed: true, role: "course_outcomes" }, fields: [
      { name: "code", semantic: { confirmed: true, role: "generic" } },
    ] },
  ],
};

test("selection applies only to authorized citation-bearing scopes", () => {
  const base = { structure: APPLICABLE_STRUCTURE, includesReferences: true };
  assert.equal(selectionScopeApplicable({ ...base, requestedScope: ["references"] }).applies, true);
  assert.equal(selectionScopeApplicable({ ...base, requestedScope: ["plan"] }).applies, true);
  assert.equal(selectionScopeApplicable({ ...base, requestedScope: ["policies", "outcomes"] }).applies, false,
    "an outline/policies-only edit has nowhere to cite a book");
  assert.equal(selectionScopeApplicable({ ...base, requestedScope: null }).applies, true, "whole generation uses the template");
  assert.equal(selectionScopeApplicable({ ...base, requestedScope: null, includesReferences: false }).applies, false);
});

test("formatting-only edits keep selection inert even when a reference section is in scope", () => {
  const result = selectionScopeApplicable({ structure: APPLICABLE_STRUCTURE, includesReferences: true,
    requestedScope: ["references"], referenceAction: "reformat" });
  assert.equal(result.applies, false);
  assert.equal(result.reason, "formatting_only");
});
