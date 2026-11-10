"use strict";

// Instructor-selected books in the catalog-assisted citation pass.
//
// The failure this feature exists to fix: the draft's own catalog searches
// sometimes miss a whole topic area (office productivity, applied tools), so a
// week that a faculty member could have cited gets no reference at all. The
// fix is a priority round - instructor-chosen records join the retained pool
// and are assessed FIRST for every open week. What these fixtures pin is the
// floor under that: a priority book is judged by the SAME assessor as any other
// record, so a target the evidence does not support is still refused, and the
// per-week source cap and the request-wide allowance are unchanged.
//
// Real planner, real annotation resolution, real scheduler, cache and evidence
// store. Only model, catalog and database responses are injected, and network
// and database guards are installed before any project import.

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const net = require("node:net");
const tls = require("node:tls");

const violations = [];
net.Socket.prototype.connect = function () { violations.push("net.Socket.connect"); throw new Error("network blocked in offline fixtures"); };
tls.connect = function () { violations.push("tls.connect"); throw new Error("network blocked in offline fixtures"); };
global.fetch = function () { violations.push("fetch"); return Promise.reject(new Error("network blocked in offline fixtures")); };
test.after(() => { assert.deepEqual(violations, [], `offline fixtures reached a real boundary: ${violations.join(", ")}`); });

const plannerPath = require.resolve("../src/modules/ai/references/topic-citation-planner");
const { buildScheduledBlocks } = require("../src/modules/ai/generation/scheduled-blocks");
const { resolveDraftAnnotations, parseDraftAnnotations, indexRetainedSources } = require("../src/modules/ai/references/proposed-bindings");
const { validateRowMapping } = require("../src/modules/ai/references/topic-citation-bindings");
const { catalogRefId } = require("../src/modules/ai/references/catalog-format");
const { createCatalogEvidenceStore } = require("../src/modules/ai/references/catalog-evidence-store");
const { citationPolicy, defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { createCitationAssessmentRun } = require("../src/modules/ai/references/citation-assessment-run");
const { CATALOG_SOURCE_TAGS } = require("../src/modules/ai/references/constants");

const COLUMNS = { weekField: "week", topicField: "topic", referencesField: "refs" };
const COURSE = { title: "Introduction to Computing", code: "IT 101", description: "Breadth-first overview of computing concepts." };
const PATH_STATUSES = { title: "completed", vector: "completed", description: "completed", contents: "completed", subjects: "completed", chunks: "completed" };
const POLICY = citationPolicy(defaultCitationRequest(), []);
const TOPIC = "Word processing and spreadsheet operations";

function planStructure() {
  const field = (name, role) => ({ name, valueSource: "user", semantic: { role, confirmed: true } });
  return { variables: [], sectionOrder: ["plan"], loops: [{ name: "plan", valueSource: "user", minRows: 1,
    semantic: { role: "learning_plan", confirmed: true },
    fields: [field("week", "week_range"), field("topic", "learning_content"), field("refs", "references")] }] };
}

function record(id, title, description, sourceTags = ["CSPC_LIBRARY"]) {
  return { id, title, subtitle: null, description, publishYear: 2021, publisher: "Academic Press", isbn10: null, isbn13: null,
    sourceTags, sourceUrls: [`https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=${id}`],
    rawData: { tableOfContents: [] }, authors: [{ name: "A. Author" }] };
}

function storeOf(pool) {
  const store = createCatalogEvidenceStore();
  store.retain({ query: "computing", contextQuery: `${COURSE.title}. computing`, courseSubject: COURSE, citationPolicy: POLICY,
    sourceTags: CATALOG_SOURCE_TAGS, yearFloor: null,
    result: { candidates: pool, chunksByBookId: new Map(), status: { ...PATH_STATUSES } } });
  return store;
}

/**
 * One assisted pass over one learning plan.
 * @param {object} config
 * @param {boolean} [config.verdictForPriorities] - when set, priority books
 *   ("target" prefix) are judged by this verdict instead of the shared one, so
 *   a fixture can accept a target and refuse the draft's proposals.
 */
async function runAssisted({ rows, annotations, pool, verdict = "refuse", priorityBookIds = [], maxCalls, transport = "ok" }) {
  const originalLoad = Module._load;
  const judged = [];
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === plannerPath && request === "../../book-lookup") {
      return {
        classifyProvenance: require("../src/modules/book-lookup/utils/evidence-provenance").classifyProvenance,
        discoverCandidates: async () => ({ candidates: [], chunksByBookId: new Map(), status: { ...PATH_STATUSES } }),
        findBooksByVectorSimilarity: async () => [],
      };
    }
    if (parent?.filename === plannerPath && request === "../../../shared/lib/db") {
      return { prisma: { book: { findMany: async ({ where } = {}) => (where?.id?.in ?? []).map(id => ({ id, authors: [] })) } } };
    }
    return originalLoad.call(this, request, parent, ...args);
  };
  const assessmentRun = createCitationAssessmentRun(maxCalls === undefined ? {} : { maxCalls });
  const callModel = async options => {
    const cases = JSON.parse(options.syllabusPrompt).cases ?? [];
    return { decisions: cases.map(item => {
      judged.push({ claim: item.topic, source: String(item.bookContext ?? "").split("\n")[0] });
      const supports = verdict === "support" || (verdict === "byEvidence" && String(item.evidence).toLowerCase().includes(String(item.topic).toLowerCase()));
      return { id: item.id, ...(supports
        ? { verdict: "supported", quote: item.topic, sameInstructionalMeaning: true, substantiveCoverage: true,
          coverageRelation: "full_component", reason: "Names the subject and task." }
        : { verdict: "unsupported", sameInstructionalMeaning: true, substantiveCoverage: true,
          coverageRelation: "partial_component", reason: "Names a subject but stops short of the task." }) };
    }) };
  };
  const build = classifications => buildScheduledBlocks({ plan: rows }, planStructure(), classifications ? { itemClassifications: classifications } : {});
  const validation = build(null);
  const resolved = resolveDraftAnnotations(parseDraftAnnotations(annotations).annotations,
    new Map(validation.map(schedule => [schedule.planKey, schedule.requirements])), indexRetainedSources(pool));
  const schedules = build(resolved.classifications);
  try {
    delete require.cache[plannerPath];
    const { planWeeklyCitations } = require(plannerPath);
    const outcome = await planWeeklyCitations(structuredClone(rows), COLUMNS, {
      requirements: schedules[0].requirements, referenceText: "", sourceMembership: "weekly", allowBibliographyAdditions: true,
      citationPolicy: POLICY, courseSubject: COURSE, catalogEvidence: storeOf(pool), assessmentRun, decisionCache: assessmentRun.decisionCache,
      callModel, catalogAssisted: true, proposedBindings: resolved.bindings.plan ?? new Map(),
      declaredBindings: resolved.declared.plan ?? new Set(), annotationTransport: transport,
      ...(priorityBookIds.length ? { priorityBookIds } : {}),
    });
    return { outcome, judged, assessmentRun, resolved };
  } finally {
    Module._load = originalLoad;
    delete require.cache[plannerPath];
  }
}

