"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { RoundPlanner, nestedMarkCount, tableGeometry, flatSection, mergeBatch, terminalMatchesExpectation, evaluateCheck } = require("../scripts/test-ai-live-50.cjs");
const cases = require("../scripts/live-scenarios-50.json");

test("formatting checks distinguish one bold mark from nested aliases", () => {
  assert.equal(nestedMarkCount("<p><strong>NOTE</strong></p>", "strong"), 0);
  assert.equal(nestedMarkCount("<p><strong><b>NOTE</b></strong></p>", "strong"), 1);
  assert.equal(nestedMarkCount("<p><strong>A</strong><b>B</b></p>", "strong"), 0);
});

test("table preservation detects column changes and changed merged-cell topology", () => {
  const two = tableGeometry("<table><tr><td>A</td><td>B</td></tr></table>")[0];
  const three = tableGeometry("<table><tr><td>A</td><td>B</td><td>C</td></tr></table>")[0];
  assert.equal(two.cells, 2);
  assert.equal(three.cells, 3);
  assert.notDeepEqual(two, three);
  const left = tableGeometry('<table><tr><td colspan="2">A</td><td>B</td></tr></table>');
  const right = tableGeometry('<table><tr><td>A</td><td colspan="2">B</td></tr></table>');
  assert.notDeepEqual(left, right);
  assert.throws(() => tableGeometry('<table><tr><td rowspan="3">A</td></tr></table>'), /beyond its table/);
});

test("document assertions exclude internal mapping JSON and UUIDs", () => {
  assert.equal(flatSection({ topic: "<p>Research</p>", _rowId: "uuid", _sdgMapping: '{"content":"hidden"}' }), "Research");
});

test("single-generation workflows send the user request rather than just the seed", () => {
  for (const id of ["L50-03", "L50-04", "L50-17"]) {
    const scenario = cases.find(entry => entry.id === id);
    assert.equal(new RoundPlanner(scenario).next().instruction, scenario.userPrompt, id);
  }
});

test("accepted setup generation is followed by a distinct measured edit", () => {
  const scenario = cases.find(entry => entry.id === "L50-27");
  const planner = new RoundPlanner(scenario);
  const first = planner.next();
  const second = planner.next("proposal");
  assert.equal(first.instruction, scenario.setup.seedPrompt);
  assert.equal(first.apply, true);
  assert.equal(first.mode, "segment");
  assert.deepEqual(first.keys, ["continuous_quality_improvement_measures"]);
  assert.equal(second.instruction, scenario.userPrompt);
  assert.equal(second.apply, true);
  assert.equal(planner.next("proposal"), null);
});

test("whole-draft setup remains full while a selected empty CQI stays scoped", () => {
  const whole = new RoundPlanner(cases.find(entry => entry.id === "L50-05")).next();
  assert.equal(whole.mode, "full");
  assert.deepEqual(whole.keys, []);
  const cqi = new RoundPlanner(cases.find(entry => entry.id === "L50-21")).next();
  assert.equal(cqi.mode, "segment");
  assert.deepEqual(cqi.keys, ["continuous_quality_improvement_measures"]);
});

test("successful setup cannot satisfy a failed final acceptance", () => {
  assert.equal(terminalMatchesExpectation("applied", { terminal: "refusal" }, true), false);
  assert.equal(terminalMatchesExpectation("applied", { terminal: "proposal", postApplyContents: {} }, true), true);
});

test("partial reruns retain every case and its previous failure evidence", () => {
  const original = { recordedAt: "2026-10-15T00:00:00Z", runDir: "original", results: [
    { id: "L50-01", jobId: "failed-job", outcome: "content-check-failed", message: "old error" },
    { id: "L50-02", jobId: "untouched-job", outcome: "expected-policy" },
  ] };
  const retry = { recordedAt: "2026-10-16T00:00:00Z", runDir: "retry", results: [
    { id: "L50-01", jobId: "passed-job", outcome: "generated-and-applied-checked" },
  ] };
  const merged = mergeBatch(original, retry);
  assert.equal(merged.total, 2);
  assert.equal(merged.results[0].previousAttempts[0].message, "old error");
  assert.equal(merged.results[1].jobId, "untouched-job");
  assert.equal(mergeBatch(merged, original).results[0].jobId, "passed-job");
  assert.equal(mergeBatch(merged, retry).results[0].previousAttempts.length, 1);
});

test("a later batch save cannot overwrite a newer completed scenario", () => {
  const newer = { recordedAt: "2026-10-16T11:10:00Z", results: [
    { id: "L50-21", recordedAt: "2026-10-16T11:09:00Z", jobId: "retry", outcome: "expected-policy" },
  ] };
  const older = { recordedAt: "2026-10-16T11:15:00Z", results: [
    { id: "L50-21", recordedAt: "2026-10-16T11:00:00Z", jobId: "old", outcome: "content-check-failed" },
  ] };
  assert.equal(mergeBatch(newer, older).results[0].jobId, "retry");
});

