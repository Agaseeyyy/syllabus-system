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

test("applies loop defaults by replacing the whole array", () => {
  const contents = { outcomes: [{ text: "draft row" }] };
  const lockedFields = { outcomes: [{ text: "locked row" }] };
  const result = applyStoredDefaultsToContents(contents, STRUCTURE, lockedFields);
  assert.deepEqual(result.outcomes, [{ text: "locked row" }]);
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