// A week whose topic the draft's search missed entirely: it proposes nothing,
// and no pool record mentions the topic. The instructor's target book does.
const TARGET = record("target-office", "Microsoft Office 365 step by step",
  "Covers word processing and spreadsheet operations for beginners.");
const UNRELATED = record("unrelated", "Cloud Infrastructure Patterns",
  "Discusses distributed deployment topologies.");
const NO_PROPOSAL = [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
  { text: TOPIC, purpose: "academic_instruction", sourceIds: [] }] }];
const ROWS = [{ week: "Weeks 1-2", topic: TOPIC, refs: "" }];

test("without a target, a week the draft never searched stays uncited", async () => {
  const { outcome } = await runAssisted({ rows: ROWS, annotations: NO_PROPOSAL, pool: [UNRELATED], verdict: "byEvidence" });
  assert.equal(outcome.mappings[0].assignments.length, 0, "no evidence exists for this week");
  assert.equal(outcome.summary.searchStats.priorityCandidates, undefined, "no priority work was requested");
});

test("a target book is assessed for a week the draft never searched", async () => {
  const { outcome, judged } = await runAssisted({ rows: ROWS, annotations: NO_PROPOSAL, pool: [UNRELATED, TARGET],
    verdict: "byEvidence", priorityBookIds: [TARGET.id] });
  const stats = outcome.summary.searchStats;
  // The week's topic splits into its own content components ("word
  // processing", "spreadsheet operations"); the target is judged once per
  // component, and credit is granted per component that was actually approved.
  assert.ok(stats.priorityCandidates >= 1, "the target was judged for the week's components");
  assert.ok(stats.priorityComponents >= 1, "and the assessor approved it on its own evidence");
  // It covers the component its evidence names, not every component of the
  // topic, so the week is honestly partial rather than claimed complete.
  assert.equal(outcome.mappings[0].status, "partial");
  assert.deepEqual(outcome.mappings[0].sources.map(source => source.bookId), [TARGET.id]);
  assert.ok(judged.some(entry => entry.source.includes("Microsoft Office 365")), "the target really reached the reviewer");
});

