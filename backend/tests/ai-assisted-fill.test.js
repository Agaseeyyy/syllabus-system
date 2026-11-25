"use strict";

// §144 Phase 2 — eligibility, scope, transport and fallback of the assisted
// fill/segment citation gate. Fully offline; no provider, DB or draft access.

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  assistedFillEnabled,
  resolveAssistedFillEligibility,
  announceAssistedFillDecision,
  chooseAnnotationPass,
  annotationTransportFor,
  runAssistedFillPlanWithFallback,
} = require("../src/modules/ai/generation/assisted-fill");
const { resolveDraftAnnotations, parseDraftAnnotations, indexRetainedSources } = require("../src/modules/ai/references/proposed-bindings");
const { lineMatchKey } = require("../src/modules/ai/references/plan-topics");

const ON = { AI_ASSISTED_FILL: "true" };
const OFF = {};
const loop = (name = "learning_plan") => ({
  name,
  semantic: { confirmed: true, role: "learning_plan" },
  fields: [
    { name: "time_frame", semantic: { confirmed: true, role: "week_range" } },
    { name: "content_area", semantic: { confirmed: true, role: "learning_content" } },
    { name: "references", semantic: { confirmed: true, role: "references" } },
  ],
});
const structure = { loops: [loop()] };
const tools = { lookupBook: () => {} };
const lookupSubject = { title: "Web Systems", code: "IT321", topicLines: ["Week 1: Databases"] };
const result = { learning_plan: [{ time_frame: "Week 1", content_area: "Databases and SQL", references: "" }], course_outcomes: "<p>CO1</p>" };

const base = (overrides = {}) => ({
  env: ON, mode: "segment", includeKeys: ["learning_plan", "course_outcomes"],
  selectedGenerationKeys: ["learning_plan", "course_outcomes"], structure, result, tools, lookupSubject,
  ...overrides,
});

// --- kill switch (byte-inert when off) ------------------------------------

test("AI_ASSISTED_FILL defaults false; only literal true enables", () => {
  assert.equal(assistedFillEnabled(OFF), false);
  assert.equal(assistedFillEnabled({ AI_ASSISTED_FILL: "" }), false);
  assert.equal(assistedFillEnabled({ AI_ASSISTED_FILL: "1" }), false);
  assert.equal(assistedFillEnabled({ AI_ASSISTED_FILL: "false" }), false);
  assert.equal(assistedFillEnabled({ AI_ASSISTED_FILL: "TRUE" }), true);
  const off = resolveAssistedFillEligibility(base({ env: OFF }));
  assert.deepEqual(off, { eligible: false, reason: "kill_switch_off" });
});

// --- eligibility contract -------------------------------------------------

test("LP in scope + mapped plan + tools/plan + flag ⇒ eligible", () => {
  assert.deepEqual(resolveAssistedFillEligibility(base()), {
    eligible: true, reason: "eligible", planKeys: ["learning_plan"],
  });
});

test("non-LP scope, missing tools/plan, selection and chunked routes are ineligible", () => {
  assert.equal(resolveAssistedFillEligibility(base({ includeKeys: ["course_outcomes"], selectedGenerationKeys: ["course_outcomes"] })).reason, "learning_plan_not_in_scope");
  assert.equal(resolveAssistedFillEligibility(base({ tools: {} })).reason, "lookup_unavailable");
  assert.equal(resolveAssistedFillEligibility(base({ lookupSubject: null })).reason, "lookup_unavailable");
  assert.equal(resolveAssistedFillEligibility(base({ exclusiveBooks: true })).reason, "book_selection");
  assert.equal(resolveAssistedFillEligibility(base({ priorityBookIds: ["b1"] })).reason, "book_selection");
  assert.equal(resolveAssistedFillEligibility(base({ mode: "full" })).reason, "chunked_route");
  assert.equal(resolveAssistedFillEligibility(base({ useSectionSplit: true })).reason, "split_route");
  assert.equal(resolveAssistedFillEligibility(base({ result: { learning_plan: [] } })).reason, "plan_rows_missing");
  const unmapped = { loops: [{ ...loop(), fields: [{ name: "content_area", semantic: { confirmed: true, role: "learning_content" } }] }] };
  assert.equal(resolveAssistedFillEligibility(base({ structure: unmapped })).reason, "no_citation_plan");
});

test("ineligible runs announce one honest skip event; flag-off runs announce nothing", () => {
  const events = [];
  const ineligible = resolveAssistedFillEligibility(base({ env: ON, includeKeys: ["course_outcomes"], selectedGenerationKeys: ["course_outcomes"] }));
  assert.equal(announceAssistedFillDecision({ env: OFF, mode: "segment", eligibility: ineligible, onEvent: (type, message) => events.push({ type, message }) }), false);
  assert.equal(events.length, 0, "kill switch stays byte-inert");
  assert.equal(announceAssistedFillDecision({ env: ON, mode: "segment", eligibility: ineligible, onEvent: (type, message) => events.push({ type, message }) }), true);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "assisted_fill_skipped");
  assert.match(events[0].message, /learning_plan_not_in_scope/);
  assert.match(events[0].message, /legacy post-hoc citation sweep/);
  assert.equal(announceAssistedFillDecision({ env: ON, mode: "segment", eligibility: resolveAssistedFillEligibility(base()), onEvent: () => events.push("wrong") }), false, "eligible runs emit no skip");
  assert.equal(events.length, 1);
});

