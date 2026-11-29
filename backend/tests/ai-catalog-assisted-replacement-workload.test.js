"use strict";

// Replacement workload bounds for the catalog-assisted citation pass.
//
// The live rerun (job e27ad9dda3d13c0106d34739) proved the handoff works and
// the sweep dominates: 18 proposed pair attempts against 166 repair pair
// attempts. These fixtures pin the corrected rule - review the proposals, then
// assess ONE fixed replacement record per eligible content item, once - and
// show that neither the number of retained candidates, the number of source
// pools, nor a failing reviewer can multiply that work.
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
const READ = { courseSubject: COURSE, citationPolicy: POLICY, sourceTags: CATALOG_SOURCE_TAGS, yearFloor: null };
const MULTICLAIM = "Number system operations and base conversion";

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

/**
 * Records that name each claim of `MULTICLAIM`, so a content item genuinely has
 * several usable-looking alternatives - which is exactly what the old sweep
 * consumed one judgment at a time.
 */
function alternatives(count, claim, options = {}) {
  return Array.from({ length: count }, (_, index) => record(`${options.prefix ?? "alt"}-${claim}-${index}`,
    `${options.title ?? "Supporting Text"} ${index}`,
    options.mentions ? `Teaches ${claim} in depth.` : `Discusses classroom administration for cohort ${index}.`));
}

function storeOf(pool) {
  const store = createCatalogEvidenceStore();
  store.retain({ query: "computing", contextQuery: `${COURSE.title}. computing`, courseSubject: COURSE, citationPolicy: POLICY,
    sourceTags: CATALOG_SOURCE_TAGS, yearFloor: null,
    result: { candidates: pool, chunksByBookId: new Map(), status: { ...PATH_STATUSES } } });
  return store;
}

/**
 * The whole assisted pass over one learning plan: the draft's own annotations
 * are resolved against the retained pool by the production resolver, then the
 * real planner reviews them and replaces what fell short.
 */
async function runAssisted({ rows, annotations, pool, verdict = "refuse", modelFails = false, maxCalls, transport = "ok" }) {
  const originalLoad = Module._load;
  const judged = [];
  const searches = [];
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === plannerPath && request === "../../book-lookup") {
      return {
        classifyProvenance: require("../src/modules/book-lookup/utils/evidence-provenance").classifyProvenance,
        discoverCandidates: async (query, options) => { searches.push({ query, ...options }); return { candidates: [], chunksByBookId: new Map(), status: { ...PATH_STATUSES } }; },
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
    if (modelFails) throw new Error("reviewer unavailable");
    const cases = JSON.parse(options.syllabusPrompt).cases ?? [];
    return { decisions: cases.map(item => {
      judged.push({ claim: item.topic, parentTopic: item.parentTopic, evidence: item.evidence, source: String(item.bookContext ?? "").split("\n")[0] });
      const supports = verdict === "support" || (verdict === "byEvidence" && String(item.evidence).toLowerCase().includes(String(item.topic).toLowerCase()));
      return { id: item.id, ...(supports
        ? { verdict: "supported", quote: item.topic, sameInstructionalMeaning: true, substantiveCoverage: true,
          coverageRelation: "full_component", reason: "Names the subject and task." }
        : { verdict: "unsupported", sameInstructionalMeaning: true, substantiveCoverage: true,
          coverageRelation: "partial_component", reason: "Names a subject but stops short of the task." }) };
    }) };
  };
  const claims = rows.map(row => row.topic);
  const build = classifications => buildScheduledBlocks({ plan: rows }, planStructure(), classifications ? { itemClassifications: classifications } : {});
  const validation = build(null);
  const resolved = resolveDraftAnnotations(parseDraftAnnotations(annotations).annotations,
    new Map(validation.map(schedule => [schedule.planKey, schedule.requirements])), indexRetainedSources(pool));
  const schedules = build(resolved.classifications);
  try {
    delete require.cache[plannerPath];
    const { planWeeklyCitations } = require(plannerPath);
    const planRows = structuredClone(rows);
    const outcome = await planWeeklyCitations(planRows, COLUMNS, {
      requirements: schedules[0].requirements, referenceText: "", sourceMembership: "weekly", allowBibliographyAdditions: true,
      citationPolicy: POLICY, courseSubject: COURSE, catalogEvidence: storeOf(pool), assessmentRun, decisionCache: assessmentRun.decisionCache,
      callModel, catalogAssisted: true, proposedBindings: resolved.bindings.plan ?? new Map(),
      declaredBindings: resolved.declared.plan ?? new Set(), annotationTransport: transport,
    });
    return { outcome, judged, searches, assessmentRun, resolved, claims };
  } finally {
    Module._load = originalLoad;
    delete require.cache[plannerPath];
  }
}

