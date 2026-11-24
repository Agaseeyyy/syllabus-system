"use strict";

// §117 — golden fixtures for the judge-time evidence oracle. Offline only:
// network is blocked, discovery is stubbed at the catalog boundary, the judge
// is a mock that accepts only the quoted external line. The real planner
// (evidence gate, §76 selector, decide(), caps, diagnostics) is exercised.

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
const { buildTopicRequirements } = require("../src/modules/ai/references/plan-topics");
const { createCatalogEvidenceStore } = require("../src/modules/ai/references/catalog-evidence-store");
const { citationPolicy, defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { createCitationAssessmentRun } = require("../src/modules/ai/references/citation-assessment-run");
const { CATALOG_SOURCE_TAGS } = require("../src/modules/ai/references/constants");
const { ORACLE_BASIS } = require("../src/modules/ai/references/constants");
const { withOracleProvenance } = require("../src/modules/ai/references/evidence-bundle");
const { createEvidenceOracle } = require("../src/modules/ai/references/evidence-oracle");

const COLUMNS = { weekField: "week", topicField: "topic", referencesField: "refs", careWeekField: "careWeek" };
const COURSE = { title: "Web System and Technologies 3", code: "IT-322", description: "Database-backed web applications." };
const POLICY = citationPolicy(defaultCitationRequest(), []);
const PATH_STATUSES = { title: "completed", vector: "completed", description: "completed", contents: "completed", subjects: "completed", chunks: "completed" };
const WEEK = "<p>Database Integration with SQL</p><ul><li>Basic SQL queries and SELECT statements</li><li>Prepared statements and data retrieval</li></ul>";
const ROWS = () => [
  { week: "Week 1", topic: "<p>Course Orientation</p><ul><li>VMGO and institutional policies</li></ul>", refs: "" },
  { week: "Week 13", topic: WEEK, refs: "" },
  { week: "Week 20", topic: "<p>Underwater basket weaving of medieval manuscripts</p>", refs: "" },
];
const THIN = {
  id: "b_thin", title: "Databases and SQL: From 0 to 100", subtitle: null,
  description: "A practical guide to relational databases and SQL for beginners.",
  isbn10: null, isbn13: null, sourceUrls: ["https://doi.org/10.5281/zenodo.19880169"],
  rawData: { doi: "10.5281/zenodo.19880169" }, authors: [{ name: "Open Textbook Author" }],
  sourceTags: ["OPEN_ALEX"], publishYear: 2024,
};

const EXTERNAL_LINE = "12.1 The SELECT Statement";
function oracleRecord(line = EXTERNAL_LINE) {
  return withOracleProvenance({
    basis: ORACLE_BASIS.ZENODO_TOC, sourceId: THIN.id, text: line, locator: "zenodo:19880169#toc[12]",
  }, {
    sourceUrl: "https://zenodo.org/api/records/19880169/files/01_dbs_sql.pdf/content",
    method: "zenodo_oai_pdf", license: "CC BY 4.0", retrievedAt: "2026-11-25T00:00:00.000Z",
    matchedIdentity: { via: "doi", value: "10.5281/zenodo.19880169", proof: { doi: "10.5281/zenodo.19880169" } },
    pageIdentity: { kind: "toc_index", pageRef: "line:202" }, checksum: "abc123",
  });
}
function fakeOracle(linesByBook = new Map([[THIN.id, [oracleRecord()]]])) {
  const calls = [];
  return {
    calls,
    isThinRecord: () => true,
    async collect({ book, topic, weekRef }) {
      calls.push({ bookId: book.id, topic, weekRef });
      // A real oracle only returns lines that mention the week's topic.
      const records = (linesByBook.get(book.id) ?? []).filter(record =>
        String(topic ?? "").toLowerCase().includes("select") && record.text.toLowerCase().includes("select"));
      return {
        records, sources: records.length ? ["zenodo"] : [], fromCache: false,
        attempts: records.length ? [{ source: "zenodo", status: "ok", lines: records.length }] : [{ source: "zenodo", status: "no_matching_lines" }],
        fetches: records.length ? 1 : 0, skippedReason: records.length ? null : "no_admissible_external_evidence",
        identity: { via: "doi", value: "10.5281/zenodo.19880169" },
      };
    },
  };
}
function response(text, status = 200) {
  return { ok: status < 400, status, headers: { get: () => "application/json" }, text: async () => text, arrayBuffer: async () => Buffer.from(text) };
}

async function runPlanner({ env = {}, oracle, decide = null, onEvent = null, withoutOracle = false } = {}) {
  const saved = Object.fromEntries(["EVIDENCE_ORACLE_ENABLED"].map(key => [key, process.env[key]]));
  delete process.env.EVIDENCE_ORACLE_ENABLED;
  Object.assign(process.env, env);
  const originalLoad = Module._load;
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === plannerPath && request === "../../book-lookup") {
      return {
        classifyProvenance: require("../src/modules/book-lookup/utils/evidence-provenance").classifyProvenance,
        discoverCandidates: async () => ({ candidates: [], chunksByBookId: new Map(), status: { ...PATH_STATUSES } }),
        findBooksByVectorSimilarity: async () => [],
      };
    }
    if (parent?.filename === plannerPath && request === "../../../shared/lib/db") {
      return { prisma: { book: { findMany: async ({ where }) => (where?.id?.in ?? []).map(id => ({ id, authors: [] })) } } };
    }
    return originalLoad.call(this, request, parent, ...args);
  };
  let planner;
  try {
    delete require.cache[plannerPath];
    ({ planWeeklyCitations: planner } = require(plannerPath));
  } finally { Module._load = originalLoad; }
  const callModel = async options => {
    const cases = JSON.parse(options.syllabusPrompt).cases ?? [];
    return { decisions: cases.map(item => {
      const supported = decide ? decide(item) : false;
      const hasExternal = String(item.evidence ?? "").includes(EXTERNAL_LINE);
      return {
        id: item.id, verdict: supported ? "supported" : "unsupported",
        quote: hasExternal ? EXTERNAL_LINE : String(item.evidence ?? "").slice(0, 30),
        sameInstructionalMeaning: supported, substantiveCoverage: supported,
        coverageRelation: supported ? "partial_component" : "none",
        reason: supported ? "Names the SELECT statement in the book's own contents." : "The excerpt does not teach the required subject.",
      };
    }) };
  };
  const rows = ROWS();
  const requirements = buildTopicRequirements(rows, COLUMNS);
  const declared = new Set();
  const proposed = new Map();
  for (const requirement of requirements) for (const topic of requirement.topics) {
    declared.add(topic.annotationKey);
    proposed.set(topic.annotationKey, [THIN]);
  }
  const store = createCatalogEvidenceStore();
  store.retain({ query: "draft", contextQuery: `${COURSE.title}. draft`, courseSubject: COURSE, citationPolicy: POLICY,
    sourceTags: CATALOG_SOURCE_TAGS, yearFloor: null, result: { candidates: [THIN], chunksByBookId: new Map(), status: { ...PATH_STATUSES } } });
  const assessmentRun = createCitationAssessmentRun({});
  try {
    const outcome = await planner(rows, COLUMNS, {
      requirements, referenceText: "", sourceMembership: "weekly", allowBibliographyAdditions: true,
      citationPolicy: POLICY, courseSubject: COURSE, catalogEvidence: store,
      assessmentRun, decisionCache: assessmentRun.decisionCache, callModel,
      catalogAssisted: true, proposedBindings: proposed, declaredBindings: declared, annotationTransport: "ok",
      citationScope: "week", ...(withoutOracle ? {} : { evidenceOracle: oracle }),
      ...(onEvent ? { onEvent } : {}),
    });
    return { outcome, rows };
  } finally {
    delete require.cache[plannerPath];
    if (saved.EVIDENCE_ORACLE_ENABLED === undefined) delete process.env.EVIDENCE_ORACLE_ENABLED;
    else process.env.EVIDENCE_ORACLE_ENABLED = saved.EVIDENCE_ORACLE_ENABLED;
  }
}