// --- scope preservation ---------------------------------------------------

test("only in-scope LP rows can be annotated; other sections and rows are untouched", () => {
  const inScope = {
    rowId: "row-0", rowIndex: 0, weekText: "Week 1",
    lineTexts: ["Databases and SQL"], academicLineKeys: [lineMatchKey("Databases and SQL")],
  };
  // requirementsByPlan contains ONLY the writable row, so an annotation for
  // the CARE/out-of-scope row has no target and can never mint a binding.
  const { bindings, classifications, diagnostics } = resolveDraftAnnotations([
    { planKey: "learning_plan", blockKey: "Week 1", items: [{ text: "Databases and SQL", purpose: "academic_instruction", sourceIds: ["ref-1"] }] },
    { planKey: "learning_plan", blockKey: "Week 10", items: [{ text: "CARE WEEK", purpose: "academic_instruction", sourceIds: ["ref-2"] }] },
  ], new Map([["learning_plan", [inScope]]]), indexRetainedSources([{ id: "ref-1", title: "Database Systems" }]));
  assert.equal(diagnostics.unmatchedBlocks, 1, "the out-of-scope block names no writable row");
  assert.equal(bindings.learning_plan.size, 1);
  assert.deepEqual([...bindings.learning_plan.values()][0].map(book => book.id), ["ref-1"]);
  assert.equal(classifications.learning_plan.size, 1);
  assert.equal(result.course_outcomes, "<p>CO1</p>", "non-LP section never enters the citation plan");
});

test("annotation transport is honest for ok / malformed / absent / not_solicited", () => {
  assert.equal(annotationTransportFor({ present: true }, 3), "ok");
  assert.equal(annotationTransportFor({ present: true, error: "bad shape" }, 3), "malformed");
  assert.equal(annotationTransportFor({ present: false }, 4), "absent");
  assert.equal(annotationTransportFor({ present: false }, 0), "not_solicited");
  assert.deepEqual(chooseAnnotationPass([]), { present: false, value: undefined });
  assert.deepEqual(chooseAnnotationPass([{ present: true, value: 1 }, { present: false, value: 2 }]), { present: true, value: 1 });
  assert.equal(parseDraftAnnotations("not-an-array").error !== null, true);
});

// --- fallback / additivity ------------------------------------------------

test("provider rejection falls back to the legacy post-hoc path, preserving content and additivity args", async () => {
  const events = [];
  const calls = [];
  const planner = async (target, structureArg, args) => {
    calls.push({ args, target });
    if (args.catalogAssisted) throw new Error("provider rejected tool calls");
    target.course_outcomes = "<p>preserved</p>"; // legacy planner writes additively
    target.learning_plan[0].references = "kept retained line";
  };
  const outcome = await runAssistedFillPlanWithFallback({
    result: structuredClone(result), structure,
    baseArgs: { preserveExistingCitations: ["learning_plan"], scopedRowIndices: { learning_plan: [0] }, assessmentRun: "original" },
    assistedArgs: { catalogAssisted: true, proposedBindings: new Map(), annotationTransport: "ok" },
    planner, onEvent: (type, message) => events.push({ type, message }),
    makeAssessmentRun: () => "fresh",
  });
  assert.equal(outcome.assisted, false);
  assert.match(outcome.fallbackReason, /provider rejected tool calls/);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "assisted_fill_fallback");
  assert.match(events[0].message, /legacy post-hoc citation sweep/);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].args.catalogAssisted, true);
  assert.equal(calls[1].args.catalogAssisted, false);
  assert.equal(calls[1].args.assessmentRun, "fresh", "fallback gets a fresh judge budget");
  assert.deepEqual(calls[1].args.preserveExistingCitations, ["learning_plan"]);
  assert.deepEqual(calls[1].args.scopedRowIndices, { learning_plan: [0] });
  assert.equal(outcome.result.learning_plan[0].references, "kept retained line");
  assert.equal(outcome.result.course_outcomes, "<p>preserved</p>");
});

test("a successful assisted run never announces a fallback and passes the proposal bindings", async () => {
  const events = [];
  const bindings = new Map([["item-0", [{ id: "book-1" }]]]);
  let seen = null;
  const outcome = await runAssistedFillPlanWithFallback({
    result: structuredClone(result), structure,
    baseArgs: { preserveExistingCitations: ["learning_plan"] },
    assistedArgs: { catalogAssisted: true, proposedBindings: bindings, declaredBindings: new Set(["item-0"]), annotationTransport: "ok" },
    planner: async (target, _structure, args) => { seen = args; target.learning_plan[0].references = "assisted line"; },
    onEvent: (type, message) => events.push({ type, message }),
  });
  assert.equal(outcome.assisted, true);
  assert.equal(seen.proposedBindings, bindings);
  assert.equal(seen.annotationTransport, "ok");
  assert.deepEqual(events, []);
  assert.equal(outcome.result.learning_plan[0].references, "assisted line");
});
