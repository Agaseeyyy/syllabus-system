"use strict";

// Generated course outcomes as extra catalog-lookup authority: the outcome
// statements the same generation already produced join the subject-gate
// authority and the relevance-filter course context. No threshold, gate
// algorithm, lookup timing, or model configuration changes. Run standalone
// (this file installs its own controlled embedOne vectors) or under the
// offline refusal guard.

const test = require("node:test");
const assert = require("node:assert/strict");

const lookup = require("../src/modules/book-lookup");
const db = require("../src/shared/lib/db");
const { collectOutcomeTopicLines } = require("../src/modules/ai/generation/chunk-planner");
const { buildSubjectAuthorityLines } = require("../src/modules/ai/references/subject-anchor");

// --- Controlled vectors: unit three-space, exactly as specified.
const D = [1, 0, 0];                      // title and description authority
const T = [0.25, 0.9682458, 0];           // anchored outcome topic line: cos(T, D) = 0.25
const Q = [0.1, 0.5, 0.8602325];          // query "flowcharts": cos(Q, T) = 0.5091, cos(Q, D) = 0.1
const T_OFF = [0.1, 0.3, 0.9486833];      // off-course line: cos(T_off, D) = 0.1

const TITLE_LINE = "Introduction to Computing";
const DESCRIPTION_LINE = "Computing fundamentals.";
const OUTCOME_LINE = "Apply algorithmic logic with flowcharts.";
const OFF_LINE = "Digital humanities curation methods";

function installVectors(map) {
  lookup.embedOne = async (text) => {
    if (!Object.hasOwn(map, text)) throw new Error(`unexpected embedOne text: ${JSON.stringify(String(text).slice(0, 60))}`);
    return map[text];
  };
}

test("the subject gate accepts a query anchored by an outcome topic line at the unchanged thresholds", async () => {
  installVectors({
    [TITLE_LINE]: D, [DESCRIPTION_LINE]: D, [OUTCOME_LINE]: T, "flowcharts": Q,
    // discovery is never reached in this test's assertions about the gate
    "__discover__": [0, 0, 1],
  });
  const dbModule = db;
  const savedPrisma = dbModule.prisma;
  dbModule.prisma = { book: { findMany: async () => [] } };
  lookup.discoverCandidates = async () => ({ candidates: [], chunksByBookId: new Map(), status: {} });
  const modulePath = require.resolve("../src/modules/ai/references/catalog-search-tool");
  const savedModule = require.cache[modulePath];
  delete require.cache[modulePath];
  try {
    const { createLookupBookTool } = require(modulePath);
    const withOutcome = createLookupBookTool({ count: 0 }, { title: "Introduction to Computing", description: DESCRIPTION_LINE, topicLines: [OUTCOME_LINE] }, {});
    const accepted = await withOutcome.execute({ query: "flowcharts" });
    assert.equal(accepted.startsWith("QUERY_REJECTED"), false, `the anchored query passes the 0.35 gate: ${accepted.slice(0, 80)}`);
    const withoutOutcome = createLookupBookTool({ count: 0 }, { title: "Introduction to Computing", description: DESCRIPTION_LINE }, {});
    const rejected = await withoutOutcome.execute({ query: "flowcharts" });
    assert.ok(rejected.startsWith("QUERY_REJECTED"), "the same query is rejected when the outcome line is absent (cos(Q, D) = 0.1 < 0.35)");
  } finally {
    dbModule.prisma = savedPrisma;
    if (savedModule) require.cache[modulePath] = savedModule; else delete require.cache[modulePath];
  }
});

test("an off-course topic line is dropped by the 0.20 anchor and cannot carry a query through the gate", async () => {
  installVectors({
    [TITLE_LINE]: D, [DESCRIPTION_LINE]: D, [OFF_LINE]: T_OFF, "digital humanities curation": T_OFF,
  });
  const dbModule = db;
  const savedPrisma = dbModule.prisma;
  dbModule.prisma = { book: { findMany: async () => [] } };
  lookup.discoverCandidates = async () => ({ candidates: [], chunksByBookId: new Map(), status: {} });
  const modulePath = require.resolve("../src/modules/ai/references/catalog-search-tool");
  const savedModule = require.cache[modulePath];
  delete require.cache[modulePath];
  try {
    const { createLookupBookTool } = require(modulePath);
    const tool = createLookupBookTool({ count: 0 }, { title: "Introduction to Computing", description: DESCRIPTION_LINE, topicLines: [OFF_LINE] }, {});
    const rejected = await tool.execute({ query: "digital humanities curation" });
    assert.ok(rejected.startsWith("QUERY_REJECTED"), "cos(T_off, D) = 0.1 < 0.20 drops the line, so a query matching only it stays rejected");
  } finally {
    dbModule.prisma = savedPrisma;
    if (savedModule) require.cache[modulePath] = savedModule; else delete require.cache[modulePath];
  }
});