test("a refusal is evaluated before a later successful edit, with unchanged version required", () => {
  const scenario = cases.find(entry => entry.id === "L50-20");
  const check = scenario.expects.checks.find(entry => entry.type === "reject-message");
  const first = { step: 1, terminal: "refusal", reasonCode: "UNSUPPORTED_OPERATION", error: "Source PDF is unavailable",
    preContents: { rubric: "original" }, preUpdatedAt: "v1", draft: { contents: { rubric: "original" }, updatedAt: "v1" } };
  const last = { terminal: "proposal" };
  const ctx = { state: { rounds: [first, last], last, stored: { rubric: "edited later" }, storedUpdatedAt: "v2" } };
  assert.equal(evaluateCheck(scenario, check, scenario.expects.checks.indexOf(check), ctx).passed, true);
  first.draft.updatedAt = "unexpected";
  assert.equal(evaluateCheck(scenario, check, scenario.expects.checks.indexOf(check), ctx).passed, false);
});

test("an existing managed 50% weight is permitted, while any rejected-request mutation fails", () => {
  const scenario = cases.find(entry => entry.id === "L50-41");
  const check = scenario.expects.checks[2];
  const baseline = { grading_system: [{ criteria: "Class Standing", percentage: "50%" }] };
  const ctx = { round: 1, state: { setupSnapshot: baseline, rounds: [{ preContents: baseline }], stored: structuredClone(baseline) } };
  assert.equal(evaluateCheck(scenario, check, 2, ctx).passed, true);
  ctx.state.stored.grading_system[0].percentage = "20%";
  assert.equal(evaluateCheck(scenario, check, 2, ctx).passed, false);
});

test("a Week 4 assertion follows week values rather than array position", () => {
  const scenario = cases.find(entry => entry.id === "L50-36");
  const check = scenario.expects.checks[3];
  const ctx = { state: { setupSnapshot: { course_outline_and_timeframe: [{ week_range: "Week 1" }, { week_range: "Weeks 4–5" }] },
    stored: { learning_plan: [{ content_area: "Orientation" }, { content_area: "Subnetting and CIDR notation" }] } } };
  assert.equal(evaluateCheck(scenario, check, 3, ctx).passed, true);
  ctx.state.stored.learning_plan[1].content_area = "Switching";
  assert.equal(evaluateCheck(scenario, check, 3, ctx).passed, false);
});

test("preservation of an unaccepted rubric suggestion checks the actual candidate", () => {
  const scenario = cases.find(entry => entry.id === "L50-20");
  const check = scenario.expects.checks[3];
  const baseline = { course_assessment_measures: "<table><tr><td>20</td><td>Original description</td></tr></table>" };
  const ctx = { appliedRun: false, state: { setupSnapshot: baseline, stored: baseline, last: {
    suggestion: { course_assessment_measures: "<table><tr><td>20</td><td>Shorter</td></tr></table>" },
  } } };
  assert.equal(evaluateCheck(scenario, check, 3, ctx).passed, true);
  ctx.state.last.suggestion.course_assessment_measures = "<table><tr><td>20</td><td>Shorter</td><td>New column</td></tr></table>";
  assert.equal(evaluateCheck(scenario, check, 3, ctx).passed, false);
});

test("rubric title formatting inside merged cells preserves all non-title table markup", () => {
  const scenario = cases.find(entry => entry.id === "L50-09"), check = scenario.expects.checks[1];
  const table = (index, bold) => '<table><tr><td colspan="2">' + (bold ? "<strong>Rubric " + index + "</strong>" : "Rubric " + index) +
    '</td></tr><tr><td>Criteria</td><td>Rating</td></tr><tr><td>Research</td><td>20</td></tr></table>';
  const before = "<p>IX. Course Assessment Measures</p>" + [1, 2, 3, 4].map(index => table(index, false)).join("");
  const after = [1, 2, 3, 4].map(index => table(index, true)).join("");
  const baseline = { course_assessment_measures: before };
  const ctx = { round: 1, state: { setupSnapshot: baseline, rounds: [{ preContents: baseline }], stored: { course_assessment_measures: after } } };
  assert.equal(evaluateCheck(scenario, check, 1, ctx).passed, true);
  ctx.state.stored.course_assessment_measures = after.replace("Research", "Changed criterion");
  assert.equal(evaluateCheck(scenario, check, 1, ctx).passed, false);
  ctx.state.stored.course_assessment_measures = after.replace('colspan="2"', 'colspan="1"');
  assert.throws(() => evaluateCheck(scenario, check, 1, ctx), /misaligned/);
});