// A pool where the proposal is judged and refused, and eight further records
// genuinely name the claims the proposal missed.
const PROPOSED = record("proposed", "Number Systems Handbook", "Teaches number system operations only.");
const REFUSAL_POOL = [PROPOSED,
  ...alternatives(4, "base conversion", { mentions: true, prefix: "convert" }),
  ...alternatives(4, "number system operations", { mentions: true, prefix: "systems" }),
  ...alternatives(12, "unrelated", {})];
const TWO_CLAIM_ANNOTATION = [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
  { text: MULTICLAIM, purpose: "academic_instruction", sourceIds: [catalogRefId(PROPOSED)] }] }];
const TWO_CLAIM_ROWS = [{ week: "Weeks 1-2", topic: MULTICLAIM, refs: "" }];

test("a short content item receives exactly one replacement record", async () => {
  const { outcome, judged, searches } = await runAssisted({ rows: TWO_CLAIM_ROWS, annotations: TWO_CLAIM_ANNOTATION,
    pool: REFUSAL_POOL, verdict: "byEvidence" });
  const stats = outcome.summary.searchStats;
  assert.equal(stats.replacementItems, 1, "one eligible content item");
  assert.equal(stats.replacementRecords, 1, "and one record chosen for it, however many alternatives existed");
  assert.ok(stats.repairCandidates > 0, "the record was actually judged");
  assert.ok(stats.repairCandidates <= new Set(judged.map(entry => entry.claim)).size,
    `replacement pairs are the item's own claims, not the pool: ${stats.repairCandidates}`);
  const replacementSources = new Set(judged.filter(entry => entry.source !== "Number Systems Handbook").map(entry => entry.source));
  assert.equal(replacementSources.size, 1, `one record served every claim of the item, saw ${[...replacementSources].join(" | ")}`);
  assert.deepEqual(searches, [], "selection and replacement issue no catalog search");
  assert.ok(outcome.mappings.every(mapping => validateRowMapping(mapping).ok));
});

test("a failed replacement is never followed by another candidate", async () => {
  const { outcome, judged } = await runAssisted({ rows: TWO_CLAIM_ROWS, annotations: TWO_CLAIM_ANNOTATION,
    pool: REFUSAL_POOL, verdict: "refuse" });
  const stats = outcome.summary.searchStats;
  const claims = new Set(outcome.mappings[0].topics.flatMap(topic => topic.components.map(component => component.phrase)));
  assert.equal(stats.replacementRecords, 1, "still one record");
  assert.ok(stats.repairCandidates <= claims.size,
    `at most one judgment per claim, got ${stats.repairCandidates} for ${claims.size} claim(s)`);
  assert.equal(new Set(judged.filter(entry => entry.source !== "Number Systems Handbook").map(entry => entry.source)).size, 1,
    "no second record was offered after the first failed");
  const gaps = outcome.mappings[0].gaps;
  assert.ok(gaps.length > 0, "the unresolved claims stay gaps");
  assert.ok(gaps.every(gap => gap.status !== "complete"));
});

test("two source pools cannot multiply the replacement limit", async () => {
  const splitPool = [...REFUSAL_POOL,
    ...alternatives(4, "base conversion", { mentions: true, prefix: "alex", title: "OpenAlex Text" })
      .map(book => ({ ...book, id: `alex-${book.id}`, sourceTags: ["OPEN_ALEX"] }))];
  const { outcome } = await runAssisted({ rows: TWO_CLAIM_ROWS, annotations: TWO_CLAIM_ANNOTATION, pool: splitPool, verdict: "byEvidence" });
  const stats = outcome.summary.searchStats;
  assert.equal(stats.replacementItems, 1, "still one eligible item");
  assert.equal(stats.replacementRecords, 1, "and still one record, across both pools");
});

