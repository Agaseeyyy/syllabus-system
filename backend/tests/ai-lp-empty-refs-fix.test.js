"use strict";

// §102 — FIX 1 (widened empty-week judge pool) and FIX 2 (deterministic,
// bounded evidence handoff). Offline: only the catalog discovery boundary and
// the assessor are stubbed; every filter, selector, cap and gap classifier is
// the real planner code. No provider, network or database is reached.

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
const plannerModule = require(plannerPath);
const { buildTopicRequirements } = require("../src/modules/ai/references/plan-topics");
const { createCatalogEvidenceStore } = require("../src/modules/ai/references/catalog-evidence-store");
const { createCitationAssessmentRun } = require("../src/modules/ai/references/citation-assessment-run");
const { citationPolicy, defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { CATALOG_SOURCE_TAGS } = require("../src/modules/ai/references/constants");
const {
  EVIDENCE_BOUNDS, buildEvidenceAddendum, selectBestTocLine, selectDescriptionWindow, citationLine,
} = require("../src/modules/ai/references/evidence-bundle");

const COLUMNS = { weekField: "week", topicField: "topic", referencesField: "refs" };
const COURSE = { title: "Introduction to Computing", code: "IT-101", description: "Foundations of computing." };
const POLICY = citationPolicy(defaultCitationRequest(), []);
const PATH_STATUSES = { title: "completed", vector: "completed", description: "completed", contents: "completed", subjects: "completed", chunks: "completed" };
// Compound Week 1: the judge refused all top-3 candidates in the user's run.
const ROWS = () => [
  { week: "Week 1", topic: "<p>Course Orientation</p><ul><li>VMGO and institutional policies</li><li>Computing industry and the IT profession</li></ul>", refs: "" },
  { week: "Week 10", topic: "<p>CARE WEEK</p><ul><li>Consultation</li></ul>", careWeek: true, refs: "" },
];

function book(id, title, toc, extra = {}) {
  return { id, title, subtitle: null, description: extra.description ?? "", publishYear: 2022,
    publisher: "Academic Press", isbn10: null, isbn13: null, sourceTags: ["CSPC_LIBRARY"],
    sourceUrls: [`https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=${id}`],
    rawData: { tableOfContents: toc }, authors: [{ name: "Credited Author" }] };
}
// Five on-topic candidates with descending relevance so the ranked order is
// deterministic; rank 4/5 are the "plausible matches never judged" from the
// diagnosis (WEEK_GAP_TOP_K used to be 3).
const POOL = [
  book("b1", "New perspectives on computer concepts", ["VMGO and course orientation -- computing industry"]),
  book("b2", "Information technology", ["Course orientation and VMGO -- IT profession"]),
  book("b3", "A tale of three learning management systems", ["Orientation -- VMGO in computing education"]),
  book("b4", "Business analysis, requirements, and project management", ["Requirements engineering -- VMGO orientation -- computing industry profession"]),
  book("b5", "Requirements engineering for software and systems", ["Orientation to computing industry -- VMGO and professional practice"]),
];
// The draft's own proposal is a DIFFERENT, on-topic record: it makes the week
// eligible for the gap replay (sawCandidate) without overlapping the five
// discovered ids, so none of them is deduped out as already assessed.
const SEED = book("b_seed", "Orientation to computing and the IT profession",
  ["VMGO, course orientation and computing industry IT profession"]);
function storeWith(books) {
  const store = createCatalogEvidenceStore();
  store.retain({ query: "draft", contextQuery: `${COURSE.title}. draft`, courseSubject: COURSE, citationPolicy: POLICY,
    sourceTags: CATALOG_SOURCE_TAGS, yearFloor: null,
    result: { candidates: books, chunksByBookId: new Map(), status: { ...PATH_STATUSES } } });
  return store;
}
const ENV_KEYS = ["REFERENCE_WEEK_GAP_DISCOVERY", "WEEK_GAP_MAX_WEEKS", "WEEK_GAP_TOP_K", "WEEK_GAP_TIMEOUT_MS", "WEEK_GAP_TOTAL_BUDGET_MS"];

async function runPlanner({ env = {}, discovered = null, mode = "rejectAll", assessmentRun = null, onCase = null, decide = null, storeBooks = [SEED] } = {}) {
  const saved = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, env);
  const casePayloads = [];
  const originalLoad = Module._load;
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === plannerPath && request === "../../book-lookup") {
      return {
        classifyProvenance: require("../src/modules/book-lookup/utils/evidence-provenance").classifyProvenance,
        discoverCandidates: async () => ({ candidates: discovered ?? [], chunksByBookId: new Map(), status: { ...PATH_STATUSES } }),
        findBooksByVectorSimilarity: async () => [],
      };
    }
    if (parent?.filename === plannerPath && request === "../../../shared/lib/db") {
      return { prisma: { book: { findMany: async () => [] } } };
    }
    return originalLoad.call(this, request, parent, ...args);
  };
  let planner;
  try {
    delete require.cache[plannerPath];
    ({ planWeeklyCitations: planner } = require(plannerPath));
  } finally {
    Module._load = originalLoad;
  }
  const callModel = async options => {
    const cases = JSON.parse(options.syllabusPrompt).cases ?? [];
    casePayloads.push(cases);
    for (const item of cases) onCase?.(item);
    if (decide) return { decisions: decide(cases) };
    return { decisions: cases.map(item => {
      const supported = mode === "approveAll";
      return { id: item.id, verdict: supported ? "supported" : "unsupported",
        quote: String(item.evidence ?? "").slice(0, 40),
        sameInstructionalMeaning: supported, substantiveCoverage: supported,
        coverageRelation: supported ? "partial_component" : "none",
        reason: supported ? "Names the scheduled scope." : "Different instructional meaning." };
    }) };
  };
  const rows = ROWS();
  const requirements = buildTopicRequirements(rows, COLUMNS);
  const declared = new Set();
  const proposedBindings = new Map();
  for (const requirement of requirements) for (const topic of requirement.topics) {
    declared.add(topic.annotationKey);
    proposedBindings.set(topic.annotationKey, storeBooks);
  }
  const run = assessmentRun ?? createCitationAssessmentRun({});
  try {
    const outcome = await planner(rows, COLUMNS, {
      requirements, referenceText: "", sourceMembership: "weekly", allowBibliographyAdditions: true,
      citationPolicy: POLICY, courseSubject: COURSE, catalogEvidence: storeWith(storeBooks),
      assessmentRun: run, decisionCache: run.decisionCache, callModel,
      catalogAssisted: true, proposedBindings, declaredBindings: declared, annotationTransport: "ok",
      citationScope: "week", env,
    });
    return { outcome, casePayloads, run };
  } finally {
    delete require.cache[plannerPath];
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

// ---------------------------------------------------------------------------
// FIX 1 — widened judge pool
// ---------------------------------------------------------------------------

test("FIX 1: judge pool defaults to 5 while the display shortlist stays 3", () => {
  assert.equal(plannerModule.CANDIDATE_JUDGE_POOL_SIZE, 5);
  assert.equal(plannerModule.CANDIDATE_SHORTLIST_SIZE, 3, "display/slot semantics unchanged");
  const fresh = require(plannerPath);
  assert.equal(fresh.CANDIDATE_JUDGE_POOL_SIZE, 5, "constant is a named, exported knob");
});

test("FIX 1: all five staged week-gap candidates are judged, in ranked order", async () => {
  const { outcome } = await runPlanner({ discovered: POOL, mode: "rejectAll" });
  const diag = outcome.summary.weekGapDiscovery;
  assert.ok(diag.enabled);
  const week = diag.weeks[0];
  assert.equal(diag.weeksAttempted, 1);
  assert.equal(week.staged.length, 5, "rank 4/5 are now staged");
  assert.equal(week.judged.length, 5, "all staged candidates reach the judge");
  assert.equal(week.notJudged.length, 0, "shared allowance did not skip any");
  assert.deepEqual(week.judged.map(entry => entry.bookId), week.staged.map(entry => entry.bookId),
    "judged order matches the ranked staged order");
  assert.deepEqual(new Set(week.judged.map(entry => entry.bookId)), new Set(POOL.map(item => item.id)));
  assert.ok(week.judged.every(entry => entry.verdict === "unsupported"), "judge strictness unchanged");
});

test("FIX 1: week-gap candidates reach the batched judge (multiple cases per call)", async () => {
  const { casePayloads, outcome } = await runPlanner({ discovered: POOL, mode: "rejectAll" });
  const weekGapBatchSizes = casePayloads.map(cases => cases.length).filter(size => size >= 2);
  assert.ok(weekGapBatchSizes.length >= 1,
    `expected a batch with >=2 cases, got ${JSON.stringify(casePayloads.map(cases => cases.length))}`);
  assert.ok(Math.max(...casePayloads.map(cases => cases.length)) <= 10, "TOPIC_EVIDENCE_BATCH_SIZE respected");
  assert.ok(outcome.summary.assessmentBudget.calls <= 32, "total judge calls capped by the existing allowance");
  assert.equal(outcome.summary.weekGapDiscovery.weeks[0].judged.length, 5);
});

test("FIX 1: shared call budget still truncates the widened pool honestly", async () => {
  const { outcome } = await runPlanner({
    discovered: POOL, mode: "rejectAll", assessmentRun: createCitationAssessmentRun({ maxCalls: 2 }),
  });
  const diag = outcome.summary.weekGapDiscovery;
  const week = diag.weeks[0];
  assert.ok(week.judged.length < 5, "the widened pool did not bypass the 32-call allowance");
  assert.equal(week.notJudged.length, 5 - week.judged.length);
  assert.equal(week.notJudgedReason, "assessment_budget_exhausted");
  assert.deepEqual(new Set([...week.judged, ...week.notJudged].map(entry => entry.bookId)), new Set(POOL.map(item => item.id)));
});

test("FIX 1: all widened candidates refused still yields an honest empty week", async () => {
  const { outcome } = await runPlanner({ discovered: POOL, mode: "rejectAll" });
  const mapping = outcome.mappings.find(item => item.rowIndex === 0);
  assert.equal(mapping.assignments.length, 0);
  assert.equal(mapping.status, "unsupported");
  assert.ok(mapping.gaps.some(gap => gap.reason === "no_supported_evidence"));
  assert.equal(mapping.sources.length, 0, "no citation was forced");
  // CARE row stays intentionally uncited.
  assert.equal(outcome.mappings.some(item => item.rowIndex === 1), false);
});

test("FIX 1: a supported rank-4 candidate, previously never judged, now closes the week", async () => {
  const { outcome } = await runPlanner({
    discovered: POOL, mode: "rejectAll",
    decide: cases => cases.map(item => {
      // Only rank 4 (Business analysis...) is accepted; ranks 1-3 and 5 remain
      // honest refusals. Before widening, rank 4 was never sent to the judge.
      const evidence = String(item.evidence ?? "");
      const supported = /Business analysis, requirements, and project management/i.test(
        `${String(item.bookContext ?? "")} ${evidence}`);
      // Anchor the quote on a topic term so the real quote gate accepts it.
      const anchored = evidence.match(/computing[^.]{0,60}/i);
      return { id: item.id, verdict: supported ? "supported" : "unsupported",
        quote: anchored ? anchored[0] : evidence.slice(0, 40),
        sameInstructionalMeaning: supported, substantiveCoverage: supported,
        coverageRelation: supported ? "partial_component" : "none",
        reason: supported ? "Names part of the scheduled scope." : "Different instructional meaning." };
    }),
  });
  const week = outcome.summary.weekGapDiscovery.weeks[0];
  assert.equal(week.judged.length, 5, "the whole widened pool was still judged");
  assert.equal(week.judged.find(entry => entry.bookId === "b4").verdict, "supported");
  const mapping = outcome.mappings.find(item => item.rowIndex === 0);
  assert.ok(mapping.sources.some(source => source.title.includes("Business analysis")), "rank-4 citation was installed");
  assert.ok(mapping.renderedCitations.length >= 1);
});

// ---------------------------------------------------------------------------
// FIX 2 — deterministic, bounded evidence bundle
// ---------------------------------------------------------------------------

test("FIX 2: ToC line selection is deterministic and topic-preferential", () => {
  const bookWithToc = book("toc", "Requirements engineering",
    ["Index", "Product delivery and maintenance", "Requirements engineering and VMGO course orientation for the computing industry"]);
  const topic = "course orientation VMGO computing industry";
  const picked = selectBestTocLine(bookWithToc, topic);
  assert.match(picked, /Requirements engineering and VMGO course orientation/, "best-matching heading wins");
  assert.equal(selectBestTocLine(bookWithToc, topic), picked, "pure: same input, same line");
  // Ties break on the earliest record position.
  const tied = book("tied", "T", ["Alpha beta topic", "Gamma delta topic"]);
  assert.equal(selectBestTocLine(tied, "topic"), "Alpha beta topic");
  assert.equal(selectBestTocLine(book("empty", "T", []), topic), null);
});

test("FIX 2: description window is compact, bounded and topic-preferential", () => {
  const head = "Introduction. ".repeat(40);
  const relevant = "Course orientation and VMGO for the computing industry profession. ";
  const description = `${head}${relevant}${"General notes. ".repeat(40)}`;
  const window = selectDescriptionWindow(book("d", "T", [], { description }), "VMGO computing industry");
  assert.ok(window.includes("VMGO for the computing industry"), "the topic window is selected");
  assert.ok(window.length <= EVIDENCE_BOUNDS.descriptionWindow, "bounded to ~400 chars");
  assert.equal(window, selectDescriptionWindow(book("d2", "T", [], { description }), "VMGO computing industry"), "deterministic");
  assert.equal(selectDescriptionWindow(book("none", "T", []), "x"), null);
});

test("FIX 2: addendum retains the citation line and bounds every part", () => {
  const target = book("b1", "Case studies in needs assessment", ["Introduction -- Needs assessment case studies"],
    { description: "Needs assessment practice in real organizations and communities." });
  const addendum = buildEvidenceAddendum(target, "needs assessment");
  assert.ok(addendum.citationLine.includes("Case studies in needs assessment"), "pre-composed citation retained");
  assert.ok(addendum.lines.some(line => line.startsWith("Citation: ")));
  assert.ok(addendum.lines.some(line => line.startsWith("Contents: ")));
  assert.ok(addendum.lines.some(line => line.startsWith("Description: ")));
  assert.ok(addendum.tocLine.length <= EVIDENCE_BOUNDS.tocLineMax);
  assert.ok(addendum.descriptionWindow.length <= EVIDENCE_BOUNDS.descriptionWindow);
  assert.ok(addendum.citationLine.length <= EVIDENCE_BOUNDS.citationLineMax);
  assert.equal(citationLine(target), addendum.citationLine);
});

test("FIX 2: the week-gap judge receives ToC line + description window + citation line", async () => {
  const seen = [];
  const TARGET = book("b6", "Course orientation in computing education",
    ["Course policies -- index", "VMGO, course orientation and the computing industry IT profession"],
    { description: "Orientation to the computing industry and IT profession with VMGO objectives for students." });
  const { outcome } = await runPlanner({
    discovered: [TARGET], storeBooks: [POOL[0]], mode: "rejectAll",
    onCase: item => seen.push(String(item.evidence ?? "")),
  });
  const enriched = seen.find(text => text.includes("Contents: ") && text.includes("Description: ") && text.includes("Citation: "));
  assert.ok(enriched, `no enriched evidence reached the judge: ${JSON.stringify(seen.slice(0, 3))}`);
  assert.match(enriched, /Contents: VMGO, course orientation and the computing industry IT profession/,
    "the best-matching ToC line, not the index, is handed to the judge");
  assert.match(enriched, /Description: Orientation to the computing industry/);
  assert.match(enriched, /Citation: Credited Author\. 2022\. Course orientation in computing education/);
  assert.ok(enriched.length < 1800, "the addendum stays bounded");
  const week = outcome.summary.weekGapDiscovery.weeks[0];
  assert.equal(week.judged.length, 1, "the single staged candidate was still judged");
  assert.equal(week.judged[0].verdict, "unsupported", "richer evidence did not lower the bar (stub refuses all)");
});
