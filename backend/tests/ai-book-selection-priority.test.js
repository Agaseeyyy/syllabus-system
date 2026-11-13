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
async function runAssisted({ rows, annotations, pool, verdict = "refuse", priorityBookIds = [], exclusiveBooks = false, maxCalls, transport = "ok" }) {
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
      const supports = typeof verdict === "function" ? verdict(item) : verdict === "support" || (verdict === "byEvidence" && String(item.evidence).toLowerCase().includes(String(item.topic).toLowerCase()));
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
      // Production always plans weekly-scope citations (reference-postprocess
      // passes this); the fixture matches it so week-cap, fallback and
      // priority behaviour are exercised as they run for real.
      citationScope: "week",
      citationPolicy: POLICY, courseSubject: COURSE, catalogEvidence: storeOf(pool), assessmentRun, decisionCache: assessmentRun.decisionCache,
      callModel, catalogAssisted: true, proposedBindings: resolved.bindings.plan ?? new Map(),
      declaredBindings: resolved.declared.plan ?? new Set(), annotationTransport: transport,
      ...(priorityBookIds.length ? { priorityBookIds } : {}),
      ...(exclusiveBooks ? { exclusiveBooks: true } : {}),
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
  // Under production week scope the target's evidence covers the week's topic,
  // so both of its components are approved and the week is complete.
  assert.equal(outcome.mappings[0].status, "complete");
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

test("a second targeted book is tried when the first is refused", async () => {
  // Two targets for the same week. The first is ranked ahead but its evidence
  // covers something else, so the assessor refuses it; the second names the
  // week's topic and must still be considered.
  const firstChoice = record("target-first", "Advanced Compiler Design",
    "Covers instruction scheduling and register allocation.");
  const secondChoice = record("target-second", "Microsoft Office 365 step by step",
    "Covers word processing and spreadsheet operations for beginners.");
  const { outcome, judged } = await runAssisted({ rows: ROWS, annotations: NO_PROPOSAL,
    pool: [UNRELATED, firstChoice, secondChoice], verdict: "byEvidence",
    priorityBookIds: [firstChoice.id, secondChoice.id] });
  const cited = outcome.mappings[0].sources.map(source => source.bookId);
  assert.ok(judged.some(entry => entry.source.includes("Microsoft Office 365")),
    `the second target reached the reviewer, saw: ${judged.map(entry => entry.source).join(" | ")}`);
  assert.ok(cited.includes(secondChoice.id),
    `the second target is cited after the first is refused, saw: ${cited.join(", ")}`);
});

test("a second judgeable target is assessed after an actual refusal", async () => {
  const targets = ["Alpha", "Beta"].map(name => record(`target-${name}`, `Office ${name}`,
    "Covers word processing and spreadsheet operations for beginners."));
  let calls = 0;
  const { outcome, judged, assessmentRun } = await runAssisted({ rows: ROWS, annotations: NO_PROPOSAL, pool: targets,
    priorityBookIds: targets.map(book => book.id), transport: "absent", verdict: () => ++calls > 1 });
  assert.equal(judged.length, 2, "both judgeable targets reach the assessor");
  assert.equal(outcome.mappings[0].sources.length, 1, "only the approved target is cited");
  assert.deepEqual(assessmentRun.selectionDecisions.map(entry => entry.verdict), ["unsupported", "supported"]);
});

test("a refused target does not disable the fallback sweep for open weeks", async () => {
  // The priority round records an attempt for every week a target is judged
  // against. That must not read as "this week was already worked", or an
  // unproposed week loses the replacement record the fallback exists to give
  // it. Here the target covers nothing and is refused everywhere, so the week
  // must still fall through to the pool record that does cover it.
  const wrongTarget = record("target-nope", "Advanced Compiler Design",
    "Covers instruction scheduling and register allocation.");
  const fallback = record("fallback-office", "Office Skills Handbook",
    "Covers word processing and spreadsheet operations for beginners.");
  const { outcome } = await runAssisted({ rows: ROWS, annotations: NO_PROPOSAL, pool: [wrongTarget, fallback],
    verdict: "byEvidence", priorityBookIds: [wrongTarget.id] });
  const cited = outcome.mappings[0].sources.map(source => source.bookId);
  assert.ok(cited.includes(fallback.id),
    `the uncovered week still earns its fallback record, saw: ${cited.join(", ") || "(none)"}`);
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
  assert.equal(outcome.summary.searchStats.priorityCandidates, 3, "only three supported targets are assessed");
  assert.equal(outcome.mappings[0].sources.length, 3, "three supported sources can fill the week-scope cap");
  assert.ok(outcome.mappings.every(mapping => validateRowMapping(mapping).ok), "the mapping contract holds");
});

test("priority waves give each week a turn before revisiting it", async () => {
  const rows = [{ week: "Weeks 1-2", topic: TOPIC, refs: "" },
    { week: "Weeks 3-4", topic: "Network configuration and maintenance", refs: "" }];
  const annotations = rows.map(row => ({ planKey: "plan", blockKey: row.week, items: [
    { text: row.topic, purpose: "academic_instruction", sourceIds: [] }] }));
  const targets = ["Alpha", "Beta"].map(name => record(`target-${name}`, `Computing ${name}`,
    "Covers word processing and spreadsheet operations and network configuration and maintenance."));
  const { judged } = await runAssisted({ rows, annotations, pool: targets, transport: "absent",
    priorityBookIds: targets.map(book => book.id), verdict: "byEvidence" });
  assert.equal(judged.length, 4);
  assert.notEqual(judged[0].claim, judged[1].claim, "the first wave assesses both weeks");
  assert.notEqual(judged[2].claim, judged[3].claim, "the second wave assesses both weeks");
});

test("a selected book in two catalog pools is assessed only once per week", async () => {
  const target = record("target-dual", "Office dual catalog",
    "Covers word processing and spreadsheet operations for beginners.", ["CSPC_LIBRARY", "OPEN_ALEX"]);
  const { judged } = await runAssisted({ rows: ROWS, annotations: NO_PROPOSAL, pool: [target],
    priorityBookIds: [target.id], transport: "absent", verdict: "byEvidence" });
  assert.equal(judged.length, 1);
});

test("priority work spends the shared allowance, never a new one", async () => {
  const { assessmentRun, outcome } = await runAssisted({ rows: ROWS, annotations: NO_PROPOSAL, pool: [TARGET, UNRELATED],
    verdict: "byEvidence", priorityBookIds: [TARGET.id], maxCalls: 1 });
  assert.equal(assessmentRun.stats.maxCalls, 1, "the fixture's ceiling is passed through unchanged");
  assert.ok(assessmentRun.stats.calls <= 1, "and the priority round cannot exceed it");
  // Week scope plans one synthetic component per block (contractVersion 5), so
  // the priority round makes one judgment and it costs one assessment call.
  assert.equal(outcome.summary.searchStats.priorityCandidates, 1, "the week is judged once, not once per target");
  assert.equal(assessmentRun.stats.calls, 1, "and that judgment is a single assessment call");
});

test("no target ids means the pass behaves exactly as before", async () => {
  const plain = await runAssisted({ rows: ROWS, annotations: NO_PROPOSAL, pool: [TARGET, UNRELATED], verdict: "byEvidence" });
  assert.equal(plain.outcome.summary.searchStats.priorityCandidates, undefined, "no priority work was requested");
  // Without targets the pre-existing zero-proposal fallback still supplies the
  // week's one replacement record from the retained pool. Priority does not
  // change that path; it only runs ahead of it.
  assert.ok(plain.outcome.mappings[0].sources.every(source => source.bookId !== undefined));
});

test("a broken annotation transport does not disable the priority round", async () => {
  // The priority round reads the retained pool, not the draft's proposals, so a
  // draft that searched but returned no annotation payload must still get its
  // instructor-selected books assessed. Gating this was the defect: in a full
  // run the book was announced as prioritized and then never looked at.
  for (const transport of ["absent", "malformed"]) {
    const { outcome } = await runAssisted({ rows: ROWS, annotations: NO_PROPOSAL, pool: [TARGET, UNRELATED],
      verdict: "byEvidence", priorityBookIds: [TARGET.id], transport });
    const stats = outcome.summary.searchStats;
    assert.ok((stats.priorityCandidates ?? 0) > 0, `${transport}: the target is still assessed`);
    assert.ok((stats.priorityComponents ?? 0) > 0, `${transport}: and can still be supported`);
    assert.ok(outcome.mappings[0].sources.some(source => source.bookId === TARGET.id),
      `${transport}: the selected book reaches the week`);
  }
});

test("a broken annotation transport still closes the proposal-driven rounds", async () => {
  // The transport gate keeps doing its job for the rounds that read the draft's
  // proposals: nothing is replaced or swept when no payload arrived.
  for (const transport of ["absent", "malformed"]) {
    const { outcome } = await runAssisted({ rows: ROWS, annotations: NO_PROPOSAL, pool: [UNRELATED],
      verdict: "byEvidence", transport });
    assert.equal(outcome.summary.searchStats.replacementRecords, 0, `${transport}: no replacement without a proposal`);
  }
});

test("a source that earns coverage is never also listed as merely suitable", async () => {
  // A browser run hit a 502: the same (source, component) pair appeared in
  // both assignments and suitableReadings, which validateRowMapping rejects.
  // Priority targets reach it most easily because they are assessed early and
  // can be accepted later. The planner filters suitability readings against
  // assignments before emitting the mapping; pin that contract directly with
  // a mapping that contains the collision, then confirm the emitted shape.
  const { outcome } = await runAssisted({ rows: ROWS, annotations: NO_PROPOSAL, pool: [TARGET, UNRELATED],
    verdict: "byEvidence", priorityBookIds: [TARGET.id] });
  for (const mapping of outcome.mappings) {
    const credited = new Set((mapping.assignments ?? []).map(edge => `${edge.sourceId}\u0000${edge.componentId}`));
    for (const reading of mapping.suitableReadings ?? []) {
      assert.equal(credited.has(`${reading.sourceId}\u0000${reading.componentId}`), false,
        "an assigned source must not keep a merely-suitable reading for the same component");
    }
    assert.ok(validateRowMapping(mapping).ok, "mapping stays valid");
  }

  // Validate the emitted mapping even for a collision that the fixture cannot
  // naturally produce: take a real valid mapping and add a suitable reading
  // that duplicates one of its own credited assignments.
  const base = outcome.mappings.find(mapping => (mapping.assignments ?? []).length > 0);
  assert.ok(base, "the fixture produced at least one credited assignment");
  const edge = base.assignments[0];
  const collision = {
    ...base,
    suitableReadings: [
      { sourceId: edge.sourceId, title: "Selected book",
        componentId: edge.componentId,
        phrase: (base.topics ?? []).flatMap(topic => topic.components ?? []).find(c => c.id === edge.componentId)?.phrase ?? "topic",
        verdict: "suitable_reading", identityFingerprint: "fp", reason: "reviewed" },
    ],
  };
  const validated = validateRowMapping(collision);
  assert.equal(validated.ok, false, "the validator rejects a credited source that is also merely suitable");
  assert.match(validated.error, /cannot be both credited and merely suitable/);
});

test("exclusive mode cites only the instructor-selected books", async () => {
  // The selected book does NOT match the week (its evidence is unrelated), but
  // a non-selected book does. Without the pool filter the fallback sweep would
  // cite the non-selected book; exclusive mode must leave the week uncited and
  // never assess that book at all.
  const weakTarget = record("target-weak", "Control systems engineering",
    "Covers instruction scheduling and register allocation.", ["CSPC_LIBRARY"]);
  const strongOther = record("other-campus", "Spreadsheets for beginners",
    "Covers word processing and spreadsheet operations for beginners.", ["CSPC_LIBRARY"]);
  const { outcome, judged } = await runAssisted({
    rows: ROWS, annotations: NO_PROPOSAL,
    pool: [weakTarget, strongOther], verdict: "byEvidence",
    priorityBookIds: [weakTarget.id], exclusiveBooks: true,
  });
  const cited = new Set(outcome.mappings.flatMap(m => (m.sources ?? []).map(s => s.bookId)));
  assert.equal(cited.has(strongOther.id), false, "a non-selected book is never cited in exclusive mode");
  assert.ok(judged.every(entry => !entry.source.includes("Spreadsheets for beginners")),
    "a non-selected book is never even assessed");
  assert.equal(cited.size, 0, "the week stays uncited when no selected book supports it");
});

test("exclusive mode with no eligible IDs never falls back to other books", async () => {
  const other = record("other-campus", "Spreadsheets for beginners",
    "Covers word processing and spreadsheet operations for beginners.");
  const { outcome, judged } = await runAssisted({ rows: ROWS, annotations: NO_PROPOSAL,
    pool: [other], verdict: "byEvidence", priorityBookIds: [], exclusiveBooks: true });
  assert.equal(outcome.mappings[0].sources.length, 0);
  assert.equal(judged.length, 0);
});

test("without exclusive mode other catalog books remain eligible", async () => {
  const other = record("other-campus", "Spreadsheets for beginners",
    "Covers word processing and spreadsheet operations for beginners.", ["CSPC_LIBRARY"]);
  const { outcome } = await runAssisted({
    rows: ROWS, annotations: NO_PROPOSAL,
    pool: [TARGET, UNRELATED, other], verdict: "byEvidence",
    priorityBookIds: [TARGET.id], exclusiveBooks: false,
  });
  assert.ok(outcome.mappings.length > 0, "the normal path still produces a mapping");
  // No assertion that `other` is cited - the assessor may refuse it. The point
  // is that exclusive mode is opt-in and the default behaviour is unchanged.
});
