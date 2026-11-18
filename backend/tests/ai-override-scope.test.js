"use strict";

// §49 anti-smuggling boundary: the include_anyway override payload is legal
// ONLY when every named book is flagged by the answered clarification on the
// current pending proposal of this draft and instructor.

const test = require("node:test");
const assert = require("node:assert/strict");
const { prisma } = require("../src/shared/lib/db");
const { validateOverrideEvidenceForBooks } = require("../src/modules/ai/ai.controller");

const answered = (overrides = {}) => ({
  kind: "unsupported_selection",
  bookIds: ["allowed-1", "allowed-2"],
  supportedBookIds: [],
  reason: "requested_addition_count_unmet",
  options: ["exclude", "move_to_additional", "include_anyway"],
  resolved: true,
  resolvedOption: "include_anyway",
  ...overrides,
});

function mockPending(question) {
  const originalFindMany = prisma.syllabusAiUpdate.findMany;
  prisma.syllabusAiUpdate.findMany = async () => [{
    id: "prop_pending", syllabusId: "draft", actorId: "instructor", status: "PROPOSED",
    groups: [{ metadata: { clarification: question } }],
  }];
  return () => { prisma.syllabusAiUpdate.findMany = originalFindMany; };
}

test("an override accepts a subset of the answered clarification's flagged books", async () => {
  const restore = mockPending(answered());
  try {
    assert.deepEqual(
      await validateOverrideEvidenceForBooks({ syllabusId: "draft", actorId: "instructor", requested: ["allowed-2"] }),
      ["allowed-2"],
    );
  } finally {
    restore();
  }
});

test("an override refuses a book outside the answered clarification with a structured 400", async () => {
  const restore = mockPending(answered());
  try {
    await assert.rejects(
      validateOverrideEvidenceForBooks({ syllabusId: "draft", actorId: "instructor", requested: ["allowed-1", "smuggled"] }),
      (error) => {
        assert.equal(error.status, 400);
        assert.equal(error.data.reasonCode, "OVERRIDE_OUT_OF_SCOPE");
        assert.match(error.message, /smuggled/);
        assert.deepEqual(error.data.outsideBookIds, ["smuggled"]);
        assert.deepEqual(error.data.flaggedBookIds, ["allowed-1", "allowed-2"]);
        return true;
      },
    );
  } finally {
    restore();
  }
});

test("an override needs an include_anyway-answered clarification on the current proposal", async () => {
  const restore = mockPending(answered({ resolved: false, resolvedOption: undefined }));
  try {
    await assert.rejects(
      validateOverrideEvidenceForBooks({ syllabusId: "draft", actorId: "instructor", requested: ["allowed-1"] }),
      /no pending clarification answered with include_anyway/,
    );
  } finally {
    restore();
  }
});

test("an override with no matching pending proposal is refused", async () => {
  const restore = mockPending(null);
  try {
    await assert.rejects(
      validateOverrideEvidenceForBooks({ syllabusId: "draft", actorId: "instructor", requested: ["allowed-1"] }),
      /no pending clarification answered with include_anyway/,
    );
  } finally {
    restore();
  }
});
