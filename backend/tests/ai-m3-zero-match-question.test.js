"use strict";

// §78/M3 — the "Add reference citations for Weeks 6-7 in the Learning Plan."
// replay produced an honest evidence refusal but a DISHONEST clarification: it
// named the model-attached Case Studies record as an unsupported "selected
// book" even though the instructor selected nothing and the gate never judged
// that record. This file pins the truthful question and the untouched contract.

const test = require("node:test");
const assert = require("node:assert/strict");
const { parseRequestedReferenceCount } = require("../src/modules/ai/references/reference-count");
const {
  buildUnsupportedSelectionQuestion, zeroMatchQuestionBooks, clarificationEventText,
  mergeUnsupportedSelectionQuestions,
} = require("../src/modules/ai/generation/reference-postprocess");

const EVIDENCE = require("../../test-records/three-defects/evidence-M3.json");
const CASE_STUDIES = "cmu1poagp0c6lf18kcsys135p";
const EXACT_INSTRUCTION = "Add reference citations for Weeks 6-7 in the Learning Plan.";
const GATE = EVIDENCE.M3_clarification.gateDiagnostics;

function registryBooks() {
  return [
    { id: CASE_STUDIES, title: "Case studies in needs assessment" },
    ...[...new Set(GATE.map(entry => entry.bookId))].map(id => ({ id, title: `Judged candidate ${id.slice(0, 8)}` })),
  ];
}

test("the exact M3 instruction asks for no numeric reference count (plural is not a count)", () => {
  assert.equal(parseRequestedReferenceCount(EXACT_INSTRUCTION), null);
  assert.equal(parseRequestedReferenceCount("add reference citation for week 6-7 in the learning plan."), null);
  assert.deepEqual(parseRequestedReferenceCount("add two citations for Week 6"), { count: 2, verb: "add" });
  assert.equal(parseRequestedReferenceCount("Week 5 references"), null);
});

test("with no instructor selection the question names only gate-judged candidates", () => {
  const proposalBooks = EVIDENCE.M3_clarification.bookIds.map(id => ({ id, title: EVIDENCE.M3_clarification.titles[id] }));
  const judged = zeroMatchQuestionBooks({ plannerBooks: proposalBooks, gateDiagnostics: GATE,
    registryBooks: registryBooks(), noInstructorSelection: true });
  assert.ok(judged.length > 0);
  assert.ok(judged.every(book => GATE.some(entry => entry.bookId === book.id)), "every named book was actually judged");
  assert.equal(judged.some(book => book.id === CASE_STUDIES), false, "the unjudged Case Studies proposal is not named");
  // A genuine instructor selection keeps the original book set untouched.
  const selected = zeroMatchQuestionBooks({ plannerBooks: proposalBooks, gateDiagnostics: GATE,
    registryBooks: registryBooks(), noInstructorSelection: false });
  assert.deepEqual(selected, proposalBooks);
  // Without recorded gate reasons the model-attached books are still only
  // candidates (never "selected books"); the card stays reachable.
  const fallback = zeroMatchQuestionBooks({ plannerBooks: proposalBooks, gateDiagnostics: [],
    registryBooks: registryBooks(), noInstructorSelection: true });
  assert.deepEqual(fallback, proposalBooks);
  assert.doesNotMatch(clarificationEventText({ bookIds: fallback.map(book => book.id), noInstructorSelection: true }), /selected book/);
});

test("the rebuilt zero-match question keeps the kind/reason/options contract and is truthful", () => {
  const judged = zeroMatchQuestionBooks({ plannerBooks: [{ id: CASE_STUDIES, title: "Case studies in needs assessment" }],
    gateDiagnostics: GATE, registryBooks: registryBooks(), noInstructorSelection: true });
  const question = buildUnsupportedSelectionQuestion({ requestedBooks: judged, sources: [],
    requestedLines: EVIDENCE.M3_clarification.lines, gateDiagnostics: GATE });
  question.noInstructorSelection = true;
  assert.equal(question.kind, "unsupported_selection");
  assert.equal(question.reason, "requested_addition_count_unmet");
  assert.deepEqual(question.options, ["exclude", "move_to_additional", "include_anyway"]);
  assert.deepEqual(question.bookIds, judged.map(book => book.id));
  assert.equal(question.bookIds.includes(CASE_STUDIES), false, "never claims Case Studies was a selected book");
  assert.equal(question.supportedBookIds.length, 0);
  assert.deepEqual(question.gateDiagnostics.map(entry => entry.bookId),
    EVIDENCE.M3_clarification.gateDiagnostics.map(entry => entry.bookId), "the real judge reasons travel with the question");

  const event = clarificationEventText(question);
  assert.match(event, /candidate book/);
  assert.doesNotMatch(event, /selected book/);
  // Genuine selections keep byte-identical wording.
  assert.match(clarificationEventText({ bookIds: [CASE_STUDIES], noInstructorSelection: false }), /1 selected book could not be supported/);
});

test("§79: the candidate-source flag survives question construction and the multi-row merge", () => {
  const candidate = buildUnsupportedSelectionQuestion({
    requestedBooks: [{ id: "cand_1", title: "Candidate book" }],
    sources: [], requestedLines: [], gateDiagnostics: GATE, selectionSource: "candidate",
  });
  assert.equal(candidate.selectionSource, "candidate", "the renderer can tell candidates from selections");
  // Live C1 lost the flag here: the merged proposal-level question is what the
  // card actually receives.
  const merged = mergeUnsupportedSelectionQuestions([candidate]);
  assert.equal(merged.selectionSource, "candidate");
  assert.equal(merged.noInstructorSelection, true);
  const selected = buildUnsupportedSelectionQuestion({
    requestedBooks: [{ id: "sel_1", title: "Selected book" }], sources: [],
  });
  assert.equal(selected.selectionSource, "instructor");
  const mixed = mergeUnsupportedSelectionQuestions([candidate, selected]);
  assert.equal(mixed.selectionSource, "instructor", "mixed sources keep the conservative wording");
});
