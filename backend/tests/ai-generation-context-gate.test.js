"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
let context;
const contextPath = require.resolve("../src/modules/ai/generation/generation-context");
require.cache[contextPath] = { id: contextPath, filename: contextPath, loaded: true, exports: { getSyllabusContext: async () => context } };
const { loadGenerationContext } = require("../src/modules/ai/generation/generation-context-gate");

test("existing imported rubric revisions use saved context without inventing a course description", async () => {
  context = {
    course: { title: "Research in Computing" }, effectiveCourseDescription: "", effectiveSelectedPO: ["PO1"],
    template: { structure: { variables: [{ name: "arbitrary", semantic: { id: "71846c1c-dec0-432b-a930-e03c2357edc1", role: "rubric", confirmed: true } }] } },
    contents: { arbitrary: "<table><tr><td>Existing descriptor</td></tr></table>" },
  };
  const args = { syllabusId: "imported", mode: "section", targetSection: "71846c1c-dec0-432b-a930-e03c2357edc1", instruction: "Revise one descriptor" };
  const result = await loadGenerationContext(args);
  assert.equal(result.effectiveCourseDescription, "");
  assert.equal(result.context.contents.arbitrary, context.contents.arbitrary);
  assert.equal((await loadGenerationContext({ ...args, mode: "segment", targetSection: undefined, includeKeys: [args.targetSection] })).effectiveCourseDescription, "");
  await assert.rejects(loadGenerationContext({ ...args, mode: "segment", targetSection: undefined, includeKeys: [args.targetSection, "other"] }), /Course description is required/);
  await assert.rejects(loadGenerationContext({ ...args, mode: "full" }), /Course description is required/);
  await assert.rejects(loadGenerationContext({ ...args, targetSection: "other" }), /Course description is required/);
  await assert.rejects(loadGenerationContext({ ...args, instruction: "" }), /Course description is required/);
  context.contents.arbitrary = "";
  await assert.rejects(loadGenerationContext(args), /Course description is required/);
  context.contents.arbitrary = "Saved";
  context.template.structure.variables[0].semantic.confirmed = false;
  await assert.rejects(loadGenerationContext(args), /Course description is required/);
});
