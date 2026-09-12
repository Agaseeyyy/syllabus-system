"use strict";

// Contract tests for resolveSelectedProgramOutcomes, the pure helper that
// resolves the requested program outcomes for a draft created from a
// repository entry. Extracted from createDraftFromRepository.
// Run: node --test tests/

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const helperPath = path.resolve(__dirname, "..", "src", "modules", "syllabus", "utils", "program-outcomes.js");
const { resolveSelectedProgramOutcomes } = require(helperPath);

const AVAILABLE = [
  { id: "po1", code: "PO1", statement: "Communicate effectively" },
  { id: "po2", code: "PO2", statement: "Solve problems" },
  { id: "po3", code: "PO3", statement: "Work in teams" },
];

test("returns [] when nothing is selected on either side", () => {
  assert.deepEqual(resolveSelectedProgramOutcomes(undefined, undefined, AVAILABLE), []);
  assert.deepEqual(resolveSelectedProgramOutcomes([], undefined, AVAILABLE), []);
});

test("maps selected id strings to available PO objects in selection order", () => {
  const result = resolveSelectedProgramOutcomes(["po3", "po1"], undefined, AVAILABLE);
  assert.deepEqual(result, [AVAILABLE[2], AVAILABLE[0]]);
});

test("maps selected {id} objects to available PO objects", () => {
  const result = resolveSelectedProgramOutcomes([{ id: "po2" }], undefined, AVAILABLE);
  assert.deepEqual(result, [AVAILABLE[1]]);
});

test("accepts mixed strings and objects", () => {
  const result = resolveSelectedProgramOutcomes(["po1", { id: "po3" }], undefined, AVAILABLE);
  assert.deepEqual(result, [AVAILABLE[0], AVAILABLE[2]]);
});

test("drops selections that are not available", () => {
  const result = resolveSelectedProgramOutcomes(["po1", "poX", "po2"], undefined, AVAILABLE);
  assert.deepEqual(result, [AVAILABLE[0], AVAILABLE[1]]);
});

test("drops selections with missing or falsy ids", () => {
  const result = resolveSelectedProgramOutcomes([{ code: "PO9" }, null, "po1"], undefined, AVAILABLE);
  assert.deepEqual(result, [AVAILABLE[0]]);
});

test("falls back to source selections when data has none", () => {
  const result = resolveSelectedProgramOutcomes(undefined, ["po2"], AVAILABLE);
  assert.deepEqual(result, [AVAILABLE[1]]);
});

test("keeps duplicate selections in order (no dedupe)", () => {
  // Matches the original inline code, which iterated the raw selection
  // list and did not deduplicate repeated ids.
  const result = resolveSelectedProgramOutcomes(["po1", "po1", "po2"], undefined, AVAILABLE);
  assert.deepEqual(result, [AVAILABLE[0], AVAILABLE[0], AVAILABLE[1]]);
});

test("explicit empty data selection wins over source selections", () => {
  // Mirrors the original ?? chain: only null/undefined falls through to
  // the source list, so an explicit [] from the caller is kept.
  const result = resolveSelectedProgramOutcomes([], ["po1"], AVAILABLE);
  assert.deepEqual(result, []);
});

test("returns [] when selections reference an empty available set", () => {
  assert.deepEqual(resolveSelectedProgramOutcomes(["po1"], undefined, []), []);
  assert.deepEqual(resolveSelectedProgramOutcomes(["po1"], undefined, undefined), []);
});