test("a target the evidence does not support is still refused", async () => {
  const wrongTarget = record("target-wrong", "Advanced Compiler Design",
    "Covers instruction scheduling and register allocation.");
  const { outcome } = await runAssisted({ rows: ROWS, annotations: NO_PROPOSAL, pool: [UNRELATED, wrongTarget],
    verdict: "byEvidence", priorityBookIds: [wrongTarget.id] });
  assert.equal(outcome.mappings[0].assignments.length, 0, "priority is not an approval; the evidence gate decides");
  assert.notEqual(outcome.mappings[0].status, "complete");
  const stats = outcome.summary.searchStats;
  assert.equal(stats.priorityCandidates ?? 0, 0, "a target with no judgeable evidence for the week is not even judged");
});

test("target books are judged before the draft's own proposals", async () => {
  const proposed = record("proposed", "Desktop Applications Overview", "Teaches desktop application categories.");
  const annotations = [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
    { text: TOPIC, purpose: "academic_instruction", sourceIds: [catalogRefId(proposed)] }] }];
  const { outcome, judged } = await runAssisted({ rows: ROWS, annotations, pool: [TARGET, proposed],
    verdict: "byEvidence", priorityBookIds: [TARGET.id] });
  assert.ok(judged.length > 0);
  assert.ok(judged[0].source.includes("Microsoft Office 365"),
    `the instructor's target is considered first, saw: ${judged.map(entry => entry.source).join(" | ")}`);
  // The target contributed a verified source to the week; whether the week is
  // complete depends on its other components, which this fixture does not cover.
  const citedIds = outcome.mappings[0].sources.map(source => source.bookId);
  assert.ok(citedIds.includes(TARGET.id), `the target is cited, saw: ${citedIds.join(", ")}`);
});

test("the per-week source cap still bounds priority books", async () => {
  const targets = [1, 2, 3, 4, 5].map(index => record(`target-${index}`, `Office Suite Volume ${index}`,
    "Covers word processing and spreadsheet operations for beginners."));
  const { outcome } = await runAssisted({ rows: ROWS, annotations: NO_PROPOSAL, pool: [...targets, UNRELATED],
    verdict: "byEvidence", priorityBookIds: targets.map(book => book.id) });
  // One judgment per component in the priority round, never a shortlist, so a
  // pile of targets cannot spend the whole allowance; MAX_SOURCES_PER_WEEK
  // remains the ceiling on how many sources a week may hold.
  const components = outcome.mappings[0].topics.flatMap(topic => topic.components).length;
  assert.equal(outcome.summary.searchStats.priorityCandidates, components,
    `exactly one priority judgment per component (${components}), not one per target book`);
  assert.ok(outcome.mappings[0].sources.length <= 3, "the week-scope cap of three sources is unchanged");
  assert.ok(outcome.mappings.every(mapping => validateRowMapping(mapping).ok), "the mapping contract holds");
});

test("priority work spends the shared allowance, never a new one", async () => {
  const { assessmentRun, outcome } = await runAssisted({ rows: ROWS, annotations: NO_PROPOSAL, pool: [TARGET, UNRELATED],
    verdict: "byEvidence", priorityBookIds: [TARGET.id], maxCalls: 1 });
  assert.equal(assessmentRun.stats.maxCalls, 1, "the fixture's ceiling is passed through unchanged");
  assert.ok(assessmentRun.stats.calls <= 1, "and the priority round cannot exceed it");
  // Both of the week's components are judged, together, in one batched call:
  // the priority round uses the same parallel-wave pattern as every other
  // round rather than one model call per component.
  assert.equal(outcome.summary.searchStats.priorityCandidates, 2, "each component is still judged exactly once");
  assert.equal(assessmentRun.stats.calls, 1, "and both judgments cost a single assessment call");
});

test("no target ids means the pass behaves exactly as before", async () => {
  const plain = await runAssisted({ rows: ROWS, annotations: NO_PROPOSAL, pool: [TARGET, UNRELATED], verdict: "byEvidence" });
  assert.equal(plain.outcome.summary.searchStats.priorityCandidates, undefined);
  assert.equal(plain.outcome.mappings[0].assignments.length, 0);
});

test("a broken annotation transport disables the priority round too", async () => {
  for (const transport of ["absent", "malformed"]) {
    const { outcome, judged } = await runAssisted({ rows: ROWS, annotations: NO_PROPOSAL, pool: [TARGET, UNRELATED],
      verdict: "byEvidence", priorityBookIds: [TARGET.id], transport });
    assert.equal(judged.length, 0, `${transport}: no assessment without a readable draft`);
    assert.equal(outcome.summary.searchStats.priorityCandidates, undefined, `${transport}: no priority work`);
  }
});