// ---------------------------------------------------------------------------

test("thin record + admissible external line -> judge accepts the quoted line, provenance reaches bookContext", async () => {
  const events = [];
  const oracle = fakeOracle();
  const { outcome } = await runPlanner({
    env: { EVIDENCE_ORACLE_ENABLED: "true" }, oracle, onEvent: (type, message) => events.push({ type, message }),
    decide: item => String(item.evidence ?? "").includes(EXTERNAL_LINE) && String(item.bookContext).includes("External evidence:"),
  });
  const mapping = outcome.mappings.find(item => item.rowIndex === 1);
  assert.ok(mapping.sources.some(source => source.title === THIN.title), "thin book cited from the external line");
  assert.equal(mapping.gaps.some(gap => gap.reason === "no_supported_evidence"), false);
  assert.ok(outcome.summary.evidenceOracle?.enabled, "oracle diagnostics attached");
  assert.equal(outcome.summary.evidenceOracle.linesRetrieved, 1);
  assert.ok(oracle.calls.some(call => call.bookId === THIN.id && call.topic.includes("SELECT")), "oracle was invoked for the empty week");
  assert.ok(events.some(event => /^Evidence oracle \(zenodo\): retrieved 1 evidence line\(s\) for «Databases and SQL: From 0 to 100»\.$/.test(event.message)));
  assert.ok(events.some(event => event.message.includes("No judge criterion, cap or verdict class changed.")));
});