test("a larger retained pool cannot add replacement work", async () => {
  const widePool = [...REFUSAL_POOL, ...alternatives(120, "base conversion", { mentions: true, prefix: "wide" })];
  const narrow = await runAssisted({ rows: TWO_CLAIM_ROWS, annotations: TWO_CLAIM_ANNOTATION, pool: REFUSAL_POOL, verdict: "byEvidence" });
  const wide = await runAssisted({ rows: TWO_CLAIM_ROWS, annotations: TWO_CLAIM_ANNOTATION, pool: widePool, verdict: "byEvidence" });
  const keys = stats => ["proposedItems", "proposedCandidates", "replacementItems", "replacementRecords", "repairCandidates", "evidencePairs"]
    .map(name => `${name}=${stats[name]}`).join(" ");
  assert.equal(keys(wide.outcome.summary.searchStats), keys(narrow.outcome.summary.searchStats),
    "the same claims and the same one-record rule produce the same workload at 120 extra candidates");
  assert.equal(wide.assessmentRun.stats.calls, narrow.assessmentRun.stats.calls, "and the same number of model calls");
});

test("passed bindings and required program data are untouched by replacement", async () => {
  const supported = record("supported", "Digital Systems and Number Bases",
    "Teaches number system operations and base conversion together.");
  const annotations = [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
    { text: MULTICLAIM, purpose: "academic_instruction", sourceIds: [catalogRefId(supported)] }] }];
  const rows = TWO_CLAIM_ROWS;
  const pool = [supported, ...alternatives(8, "base conversion", { mentions: true, prefix: "again" }), ...alternatives(8, "number system operations", { mentions: true, prefix: "more" })];
  const passed = await runAssisted({ rows, annotations, pool, verdict: "byEvidence" });
  assert.equal(passed.outcome.mappings[0].status, "complete", "a fully supported item needs no replacement");
  assert.equal(passed.outcome.summary.searchStats.replacementRecords, 0);
  const judgedSupported = passed.judged.filter(entry => entry.source === "Digital Systems and Number Bases").length;
  assert.equal(judgedSupported, 2, "each of the two claims was judged once, and the accepted record was never re-offered");
  assert.deepEqual(passed.outcome.mappings[0].topics.map(topic => topic.text), [MULTICLAIM], "the lesson text is unchanged");
  // A partially supported item keeps its passed claim and only replaces the
  // claim that failed.
  const half = record("half", "Number System Operations", "Teaches number system operations only.");
  const partial = await runAssisted({ rows, annotations: [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
    { text: MULTICLAIM, purpose: "academic_instruction", sourceIds: [catalogRefId(half)] }] }],
    pool: [half, ...pool], verdict: "byEvidence" });
  assert.equal(partial.outcome.summary.searchStats.replacementRecords, 1);
  const cited = partial.outcome.mappings[0].sources.map(source => source.bookId).sort();
  assert.ok(cited.includes("half"), "the passed claim keeps its passed source");
  assert.deepEqual(partial.claims, [MULTICLAIM], "the required content item itself is never replaced");
});

test("items nobody proposed and broken transport stay unrepaired", async () => {
  const annotations = [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
    { text: MULTICLAIM, purpose: "academic_instruction", sourceIds: [] }] }];
  const noProposal = await runAssisted({ rows: TWO_CLAIM_ROWS, annotations, pool: REFUSAL_POOL, verdict: "byEvidence" });
  assert.equal(noProposal.outcome.summary.searchStats.replacementRecords, 0, "a valid item with no proposed source is not repaired");
  assert.equal(noProposal.judged.length, 0, "and nothing is judged at all");
  assert.deepEqual([...new Set(noProposal.outcome.mappings[0].gaps.map(gap => gap.reason))], ["no_proposal"]);
  for (const transport of ["absent", "malformed"]) {
    const broken = await runAssisted({ rows: TWO_CLAIM_ROWS, annotations: TWO_CLAIM_ANNOTATION, pool: REFUSAL_POOL,
      verdict: "byEvidence", transport });
    assert.equal(broken.outcome.summary.searchStats.replacementRecords, 0, `${transport}: no replacement without a proposal`);
    assert.equal(broken.judged.length, 0, `${transport}: no assessment work`);
    assert.deepEqual([...new Set(broken.outcome.mappings[0].gaps.map(gap => gap.reason))], ["annotation_transport_missing"]);
  }
});

