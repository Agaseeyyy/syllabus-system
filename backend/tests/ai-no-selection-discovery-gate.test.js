"use strict";

// §77 D — no-selection discovery: anchored week topics in the catalog subject
// gate. The query strings and embedding vectors are REAL (captured from the
// production Xenova/all-MiniLM-L6-v2 model against fixture
// `title_gate_fix_ita315_week67`); only the catalog boundary and the relevance
// filter are stubbed. No threshold is lowered and no unanchored text is added.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const lookup = require("../src/modules/book-lookup");
const db = require("../src/shared/lib/db");
const relevance = require("../src/modules/ai/references/catalog-relevance");
const { parseCatalogEntries } = require("../src/modules/ai/references/citation-matching");

const RECORD_DIR = path.join(__dirname, "..", "..", "test-records", "no-selection-fix");
const EMBEDDINGS = JSON.parse(fs.readFileSync(path.join(RECORD_DIR, "gate-embeddings.json"), "utf8"));
const REPLAY = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "test-records", "no-selection-discovery", "replay-lookup.json"), "utf8"));
const ON_TOPIC = "needs assessment user requirements evaluation criteria";
const CASE_STUDIES_ID = "cmu1poagp0c6lf18kcsys135p";

const byText = new Map(Object.values(EMBEDDINGS).map(entry => [entry.text, entry.vector]));
const embedOne = async text => {
  const vector = byText.get(text);
  if (!vector) throw new Error(`unexpected embedOne text in gate test: ${text.slice(0, 120)}`);
  return vector;
};

function courseSubject() {
  return {
    title: EMBEDDINGS["title+code"].text.split(" — ")[0],
    code: "ITA 315",
    description: EMBEDDINGS.description.text,
  };
}
function topicLines() {
  return Object.entries(EMBEDDINGS).filter(([key]) => key.startsWith("topic:")).map(([, value]) => value.text);
}
function replayBooks() {
  return REPLAY[ON_TOPIC].candidates.map(candidate => ({
    id: candidate.id,
    title: candidate.title,
    subtitle: null,
    description: "",
    publishYear: candidate.year ?? null,
    publisher: "Academic Press",
    authors: [{ name: "Catalog Author" }],
    sourceTags: ["CSPC_LIBRARY"],
    sourceUrls: [`https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=${candidate.rank}`],
    rawData: {},
    similarity: candidate.similarity,
  }));
}

function installMocks(context, { withTopics }) {
  context.mock.method(lookup, "embedOne", embedOne);
  context.mock.method(lookup, "findBooksByVectorSimilarity", async () => []);
  let captured = null;
  context.mock.method(lookup, "discoverCandidates", async (query, options) => {
    captured = { query, options };
    return { candidates: replayBooks(), chunksByBookId: new Map(), status: { title: "completed", vector: "completed", description: "completed", contents: "completed", subjects: "completed", chunks: "completed" } };
  });
  context.mock.method(relevance, "selectRelevantCatalogBooks", async books => books);
  const repository = { findMany: async ({ where }) => replayBooks().filter(book => (where?.id?.in ?? []).includes(book.id)) };
  const savedPrisma = db.prisma;
  db.prisma = { book: repository };
  context.after(() => { db.prisma = savedPrisma; });
  const modulePath = require.resolve("../src/modules/ai/references/catalog-search-tool");
  const savedModule = require.cache[modulePath];
  delete require.cache[modulePath];
  context.after(() => { if (savedModule) require.cache[modulePath] = savedModule; else delete require.cache[modulePath]; });
  const create = require(modulePath).createLookupBookTool;
  const subject = courseSubject();
  if (withTopics) subject.topicLines = topicLines();
  return { tool: create({ count: 0 }, subject), captured: () => captured };
}

test("fixture integrity: Case Studies is discovery rank #2 at sim 0.7380", () => {
  const target = REPLAY[ON_TOPIC].candidates.find(candidate => candidate.id === CASE_STUDIES_ID);
  assert.ok(target, "replay fixture contains the real Case Studies record");
  assert.equal(target.rank, 2);
  assert.ok(Math.abs(target.similarity - 0.738) < 0.001);
  assert.match(target.title, /Case studies in needs assessment/i);
});

test("description-only gate rejects the real on-topic query (34%, unchanged 0.35 floor)", async context => {
  const { tool, captured } = installMocks(context, { withTopics: false });
  const output = await tool.execute({ query: ON_TOPIC });
  assert.match(output, /^QUERY_REJECTED:/);
  assert.match(output, /best relevance: 34%/);
  assert.equal(captured(), null, "no catalog search runs after a gate rejection");
});

test("anchored week topic line accepts the same query and returns Case Studies at/near #2", async context => {
  const { tool, captured } = installMocks(context, { withTopics: true });
  const output = await tool.execute({ query: ON_TOPIC });
  assert.doesNotMatch(output, /^QUERY_REJECTED:/);
  assert.ok(captured(), "the gate let the query through to discovery");
  const pool = captured().options ? REPLAY[ON_TOPIC].candidates : [];
  assert.equal(pool[1].id, CASE_STUDIES_ID, "discovery rank #2 is the needs-assessment book");
  const entries = parseCatalogEntries([output]);
  assert.ok(entries.length > 0, "candidates returned to the model");
  const index = entries.findIndex(entry => entry.title && /Case studies in needs assessment/i.test(entry.title));
  assert.ok(index >= 0, "Case Studies is in the list the model reads");
  assert.ok(index <= 2, `Case Studies at/near #2 in returned candidates (index ${index})`);
});

test("same gate still rejects an unrelated query (no threshold change)", async context => {
  const { tool, captured } = installMocks(context, { withTopics: true });
  const output = await tool.execute({ query: EMBEDDINGS["query:unrelated"].text });
  assert.match(output, /^QUERY_REJECTED:/);
  assert.equal(captured(), null);
});

test("the critical-appraisal query also clears the gate with the anchored topic line", async context => {
  const { tool } = installMocks(context, { withTopics: true });
  const output = await tool.execute({ query: EMBEDDINGS["query:critical"].text });
  assert.doesNotMatch(output, /^QUERY_REJECTED:/);
});

test("source constants are unchanged (no threshold or anchor-floor change)", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "modules", "ai", "references", "catalog-search-tool.js"), "utf8");
  assert.match(source, /const SUBJECT_MIN_SIMILARITY = 0\.35;/);
  assert.match(source, /const DRAFT_TOPIC_ANCHOR_MIN_SIMILARITY = 0\.20;/);
  assert.match(source, /const COMPOUND_COMPONENT_MIN_SIMILARITY = 0\.25;/);
});