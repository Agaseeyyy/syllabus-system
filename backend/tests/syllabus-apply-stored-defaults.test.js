"use strict";

// Contract tests for applyStoredDefaultsToContents, the single canonical
// implementation in import/mapper.js. These tests lock the behavior both
// former copies (syllabus.service.js and import/mapper.js) provided before
// the 2026-09 deduplication: null-safe inputs, empty-string variable
// defaults, and unconditional loop-array defaults.
// Run: node --test tests/

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const mapperPath = path.resolve(__dirname, "..", "src", "modules", "syllabus", "import", "mapper.js");
const { applyStoredDefaultsToContents } = require(mapperPath);

const STRUCTURE = {
  variables: [{ name: "courseTitle" }, { name: "instructor" }, null],
  loops: [{ name: "outcomes" }, { name: "schedule" }],
};

test("fills empty-string variable fields from lockedFields", () => {
  const contents = { courseTitle: "", instructor: "Dr. Cruz" };
  const lockedFields = { courseTitle: "Stored Title", instructor: "Stored Name" };
  const result = applyStoredDefaultsToContents(contents, STRUCTURE, lockedFields);
  assert.equal(result.courseTitle, "Stored Title");
  assert.equal(result.instructor, "Dr. Cruz", "non-empty values are not overwritten");
});

test("ignores empty-string fields that are not template variables", () => {
  const contents = { notes: "" };
  const lockedFields = { notes: "Stored Notes" };
  const result = applyStoredDefaultsToContents(contents, STRUCTURE, lockedFields);
  assert.equal(result.notes, "");
});

// The deduplication test above locked the pre-2026-09 contract (replace the
// whole array). b8e16991 changed that on purpose: an unlocked loop merges the
// stored row into the imported one so authored cells survive, and only a loop
// the template marks locked is replaced outright.
test("stored loop rows replace a locked loop and only fill an unlocked one", () => {
  const locked = applyStoredDefaultsToContents(
    { outcomes: [{ text: "draft row" }] },
    { ...STRUCTURE, loops: [{ name: "outcomes", locked: true }] },
    { outcomes: [{ text: "locked row" }] },
  );
  assert.deepEqual(locked.outcomes, [{ text: "locked row" }]);

  const unlocked = applyStoredDefaultsToContents(
    { outcomes: [{ text: "draft row" }] },
    STRUCTURE,
    { outcomes: [{ text: "locked row", extra: "filled" }] },
  );
  assert.equal(unlocked.outcomes[0].text, "draft row", "imported cells are not replaced");
  assert.equal(unlocked.outcomes[0].extra, "filled", "missing cells come from the stored row");
});

test("ignores non-array values for loop fields", () => {
  const contents = { schedule: "keep" };
  const lockedFields = { schedule: "not an array" };
  const result = applyStoredDefaultsToContents(contents, STRUCTURE, lockedFields);
  assert.equal(result.schedule, "keep");
});

test("variable branch wins when a key is both variable and loop name", () => {
  const structure = { variables: [{ name: "dual" }], loops: [{ name: "dual" }] };
  const contents = { dual: "" };
  const lockedFields = { dual: "stored" };
  const result = applyStoredDefaultsToContents(contents, structure, lockedFields);
  assert.equal(result.dual, "stored");
});

test("null structure returns a shallow copy without throwing", () => {
  const contents = { courseTitle: "kept" };
  const result = applyStoredDefaultsToContents(contents, null, { courseTitle: "x" });
  assert.deepEqual(result, { courseTitle: "kept" });
});

test("null lockedFields returns a shallow copy without throwing", () => {
  const contents = { courseTitle: "kept" };
  const result = applyStoredDefaultsToContents(contents, STRUCTURE, null);
  assert.deepEqual(result, { courseTitle: "kept" });
});

test("does not mutate the input contents object", () => {
  const contents = { courseTitle: "", outcomes: [{ text: "orig" }] };
  const lockedFields = { courseTitle: "Stored", outcomes: [{ text: "locked" }] };
  applyStoredDefaultsToContents(contents, STRUCTURE, lockedFields);
  assert.equal(contents.courseTitle, "");
  assert.deepEqual(contents.outcomes, [{ text: "orig" }]);
});

test("handles null entries inside structure variable and loop lists", () => {
  const result = applyStoredDefaultsToContents(
    { courseTitle: "" },
    STRUCTURE,
    { courseTitle: "Stored" },
  );
  assert.equal(result.courseTitle, "Stored");
});