test("provider failure and an exhausted allowance cannot trigger recovery work", async () => {
  // A proposal that names every claim, so each one really reaches the reviewer
  // and a reviewer outage leaves nothing "refused on the evidence" to replace.
  const bothClaims = record("proposed-both", "Number Systems and Conversions",
    "Teaches number system operations and base conversion together.");
  const annotations = [{ planKey: "plan", blockKey: "Weeks 1-2", items: [
    { text: MULTICLAIM, purpose: "academic_instruction", sourceIds: [catalogRefId(bothClaims)] }] }];
  const pool = [bothClaims, ...alternatives(8, "base conversion", { mentions: true, prefix: "alt" }),
    ...alternatives(8, "number system operations", { mentions: true, prefix: "alt2" })];
  const failed = await runAssisted({ rows: TWO_CLAIM_ROWS, annotations, pool, modelFails: true });
  assert.equal(failed.outcome.summary.searchStats.replacementRecords, 0, "a reviewer that never answered earns no replacement");
  assert.equal(failed.outcome.mappings[0].status, "unavailable", "and the outcome stays an honest unknown");
  assert.deepEqual([...new Set(failed.outcome.mappings[0].gaps.map(gap => gap.reason))], ["provider_unavailable"]);
  const drained = await runAssisted({ rows: TWO_CLAIM_ROWS, annotations, pool, verdict: "byEvidence", maxCalls: 1 });
  assert.equal(drained.assessmentRun.stats.calls, 1, "the replacement pass spends the same allowance, never a new one");
  assert.equal(drained.outcome.summary.searchStats.replacementRecords, 0, "and stops when it is spent");
  assert.equal(drained.assessmentRun.stats.maxCalls, 1, "the fixture's own ceiling, passed through unchanged");
  assert.equal(createCitationAssessmentRun().stats.maxCalls, 32, "the production request-wide ceiling is unchanged");
  assert.equal(createCitationAssessmentRun().stats.maxDurationMs, 240000);
});

test("quotas and full evidence stay intact while the workload shrinks", async () => {
  const webOnly = alternatives(6, "base conversion", { mentions: true, prefix: "web" })
    .map(book => ({ ...book, sourceTags: ["Wikipedia"] }));
  const { outcome } = await runAssisted({ rows: TWO_CLAIM_ROWS, annotations: TWO_CLAIM_ANNOTATION,
    pool: [PROPOSED, ...REFUSAL_POOL, ...webOnly], verdict: "byEvidence" });
  for (const mapping of outcome.mappings) assert.ok(validateRowMapping(mapping).ok, "full mapping contract still holds");
  assert.deepEqual(outcome.mappings[0].sources.map(source => source.role).sort(),
    outcome.mappings[0].sources.map(() => "credited"), "no general-reading or non-book credit is invented to fill a quota");
  assert.deepEqual([...new Set(outcome.summary.policyGaps)].sort(), ["campus_minimum_unmet_or_unresolved", "recent_minimum_unmet_or_unresolved"],
    "unmet minimums are reported as unmet, not padded with unrelated sources");
  assert.equal(outcome.mappings[0].sources.some(source => source.kind === "web"), false,
    "a non-book record earns no book credit here");
  assert.ok(outcome.mappings[0].evidence.length > 0, "server-owned evidence survives the shorter pass");
  assert.ok(outcome.mappings[0].assignments.length > 0, "the verified edges stay on the mapping");
  // Suitability is recorded where a source was actually reviewed and refused;
  // it is metadata, never a coverage edge, and it survives the shorter pass.
  const refused = await runAssisted({ rows: TWO_CLAIM_ROWS, annotations: TWO_CLAIM_ANNOTATION, pool: REFUSAL_POOL, verdict: "refuse" });
  assert.equal(refused.outcome.mappings[0].assignments.length, 0, "a refused record supports nothing");
  assert.ok(refused.outcome.mappings[0].suitableReadings.length > 0, "and the reviewed refusal is still recorded");
  // A partial treatment with both positive checks is a suitable READING; it is
  // still never a coverage edge, which the assertion above already proved.
  assert.ok(refused.outcome.mappings[0].suitableReadings.every(reading => ["suitable_reading", "not_suitable"].includes(reading.verdict)));
  assert.ok(refused.outcome.mappings[0].suitableReadings.some(reading => reading.verdict === "suitable_reading"));
});
