"use strict";

// Guards added after an edge-case matrix found three failures in the
// instructor-selected-books work:
//  1. "from 3000" produced a future year floor that crashed generation
//     downstream in count/limit arithmetic.
//  2. The literal parser and the model's extraction disagreed, so a request
//     the model understood ("published after 2020") kept no floor at all.
//  3. A selected book excluded by the request's source or year constraints was
//     dropped without a word, so the instructor's selection looked broken.
//
// These pin the fixes. They are deliberately written as the failing inputs, not
// as restatements of the happy path that already passed.

const test = require("node:test");
const assert = require("node:assert/strict");

const { referenceYearWindow } = require("../src/modules/ai/generation/request-interpretation");
const { resolveCitationRequest, reconcileCitationRequest, citationPolicy, bookMeetsCitationPolicy, defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");

test("an already-extracted operation policy keeps model-only years and reconciles literal years", () => {
  const policy = { ...defaultCitationRequest(), yearFloor: 2021 };
  assert.equal(reconcileCitationRequest(policy, "Use books published after 2020").yearFloor, 2021);
  assert.throws(() => reconcileCitationRequest(policy, "Use books since 2022"), /could not be resolved consistently/);
  assert.equal(reconcileCitationRequest({ ...policy, yearFloor: null }, "Use books since 2022").yearFloor, 2022);
});

const YEAR = new Date().getFullYear();

test("a year that cannot be a publication year is ignored, not carried as a floor", () => {
  // These once flowed into requestedCount arithmetic and crashed the run.
  for (const instruction of ["from 3000", "from 1500", "from 0000", "since 3000", "from 9999"]) {
    assert.equal(referenceYearWindow(instruction), null, `"${instruction}" must not produce a floor`);
  }
});

test("the future-year guard keeps the upper bound generous but finite", () => {
  // Next year is plausibly already in print; far beyond it is not a constraint.
  assert.equal(referenceYearWindow(`from ${YEAR + 1}`), YEAR + 1);
  assert.equal(referenceYearWindow(`from ${YEAR + 2}`), null);
});

test("valid windows still parse exactly as before", () => {
  assert.equal(referenceYearWindow("last 8 years"), YEAR - 8);
  assert.equal(referenceYearWindow("since 2018"), 2018);
  assert.equal(referenceYearWindow("use books from the last 5 years"), YEAR - 5);
  assert.equal(referenceYearWindow("since 1999"), 1999);
  // A zero or over-long window is not a constraint.
  assert.equal(referenceYearWindow("last 0 years"), null);
  assert.equal(referenceYearWindow("last 99 years"), null);
  // No instruction, or an instruction that names no year.
  assert.equal(referenceYearWindow(""), null);
  assert.equal(referenceYearWindow(null), null);
  assert.equal(referenceYearWindow("go"), null);
  assert.equal(referenceYearWindow("published after 2020"), null);
});

/** A model extraction that reports the given floor, standing in for the LLM. */
function modelReporting(yearFloor) {
  return async () => ({ ...defaultCitationRequest(), yearFloor });
}

test("the model's reading is adopted when the literal parser has no opinion", async () => {
  // "published after 2020" does not match the literal patterns, but the model
  // understands it. The floor must survive into the policy, or the run cites
  // out-of-window books while claiming to honour the request.
  const request = await resolveCitationRequest("use books published after 2020", modelReporting(2020));
  assert.equal(request.yearFloor, 2020);
  const policy = citationPolicy(request, []);
  assert.equal(policy.yearFloor, 2020);
  assert.equal(bookMeetsCitationPolicy({ id: "old", title: "Old", publishYear: 2019, sourceTags: ["CSPC_LIBRARY"] }, policy), false);
  assert.equal(bookMeetsCitationPolicy({ id: "new", title: "New", publishYear: 2021, sourceTags: ["CSPC_LIBRARY"] }, policy), true);
});

test("a zero-year window imposes no floor, whichever reader sees it", async () => {
  // "last 0 years" is not a constraint. The extractor computes
  // currentYear-0 and returns the current year, which is plausible and would
  // silently floor the whole run.
  const fromModel = await resolveCitationRequest("use books from the last 0 years", modelReporting(YEAR));
  assert.equal(fromModel.yearFloor, null);
  // And the literal reader already agrees.
  assert.equal(referenceYearWindow("use books from the last 0 years"), null);
});

test("an extracted year outside any plausible range is discarded, not adopted", async () => {
  // The model is a reader, not an authority on arithmetic: "from 3000" once
  // came back as yearFloor 3000 and that value propagated into count/limit
  // arithmetic and crashed the run.
  const request = await resolveCitationRequest("use books from 3000", modelReporting(3000));
  assert.equal(request.yearFloor, null, "an impossible publication year imposes no floor");
  const ancient = await resolveCitationRequest("use books from 1500", modelReporting(1500));
  assert.equal(ancient.yearFloor, null);
});

test("a plausible extracted year is still adopted", async () => {
  const request = await resolveCitationRequest("use books published after 2020", modelReporting(2020));
  assert.equal(request.yearFloor, 2020);
});

test("the literal parse is the fallback when the model reports no floor", async () => {
  const request = await resolveCitationRequest("use books from the last 8 years", modelReporting(null));
  assert.equal(request.yearFloor, YEAR - 8, "a model that returns null does not erase a window the instruction names");
});

test("a genuine disagreement between the two readers still stops generation", async () => {
  // The instruction says one year and the model says another: this is the case
  // that must not be papered over, because either reading could be wrong.
  await assert.rejects(
    () => resolveCitationRequest("use books from the last 8 years", modelReporting(2015)),
    /year window could not be resolved consistently/i,
  );
});

test("agreement between the two readers is accepted", async () => {
  const request = await resolveCitationRequest("use books from the last 8 years", modelReporting(YEAR - 8));
  assert.equal(request.yearFloor, YEAR - 8);
});

test("an instruction naming no year and a model reporting none leaves no floor", async () => {
  const request = await resolveCitationRequest("add more references", modelReporting(null));
  assert.equal(request.yearFloor, null);
});