test("wrong-book search-inside hit -> identity gate rejects it -> unchanged honest refusal + transparency event", async () => {
  const events = [];
  const wrongHit = { edition: { key: "/books/OL999M" }, editions: [{ isbn: ["9780000000000"] }],
    highlight: { text: ["The {{{CommonJS}}} movement started in early 2009 with an effort"] } };
  const oracle = createEvidenceOracle({
    client: { $queryRaw: async () => [], $executeRaw: async () => {} },
    fetchImpl: async url => url.includes("openlibrary.org")
      ? response(JSON.stringify({ hits: { hits: [wrongHit] } }))
      : response("{}", 404),
  });
  const { outcome } = await runPlanner({
    env: { EVIDENCE_ORACLE_ENABLED: "true" }, oracle, onEvent: (type, message) => events.push({ type, message }),
  });
  const mapping = outcome.mappings.find(item => item.rowIndex === 1);
  assert.deepEqual(mapping.sources, [], "no source fabricated from a wrong-book snippet");
  assert.ok(mapping.gaps.some(gap => gap.reason === "no_supported_evidence"), "honest gap preserved");
  assert.equal(outcome.summary.evidenceOracle.linesRetrieved, 0);
  assert.ok(events.some(event => /^Evidence oracle: no admissible external evidence for Week 13\.$/.test(event.message)));
});

test("no source at all -> oracle adds nothing, refusal verdict unchanged", async () => {
  const events = [];
  const oracle = fakeOracle(new Map());
  const { outcome } = await runPlanner({
    env: { EVIDENCE_ORACLE_ENABLED: "true" }, oracle, onEvent: (type, message) => events.push({ type, message }),
  });
  const mapping = outcome.mappings.find(item => item.rowIndex === 1);
  assert.deepEqual(mapping.sources, []);
  assert.ok(mapping.gaps.some(gap => gap.reason === "no_supported_evidence"));
  assert.ok(events.some(event => event.message.includes("no admissible external evidence")));
  assert.equal(outcome.summary.evidenceOracle.fetches, 0);
});

test("flag OFF -> oracle never invoked and output byte-identical to a run without an oracle option", async () => {
  const oracle = fakeOracle();
  const withSpy = await runPlanner({ oracle, onEvent: () => {} });
  const plain = await runPlanner({ withoutOracle: true, onEvent: () => {} });
  assert.equal(oracle.calls.length, 0, "flag OFF: no collect call");
  assert.equal(withSpy.outcome.summary.evidenceOracle, undefined, "no diagnostic attached when disabled");
  // Row ids are freshly minted per run; compare everything else verbatim.
  const withoutRowIds = outcome => JSON.stringify(outcome.mappings.map(({ rowId: _rowId, ...rest }) => rest));
  assert.equal(withoutRowIds(withSpy.outcome), withoutRowIds(plain.outcome), "byte-identical mappings");
});
