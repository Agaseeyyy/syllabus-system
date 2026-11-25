"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
// These allowance/scheduling tests pin the legacy two-slot behavior so their
// exact call/peak assertions stay meaningful regardless of the new default of
// three (AI_JUDGE_CONCURRENCY). The new default and overrides are covered in
// ai-phase1-latency.test.js.
process.env.AI_JUDGE_CONCURRENCY = "2";
const { createCitationAssessmentRun } = require("../src/modules/ai/references/citation-assessment-run");

test("two independent batches run concurrently, refill on completion, and preserve context out of order", async () => {
  const run = createCitationAssessmentRun();
  const batches = [];
  const releases = [];
  const model = async ({ syllabusPrompt, signal }) => {
    assert.equal(signal.aborted, false);
    const { cases } = JSON.parse(syllabusPrompt);
    batches.push(cases);
    await new Promise(resolve => releases.push(resolve));
    return { decisions: [...cases].reverse().map(item => ({ id: item.id, verdict: "supported", quote: item.evidence, sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "full_component", reason: "Explicit treatment." })) };
  };
  const cases = Array.from({ length: 23 }, (_, index) => ({ topic: "CPU", evidence: `CPU instruction execution for example ${index}.`,
    evidenceBasis: "catalog_description", rowContext: `Week ${index}`, courseContext: `Course ${index}`, bookContext: `Source ${index}` }));
  const pending = cases.map(item => run.assess(item, model));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(batches.map(batch => batch.length), [10, 10]);
  assert.equal(run.stats.peakInFlight, 2);
  releases[1]();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(batches.map(batch => batch.length), [10, 10, 3]);
  releases[2]();
  releases[0]();
  const decisions = await Promise.all(pending);
  decisions.forEach((decision, index) => {
    assert.equal(decision.verdict, "supported");
    assert.equal(decision.quote, cases[index].evidence);
    const item = batches.flat()[index];
    assert.equal(item.rowContext, cases[index].rowContext);
    assert.equal(item.courseContext, cases[index].courseContext);
    assert.equal(item.bookContext, cases[index].bookContext);
  });
});

test("one request call allowance is shared by batches and other citation judgments", async () => {
  const run = createCitationAssessmentRun({ maxCalls: 2 });
  let calls = 0;
  await run.runModel(async () => { calls++; return {}; }, {}); // Decomposition/general reading.
  const model = async ({ syllabusPrompt }) => {
    calls++;
    return { decisions: JSON.parse(syllabusPrompt).cases.map(item => ({ id: item.id, verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false, coverageRelation: "none", reason: "No treatment." })) };
  };
  const decisions = await Promise.all(Array.from({ length: 21 }, () => run.assess({ topic: "CPU", evidence: "CPU instruction execution.", evidenceBasis: "catalog_description" }, model)));
  assert.equal(calls, 2);
  assert.equal(run.stats.exhaustionReason, "call_limit");
  assert.equal(decisions.filter(item => item.verdict === "unsupported").length, 10);
  assert.ok(decisions.slice(10).every(item => item.verdict === "unavailable" && item.reason === "budget_exhausted"));
  await assert.rejects(run.runModel(model, {}), error => error.reasonCode === "CITATION_ASSESSMENT_BUDGET_EXHAUSTED");
  assert.equal(calls, 2);
});

test("direct judgments share both concurrent slots and atomic call reservations with queued batches", async () => {
  const run = createCitationAssessmentRun({ maxCalls: 2 });
  let releaseDirect;
  let releaseBatch;
  let batchCalls = 0;
  const direct = run.runModel(async () => new Promise(resolve => { releaseDirect = resolve; }), {});
  const model = async ({ syllabusPrompt }) => {
    batchCalls++;
    const { cases } = JSON.parse(syllabusPrompt);
    await new Promise(resolve => { releaseBatch = resolve; });
    return { decisions: cases.map(item => ({ id: item.id, verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false, coverageRelation: "none", reason: "No treatment." })) };
  };
  const assessments = Array.from({ length: 21 }, () => run.assess({ topic: "CPU", evidence: "CPU instruction execution." }, model));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(run.stats.calls, 2);
  assert.equal(run.stats.peakInFlight, 2);
  releaseDirect({});
  await direct;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(batchCalls, 1);
  releaseBatch();
  const decisions = await Promise.all(assessments);
  assert.equal(decisions.filter(item => item.verdict === "unsupported").length, 10);
  assert.ok(decisions.slice(10).every(item => item.reason === "budget_exhausted"));
});

