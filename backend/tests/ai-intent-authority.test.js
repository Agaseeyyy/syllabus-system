"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { interpretRequestSemantics, resolveInterpretation } = require("../src/modules/ai/generation/request-interpretation");
const { parseRequestedReferenceCount, referenceCountPolicy } = require("../src/modules/ai/references/reference-count");

test("a negated reference verb is not an action", () => {
  assert.deepEqual(interpretRequestSemantics("Add no references to the bibliography.").referenceActions, []);
  assert.deepEqual(interpretRequestSemantics("Do not add any references.").referenceActions, []);
  assert.deepEqual(interpretRequestSemantics("Never update the references.").referenceActions, []);
});

test("a negation in another clause does not silence a real request", () => {
  assert.deepEqual(interpretRequestSemantics("Do not change the title; add three references.").referenceActions, ["add"]);
});

test("rules never add a reference action beside a model answer", () => {
  const unsure = resolveInterpretation({
    raw: { referenceActions: [], confidence: 0.5 },
    instruction: "Add three recent references about sampling.",
  });
  assert.equal(unsure.mode, "supplement");
  assert.deepEqual(unsure.referenceActions, []);

  const noModel = resolveInterpretation({ raw: null, instruction: "Add three recent references about sampling." });
  assert.equal(noModel.mode, "regex");
  assert.deepEqual(noModel.referenceActions, ["add"]);
});

test("a count must modify the reference noun", () => {
  assert.deepEqual(parseRequestedReferenceCount("Add three recent references about sampling."), { count: 3, verb: "add" });
  assert.deepEqual(parseRequestedReferenceCount("Replace the list with ten recent sources."), { count: 10, verb: "replace" });
  assert.equal(parseRequestedReferenceCount("Add a 3-week module about references to the topic."), null);
  assert.equal(parseRequestedReferenceCount("Cover the last 6 weeks of references review."), null);
});

test("a count only constrains reference work the classifier confirmed", () => {
  assert.equal(referenceCountPolicy({ instruction: "Add a 3-week module about references.", referenceActions: [] }), null);
  assert.deepEqual(
    referenceCountPolicy({ instruction: "Add three recent references.", referenceActions: ["add"] }),
    { action: "add", count: 3 },
  );
});
