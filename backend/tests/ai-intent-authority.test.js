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

test("selected-book phrasing anchors the add intent when the classifier returns none", () => {
  // Live P4r: "Add the selected book ... to Weeks 2-3 of the Learning Plan"
  // classified as no reference action, so the placement request never reached
  // the reference pipeline. The feature's own phrasing anchors the add.
  const classified = resolveInterpretation({
    raw: { referenceActions: [], confidence: 0.5 },
    instruction: "Add the selected book Automation Network Selection to Weeks 2-3 of the Learning Plan.",
  });
  assert.equal(classified.mode, "supplement");
  assert.deepEqual(classified.referenceActions, ["add"]);

  // Without the feature's phrasing the classifier's empty answer stands.
  const unanchored = resolveInterpretation({
    raw: { referenceActions: [], confidence: 0.5 },
    instruction: "Add three recent references about sampling.",
  });
  assert.deepEqual(unanchored.referenceActions, []);

  // Same nouns, different intent: removals, negations and questions carry
  // "selected book(s)" without an affirmative add-verb — never an add. And a
  // plain add-references request without the selection phrase is likewise
  // never overridden: the anchor needs the noun AND the verb together.
  const removal = resolveInterpretation({
    raw: { referenceActions: [], confidence: 0.5 },
    instruction: "Remove the selected books from the Learning Plan.",
  });
  assert.deepEqual(removal.referenceActions, []);
  const negated = resolveInterpretation({
    raw: { referenceActions: [], confidence: 0.5 },
    instruction: "Do not add the selected books this time.",
  });
  assert.deepEqual(negated.referenceActions, []);
  const question = resolveInterpretation({
    raw: { referenceActions: [], confidence: 0.5 },
    instruction: "Why were the selected books not used in Weeks 2-3?",
  });
  assert.deepEqual(question.referenceActions, []);

  // And a model that DID return verbs is never overridden.
  const confident = resolveInterpretation({
    raw: { referenceActions: ["refresh"], confidence: 0.9 },
    instruction: "Add the selected books and refresh the bibliography.",
  });
  assert.deepEqual(confident.referenceActions, ["refresh"]);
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