test("a failed batch does not contaminate a concurrent successful batch or prevent refill", async () => {
  const run = createCitationAssessmentRun();
  const releases = [];
  const model = async ({ syllabusPrompt }) => {
    const { cases } = JSON.parse(syllabusPrompt);
    const shouldFail = await new Promise(resolve => releases.push(resolve));
    if (shouldFail) throw new Error("provider failure");
    return { decisions: cases.map(item => ({ id: item.id, verdict: "supported", quote: item.evidence, sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "full_component", reason: "Explicit treatment." })) };
  };
  const pending = Array.from({ length: 21 }, (_, index) => run.assess({ topic: "CPU", evidence: `CPU instruction execution example ${index}.` }, model));
  await new Promise(resolve => setImmediate(resolve));
  releases[0](true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(releases.length, 3);
  releases[2](false);
  releases[1](false);
  const decisions = await Promise.all(pending);
  assert.ok(decisions.slice(0, 10).every(item => item.reason === "model_unavailable"));
  assert.ok(decisions.slice(10).every(item => item.verdict === "supported"));
});

test("malformed decisions do not discard valid batch siblings or consume retry calls", async () => {
  const { parseAndValidate } = require("../src/modules/ai/llm/parse-validate");
  const run = createCitationAssessmentRun({ maxCalls: 1 });
  const model = async options => {
    const cases = JSON.parse(options.syllabusPrompt).cases;
    return parseAndValidate(JSON.stringify({ decisions: cases.map(item => ({ id: item.id, verdict: "supported", quote: item.evidence,
      sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "full_component", reason: "Explicit treatment.",
      ...(item.id === 1 ? { reason_short: "Extra field" } : {}) })) }), options.responseSchema, undefined, options.schemaOptions);
  };
  const decisions = await Promise.all(Array.from({ length: 3 }, () => run.assess({ topic: "CPU", evidence: "CPU instruction execution and memory transfers." }, model)));
  assert.deepEqual(decisions.map(decision => decision.verdict), ["supported", "unavailable", "supported"]);
  assert.equal(decisions[1].reason, "invalid_decision");
  assert.equal(run.stats.calls, 1);
});

test("arrivals while both batches are active are not lost", async () => {
  const run = createCitationAssessmentRun();
  const releases = [];
  const model = async ({ syllabusPrompt }) => {
    const { cases } = JSON.parse(syllabusPrompt);
    await new Promise(resolve => releases.push(resolve));
    return { decisions: cases.map(item => ({ id: item.id, verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false, coverageRelation: "none", reason: "No treatment." })) };
  };
  const decisions = Array.from({ length: 20 }, () => run.assess({ topic: "CPU", evidence: "CPU instruction execution." }, model));
  await new Promise(resolve => setImmediate(resolve));
  decisions.push(run.assess({ topic: "RAM", evidence: "RAM instruction execution." }, model));
  releases[1]();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(releases.length, 3);
  releases[2]();
  releases[0]();
  assert.ok((await Promise.all(decisions)).every(item => item.verdict === "unsupported"));
});

test("call-limit exhaustion in a later batch does not misclassify an earlier provider failure", async () => {
  const run = createCitationAssessmentRun({ maxCalls: 2 });
  const releases = [];
  const model = async ({ syllabusPrompt }) => {
    const { cases } = JSON.parse(syllabusPrompt);
    const shouldFail = await new Promise(resolve => releases.push(resolve));
    if (shouldFail) throw new Error("provider failure");
    return { decisions: cases.map(item => ({ id: item.id, verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false, coverageRelation: "none", reason: "No treatment." })) };
  };
  const pending = Array.from({ length: 21 }, () => run.assess({ topic: "CPU", evidence: "CPU instruction execution." }, model));
  await new Promise(resolve => setImmediate(resolve));
  releases[1](false);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(run.stats.exhaustionReason, "call_limit");
  releases[0](true);
  const decisions = await Promise.all(pending);
  assert.ok(decisions.slice(0, 10).every(item => item.reason === "model_unavailable"));
  assert.equal(decisions[20].reason, "budget_exhausted");
});

test("a queued direct judgment with an expired signal does not consume a call", async () => {
  const run = createCitationAssessmentRun();
  const releases = [];
  const direct = Array.from({ length: 2 }, () => run.runModel(async () => new Promise(resolve => releases.push(resolve)), {}));
  const controller = new AbortController();
  let invoked = false;
  const queued = run.runModel(async () => { invoked = true; }, { signal: controller.signal });
  const outcome = assert.rejects(queued, error => error === controller.signal.reason);
  await new Promise(resolve => setImmediate(resolve));
  controller.abort(new Error("Direct judgment cancelled"));
  releases[0]({});
  await outcome;
  assert.equal(invoked, false);
  assert.equal(run.stats.calls, 2);
  releases[1]({});
  await Promise.all(direct);
});

test("elapsed request budget prevents further calls independently of the call count", async () => {
  let now = 1000;
  const run = createCitationAssessmentRun({ maxDurationMs: 50, now: () => now });
  let calls = 0;
  const model = async ({ syllabusPrompt }) => {
    calls++;
    now += 51;
    return { decisions: JSON.parse(syllabusPrompt).cases.map(item => ({ id: item.id, verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false, coverageRelation: "none", reason: "No treatment." })) };
  };
  await run.assess({ topic: "CPU", evidence: "CPU instruction execution." }, model);
  const decision = await run.assess({ topic: "RAM", evidence: "RAM stores active data." }, model);
  assert.equal(calls, 1);
  assert.deepEqual(decision, { verdict: "unavailable", reason: "budget_exhausted" });
  assert.equal(run.stats.exhaustionReason, "time_limit");
  assert.equal(run.stats.elapsedMs, 51);
  assert.equal(run.stats.modelDurationMs, 51);
});

test("the wall-clock budget bounds an in-flight adapter that never settles", async () => {
  const run = createCitationAssessmentRun({ maxDurationMs: 10 });
  const keepAlive = setTimeout(() => {}, 1000);
  try {
    const decision = await run.assess({ topic: "CPU", evidence: "CPU instruction execution." }, async () => new Promise(() => {}));
    assert.deepEqual(decision, { verdict: "unavailable", reason: "budget_exhausted" });
    assert.equal(run.stats.calls, 1);
    assert.equal(run.stats.exhausted, true);
  } finally { clearTimeout(keepAlive); }
});

test("the shared deadline bounds both active calls and drains queued assessments", async () => {
  const run = createCitationAssessmentRun({ maxDurationMs: 250 });
  const keepAlive = setTimeout(() => {}, 1000);
  const model = async () => new Promise(() => {});
  try {
    const decisions = await Promise.all(Array.from({ length: 21 }, () => run.assess({ topic: "CPU", evidence: "CPU instruction execution." }, model)));
    assert.ok(decisions.every(item => item.verdict === "unavailable" && item.reason === "budget_exhausted"));
    assert.equal(run.stats.calls, 2);
    assert.equal(run.stats.peakInFlight, 2);
  } finally { clearTimeout(keepAlive); }
});

test("request cancellation rejects queued and both active batches even when adapters ignore abort", async () => {
  const controller = new AbortController();
  const run = createCitationAssessmentRun({ signal: controller.signal });
  const releases = [];
  const modelSignals = [];
  const model = async ({ signal }) => {
    modelSignals.push(signal);
    return new Promise(resolve => { releases.push(resolve); });
  };
  const decisions = Array.from({ length: 21 }, () => run.assess({ topic: "CPU", evidence: "CPU instruction execution." }, model));
  const all = Promise.allSettled(decisions);
  await new Promise(resolve => setImmediate(resolve));
  controller.abort(new Error("Request cancelled"));
  const results = await all;
  assert.equal(modelSignals.length, 2);
  assert.ok(modelSignals.every(signal => signal.aborted));
  assert.ok(results.every(result => result.status === "rejected" && result.reason === controller.signal.reason));
  assert.equal(run.stats.calls, 2);
  releases.forEach(resolve => resolve({ decisions: [] }));
});

test("batched quote validation remains fail-closed and evidence cannot cross case IDs", async () => {
  const run = createCitationAssessmentRun();
  const model = async ({ syllabusPrompt }) => ({ decisions: JSON.parse(syllabusPrompt).cases.map(item => ({ id: item.id, verdict: "supported", quote: "RAM stores active data.", sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "full_component", reason: "Claimed treatment must still have its own quote." })) });
  const decisions = await Promise.all([
    run.assess({ topic: "CPU", evidence: "CPU instruction execution.", evidenceBasis: "catalog_description" }, model),
    run.assess({ topic: "RAM", evidence: "RAM stores active data.", evidenceBasis: "catalog_description" }, model),
  ]);
  assert.deepEqual(decisions[0], { verdict: "unsupported", reason: "quote_unverified" });
  assert.equal(decisions[1].verdict, "supported");
});

test("concurrent batch IDs cannot authorize a quote from another batch", async () => {
  const run = createCitationAssessmentRun();
  const model = async ({ syllabusPrompt }) => ({ decisions: JSON.parse(syllabusPrompt).cases.map(item => ({ id: item.id, verdict: "supported", quote: "CPU second batch evidence.", sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "full_component", reason: "Claimed treatment." })) });
  const decisions = await Promise.all(Array.from({ length: 20 }, (_, index) => run.assess({ topic: "CPU", evidence: index < 10 ? "CPU first batch evidence." : "CPU second batch evidence.", evidenceBasis: "catalog_description" }, model)));
  assert.ok(decisions.slice(0, 10).every(item => item.reason === "quote_unverified"));
  assert.ok(decisions.slice(10).every(item => item.verdict === "supported"));
});
