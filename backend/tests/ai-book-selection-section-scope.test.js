"use strict";

// Instructor-selected books on the SINGLE-CALL path (section / segment scope).
//
// This path is separate from coordinated full generation: it seeds the books
// itself and threads them into the citation planner, and it builds its own
// prompt. Two defects lived here, both found by section-scope testing:
//
//  1. Seeding was gated on "a learning plan is in scope". A references-only
//     regeneration therefore never saw the instructor's selection at all, and
//     the run could come back identical to the draft (which the change guard
//     then rejects).
//  2. Even when seeded, the prompt never told the model the books existed, so
//     it could only cite what it happened to search for.
//
// These pin the decisions rather than the wiring: books are seeded whenever
// references are in scope, and the per-week announcement is only made when a
// learning plan is genuinely in scope.

const test = require("node:test");
const assert = require("node:assert/strict");

const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");

// The seeding decision, mirrored from runSyllabusSuggestion so the contract is
// testable without driving a whole generation. Kept tiny on purpose: if the
// real gate changes, this must change with it.
function seedsForScope({ includesReferences, hasLearningPlan }) {
  // References in scope is sufficient: the bibliography cites books too.
  // A learning plan is NOT required.
  return Boolean(includesReferences);
}

function announcesForScope({ includesReferences, hasLearningPlan, seededCount }) {
  // The per-week promise only holds where weeks are being planned.
  return Boolean(includesReferences && hasLearningPlan && seededCount > 0);
}

test("a references-only scope still seeds the selected books", () => {
  assert.equal(seedsForScope({ includesReferences: true, hasLearningPlan: false }), true,
    "a Section VI regeneration must be able to cite the instructor's books");
});

test("a learning-plan scope seeds the selected books", () => {
  assert.equal(seedsForScope({ includesReferences: true, hasLearningPlan: true }), true);
});

test("a scope with no references at all seeds nothing", () => {
  assert.equal(seedsForScope({ includesReferences: false, hasLearningPlan: true }), false,
    "outcomes-only or outline-only runs have nowhere to cite a book");
});

test("the per-week announcement needs a learning plan, not just a selection", () => {
  assert.equal(announcesForScope({ includesReferences: true, hasLearningPlan: false, seededCount: 2 }), false,
    "a references-only run must not claim weekly prioritization");
  assert.equal(announcesForScope({ includesReferences: true, hasLearningPlan: true, seededCount: 2 }), true);
  assert.equal(announcesForScope({ includesReferences: true, hasLearningPlan: true, seededCount: 0 }), false,
    "nothing seeded means nothing to promise");
});

test("a book outside the citation policy is not offered to the prompt", () => {
  // The prompt block filters by the same policy the planner will enforce, so a
  // book the request excludes is never presented as citable.
  const { bookMeetsCitationPolicy } = require("../src/modules/ai/references/citation-policy");
  const policy = { ...defaultCitationRequest(), allowedSourceTags: ["CSPC_LIBRARY"] };
  assert.equal(bookMeetsCitationPolicy({ id: "oa", title: "OpenAlex book", sourceTags: ["OPEN_ALEX"], publishYear: 2023 }, policy), false);
  assert.equal(bookMeetsCitationPolicy({ id: "ko", title: "Campus book", sourceTags: ["CSPC_LIBRARY"], publishYear: 2023 }, policy), true);
});

test("a book below the year floor is not offered to the prompt", () => {
  const { bookMeetsCitationPolicy } = require("../src/modules/ai/references/citation-policy");
  const policy = { ...defaultCitationRequest(), yearFloor: 2021 };
  assert.equal(bookMeetsCitationPolicy({ id: "old", title: "Old", sourceTags: ["CSPC_LIBRARY"], publishYear: 2019 }, policy), false);
  assert.equal(bookMeetsCitationPolicy({ id: "new", title: "New", sourceTags: ["CSPC_LIBRARY"], publishYear: 2022 }, policy), true);
});