const outcomeStructure = (extraLoops = []) => ({
  variables: [],
  sectionOrder: ["outcomes", ...extraLoops.map(loop => loop.name)],
  loops: [
    { name: "outcomes", valueSource: "user", minRows: 0, semantic: { confirmed: true, role: "course_outcomes" },
      fields: [
        { name: "code", valueSource: "user", semantic: { role: "outcome_code", confirmed: true } },
        { name: "statement", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
      ] },
    ...extraLoops,
  ],
});

test("extraction: HTML stripped, code prefixed, non-outcome loops ignored, deduped, capped at 12 lines of 200 chars", () => {
  const structure = outcomeStructure([
    { name: "plan", valueSource: "user", minRows: 0, semantic: { confirmed: true, role: "learning_plan" },
      fields: [{ name: "statement", valueSource: "user", semantic: { role: "learning_content", confirmed: true } }] },
  ]);
  const longStatement = "x".repeat(300);
  const context = {
    outcomes: [
      { code: "CO1", statement: "<p>Apply <b>flowcharts</b> to compute.</p>" },
      { code: "CO1", statement: "Apply flowcharts to compute." },            // duplicate after normalization
      { code: "CO2", statement: longStatement },                              // exceeds the 200-char cap
      { code: "  ", statement: "   " },                                       // empty statement is skipped
      null, 42,                                                               // non-object rows are skipped
      ...Array.from({ length: 12 }, (_, index) => ({ code: `CO${index + 3}`, statement: `Outcome number ${index + 3}` })),
    ],
    plan: [{ statement: "A plan row that must never become a topic line" }],
  };
  const lines = collectOutcomeTopicLines(context, structure);
  assert.deepEqual(lines[0], "CO1: Apply flowcharts to compute.");
  assert.ok(lines.every(line => line.length <= 200), "every line is capped at 200 characters");
  assert.equal(lines[1].length, 200, "the long line is truncated to exactly 200 characters");
  assert.ok(lines[1].startsWith("CO2: x"), "the long line keeps its code prefix before truncation");
  assert.ok(!lines.some(line => line.includes("A plan row")), "the learning_plan loop is ignored");
  assert.equal(lines.length, 12, "the list is capped at 12 lines");
  assert.equal(lines.filter(line => line === "CO1: Apply flowcharts to compute.").length, 1, "duplicates are removed");
});

test("extraction: a field without a confirmed role still resolves by name pattern", () => {
  const structure = { variables: [], sectionOrder: ["outcomes"], loops: [
    { name: "outcomes", valueSource: "user", minRows: 0, semantic: { confirmed: true, role: "course_outcomes" },
      fields: [{ name: "outcome_description", valueSource: "user" }] },
  ] };
  const lines = collectOutcomeTopicLines({ outcomes: [{ outcome_description: "Design computing solutions." }] }, structure);
  assert.deepEqual(lines, ["Design computing solutions."]);
});

test("no outcome rows means no topic lines and no behavior change", () => {
  const structure = outcomeStructure();
  assert.deepEqual(collectOutcomeTopicLines({}, structure), [], "empty context yields []");
  assert.deepEqual(collectOutcomeTopicLines({ outcomes: [] }, structure), [], "an empty outcomes array yields []");
  assert.deepEqual(collectOutcomeTopicLines({ outcomes: "not an array" }, structure), [], "a non-array context value yields []");
  assert.deepEqual(collectOutcomeTopicLines({ outcomes: [{ code: "CO1", statement: "  " }] }, structure), [], "only empty statements yields []");
  assert.deepEqual(collectOutcomeTopicLines(undefined, structure), [], "a missing context yields []");
  assert.deepEqual(buildSubjectAuthorityLines({ title: "T", description: "D", topicLines: ["CO1: something"] }), ["T", "D"],
    "buildSubjectAuthorityLines still ignores topic lines");
});

test("the relevance filter's course context carries the outcome lines; the authority lines do not", async () => {
  const captured = [];
  const llmCall = require("../src/modules/ai/llm/llm-call");
  const savedGenerateOnce = llmCall.generateOnce;
  llmCall.generateOnce = async (args) => { captured.push(args); return { eligibleIds: [0] }; };
  try {
    const { selectRelevantCatalogBooks } = require("../src/modules/ai/references/catalog-relevance");
    const subject = { title: "Introduction to Computing", code: "IT 101", description: DESCRIPTION_LINE, topicLines: [OUTCOME_LINE, OFF_LINE] };
    const books = [{ id: "b1", title: "Some computing book", subtitle: null, description: "Covers computing." }];
    const selected = await selectRelevantCatalogBooks(books, subject);
    assert.equal(selected.length, 1, "the filter still returns the eligible books");
    const prompt = JSON.parse(captured[0].syllabusPrompt);
    assert.ok(Array.isArray(prompt.course), "the course field stays an array of strings");
    assert.ok(prompt.course.includes(OUTCOME_LINE), "the outcome line reaches the relevance filter");
    assert.ok(prompt.course.includes(OFF_LINE), "all capped subject topic lines are passed as context");
    assert.deepEqual(prompt.course.slice(0, 2), ["Introduction to Computing — IT 101", DESCRIPTION_LINE], "the static authority lines stay first and unchanged");
    assert.deepEqual(buildSubjectAuthorityLines(subject), ["Introduction to Computing — IT 101", DESCRIPTION_LINE],
      "buildSubjectAuthorityLines itself is unchanged");
  } finally {
    llmCall.generateOnce = savedGenerateOnce;
  }
});
