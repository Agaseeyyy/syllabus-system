"use strict";

// §117 — judge-time evidence oracle: unit fixtures. No network, no database.
// Every external response is injected; the only DB object is a recording stub.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const tls = require("node:tls");

const violations = [];
net.Socket.prototype.connect = function () { violations.push("net.Socket.connect"); throw new Error("network blocked in offline fixtures"); };
tls.connect = function () { violations.push("tls.connect"); throw new Error("network blocked in offline fixtures"); };
global.fetch = function () { violations.push("fetch"); return Promise.reject(new Error("network blocked in offline fixtures")); };
test.after(() => { assert.deepEqual(violations, [], `offline fixtures reached a real boundary: ${violations.join(", ")}`); });

const {
  ORACLE_ENV_KEYS, DEFAULTS, isOracleEnabled, resolveIdentity, identityGate, identityGateGoogle,
  isThinRecord, lineMentions, createEvidenceOracle, writeCache, readCache,
} = require("../src/modules/ai/references/evidence-oracle");
const { ORACLE_BASIS } = require("../src/modules/ai/references/constants");
const { withOracleProvenance } = require("../src/modules/ai/references/evidence-bundle");

const ENV_KEYS = [...ORACLE_ENV_KEYS];
function withEnv(overrides, fn) {
  const saved = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, overrides);
  return Promise.resolve().then(fn).finally(() => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });
}

function book(extra = {}) {
  return {
    id: "b_thin", title: "Databases and SQL: From 0 to 100", subtitle: null,
    description: "A practical guide to relational databases and SQL for beginners.",
    isbn10: null, isbn13: extra.isbn13 ?? null,
    sourceUrls: extra.sourceUrls ?? ["https://doi.org/10.5281/zenodo.19880169"],
    rawData: extra.rawData ?? { doi: "10.5281/zenodo.19880169" },
    authors: extra.authors ?? [{ name: "Open Textbook Author" }],
    sourceTags: ["OPEN_ALEX"], publishYear: 2024,
  };
}
const response = (text, status = 200) => ({ ok: status < 400, status, text: async () => text, arrayBuffer: async () => Buffer.from(text), headers: { get: () => "text/plain" } });

// ---------------------------------------------------------------------------
// Identity resolution & gates
// ---------------------------------------------------------------------------

test("resolveIdentity: DOI / ISBN-13 / title+author, and AMBIGUOUS = SKIP", () => {
  assert.deepEqual(resolveIdentity(book()).proof, { doi: "10.5281/zenodo.19880169" });
  assert.equal(resolveIdentity(book()).via, "doi");
  const isbn = resolveIdentity(book({ sourceUrls: [], rawData: {}, isbn13: "9781234567890" }));
  assert.equal(isbn.via, "isbn");
  assert.equal(isbn.value, "9781234567890");
  const ta = resolveIdentity(book({ sourceUrls: [], rawData: {} }));
  assert.equal(ta.via, "title_author");
  assert.equal(ta.proof.author, "open textbook author");
  // Two distinct DOIs are ambiguous — never guess which identity to attach to.
  const ambiguous = book({ sourceUrls: ["https://doi.org/10.1000/aaa", "https://doi.org/10.1000/bbb"] });
  assert.equal(resolveIdentity(ambiguous), null);
  assert.equal(resolveIdentity(book({ sourceUrls: [], rawData: {}, authors: [] })), null);
});

test("Zenodo concept+version DOI pair is one deposit; a cross-deposit pair is rejected", () => withEnv({ EVIDENCE_ORACLE_ENABLED: "true" }, async () => {
  const recordJson = JSON.stringify({ id: 19880169, conceptrecid: "19880168", doi: "10.5281/zenodo.19880169",
    conceptdoi: "10.5281/zenodo.19880168", access_right: "open", metadata: { license: { id: "cc-by-4.0" }, title: "Databases and SQL: From 0 to 100" }, files: [] });
  const oracle = createEvidenceOracle({ client: { $queryRaw: async () => [], $executeRaw: async () => {} },
    fetchImpl: async () => response(recordJson) });
  const sameDeposit = resolveIdentity(book({ sourceUrls: ["https://doi.org/10.5281/zenodo.19880169", "https://doi.org/10.5281/zenodo.19880168"] }));
  assert.equal(sameDeposit.via, "doi");
  const ok = await oracle.collect({ book: book({ sourceUrls: ["https://doi.org/10.5281/zenodo.19880169", "https://doi.org/10.5281/zenodo.19880168"] }), topic: "SQL SELECT statements" });
  assert.ok(ok.attempts.some(attempt => attempt.source === "zenodo" && attempt.status === "no_pdf"), "identity gate passed, no PDF in the stub");
  const crossDeposit = resolveIdentity(book({ sourceUrls: ["https://doi.org/10.5281/zenodo.19880169", "https://doi.org/10.5281/zenodo.17797670"] }));
  assert.equal(crossDeposit.via, "doi", "both are Zenodo DOIs, so the fetch-time gate decides");
  const rejected = await oracle.collect({ book: book({ sourceUrls: ["https://doi.org/10.5281/zenodo.19880169", "https://doi.org/10.5281/zenodo.17797670"] }), topic: "SQL SELECT statements", weekRef: "cross-deposit" });
  assert.ok(rejected.attempts.some(attempt => attempt.status === "identity_rejected"), "two different deposits are refused");
}));

test("identity gate: matching edition accepted, wrong-book OL/Google hit rejected", () => {
  const identity = resolveIdentity(book({ sourceUrls: [], rawData: {}, isbn13: "9781119149224" }));
  const good = { edition: { key: "/books/OL28702537M" }, editions: [{ isbn: ["9781119149224"] }] };
  const wrong = { edition: { key: "/books/OL99999999M" }, editions: [{ isbn: ["9780000000000"] }],
    highlight: { text: ["delve into a very young topic: {{{CommonJS}}}. Barely two years old, {{{CommonJS}}} has pushed JavaScript into an"] } };
  assert.equal(identityGate(good, identity), true);
  assert.equal(identityGate(wrong, identity), false, "wrong-book snippet must be refused");
  assert.equal(identityGateGoogle({ volumeInfo: { industryIdentifiers: [{ identifier: "9781119149224" }] } }, identity), true);
  assert.equal(identityGateGoogle({ volumeInfo: { industryIdentifiers: [{ identifier: "9780000000000" }] } }, identity), false);
});

test("isThinRecord: description-only is thin; ToC or real chunks are not", () => {
  assert.equal(isThinRecord(book()), true);
  assert.equal(isThinRecord(book({ rawData: { tableOfContents: ["Chapter 1: SELECT"] } })), false);
  assert.equal(isThinRecord(book(), [{ content: "A verbatim chapter passage about SELECT statements and queries." }]), false);
  assert.equal(lineMentions("12.1 The SELECT Statement", "Basic SQL queries and SELECT statements"), true);
  assert.equal(lineMentions("Chapter 8: Bubble Sort", "Basic SQL queries and SELECT statements"), false);
});

// ---------------------------------------------------------------------------
// Ladder, provenance, budgets
// ---------------------------------------------------------------------------

test("ladder order: Zenodo (n/a) -> Open Library -> Google on OL failure, with provenance", () => withEnv({
  EVIDENCE_ORACLE_ENABLED: "true", GOOGLE_BOOKS_API_KEY: "test-key",
}, async () => {
  const requested = [];
  const snippet = "An {{{event loop}}} drives the runtime 77";
  const fetchImpl = async url => {
    requested.push(url);
    if (url.includes("openlibrary.org/search/inside.json")) {
      // ISBN identity 9781119149224; first hit is a WRONG book, second is ours.
      return response(JSON.stringify({ hits: { hits: [
        { edition: { key: "/books/OL999M" }, highlight: { text: ["The {{{CommonJS}}} movement started in early 2009"] } },
        { edition: { key: "/books/OL28702537M" }, editions: [{ isbn: ["9781119149224"] }], highlight: { text: [snippet] } },
      ] } }));
    }
    if (url.includes("googleapis.com")) return response(JSON.stringify({ items: [{ id: "v1", searchInfo: { textSnippet: "SQL SELECT statements in chapter 12" }, volumeInfo: { industryIdentifiers: [{ identifier: "9781119149224" }] } }] }));
    return response("{}", 404);
  };
  const oracle = createEvidenceOracle({ client: { $queryRaw: async () => [], $executeRaw: async () => {} }, fetchImpl });
  const result = await oracle.collect({ book: book({ sourceUrls: [], rawData: {}, isbn13: "9781119149224" }),
    topic: "event loop and runtime", weekRef: "Week 2" });
  assert.equal(result.skippedReason, null);
  assert.equal(result.sources[0], "openlibrary", "the first admissible rung wins");
  const sources = result.attempts.map(attempt => attempt.source);
  assert.deepEqual(sources.filter(source => source !== "cache"), ["zenodo", "openlibrary"], "ladder attempted in order");
  assert.equal(result.attempts[0].status, "not_applicable", "Zenodo rung needs a DOI");
  assert.equal(result.attempts[1].rejected, 1, "wrong-book hit rejected by identity gate");
  assert.equal(result.records.length, 1);
  const record = result.records[0];
  assert.equal(record.basis, ORACLE_BASIS.OL_SNIPPET);
  assert.equal(record.text, "An event loop drives the runtime 77");
  assert.equal(record.provenance.method, "ol_search_inside");
  assert.equal(record.provenance.matchedIdentity.via, "isbn");
  assert.equal(record.provenance.matchedIdentity.value, "9781119149224");
  assert.ok(record.provenance.retrievedAt && record.provenance.sourceUrl.includes("openlibrary.org"));
  assert.equal(requested.some(url => url.includes("googleapis.com")), false, "later rungs cost nothing after success");
}));

test("Google rung self-disables without GOOGLE_BOOKS_API_KEY", () => withEnv({ EVIDENCE_ORACLE_ENABLED: "true" }, async () => {
  const oracle = createEvidenceOracle({ client: { $queryRaw: async () => [], $executeRaw: async () => {} },
    fetchImpl: async () => response("{}") });
  const result = await oracle.collect({ book: book({ sourceUrls: [], rawData: {}, isbn13: "9781119149224" }), topic: "SQL SELECT statements" });
  assert.ok(result.attempts.some(attempt => attempt.source === "google_books" && attempt.status === "no_api_key"));
}));

test("budget accounting: per-week and global fetch caps stop the ladder", () => withEnv({
  EVIDENCE_ORACLE_ENABLED: "true", EVIDENCE_ORACLE_FETCHES_PER_WEEK: "1", EVIDENCE_ORACLE_GLOBAL_FETCH_BUDGET: "1",
}, async () => {
  const calls = [];
  const fetchImpl = async url => { calls.push(url); return response(JSON.stringify({ hits: { hits: [] } })); };
  const oracle = createEvidenceOracle({ client: { $queryRaw: async () => [], $executeRaw: async () => {} }, fetchImpl });
  const result = await oracle.collect({ book: book({ sourceUrls: [], rawData: {}, isbn13: "9781119149224" }), topic: "SQL SELECT statements", weekRef: "Week 4" });
  assert.equal(calls.length, 1, "exactly one outbound fetch");
  assert.ok(result.skippedReason === "per_week_fetch_budget" || result.skippedReason === "global_fetch_budget");
  assert.deepEqual(oracle.stats().weekFetches, { "Week 4": 1 });
  assert.equal(oracle.stats().globalFetches, 1);
}));

// ---------------------------------------------------------------------------
// Cache: hit vs TTL-stale, reversible rows
// ---------------------------------------------------------------------------

test("cache hit costs zero outbound fetch; stale entry is re-fetched", async () => {
  const identity = resolveIdentity(book());
  const freshAt = new Date(Date.now() - 1000).toISOString();
  const staleAt = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
  function fakeClient(retrievedAt) {
    return {
      $queryRaw: async () => [{ content: "12.1 The SELECT Statement", sourceUrl: "https://zenodo.org/api/records/19880169/files/01_dbs_sql.pdf/content",
        pageIdentity: { oracle: true, oracleIdentity: require("../src/modules/ai/references/evidence-oracle").identityFingerprint(identity),
          prov: { basis: ORACLE_BASIS.ZENODO_TOC, method: "zenodo_oai_pdf", license: "CC BY 4.0", retrievedAt, sourceUrl: "https://zenodo.org/api/records/19880169/files/01_dbs_sql.pdf/content", pageIdentity: { kind: "toc_index", pageRef: "line:202" } } } }],
      $executeRaw: async () => {},
    };
  }
  let fetches = 0;
  const fetchImpl = async () => { fetches++; return response(JSON.stringify({})); };
  await withEnv({ EVIDENCE_ORACLE_ENABLED: "true" }, async () => {
    const fresh = createEvidenceOracle({ client: fakeClient(freshAt), fetchImpl });
    const hit = await fresh.collect({ book: book(), topic: "SQL SELECT statements", weekRef: "Week 13" });
    assert.equal(hit.fromCache, true);
    assert.equal(hit.records[0].text, "12.1 The SELECT Statement");
    assert.equal(fetches, 0);
    const stale = createEvidenceOracle({ client: fakeClient(staleAt), fetchImpl });
    const miss = await stale.collect({ book: book(), topic: "SQL SELECT statements", weekRef: "Week 13" });
    assert.equal(miss.fromCache, false);
    assert.ok(fetches > 0, "stale cache triggers revalidation");
  });
});

test("cache writes are tagged oracle rows and reversible by DELETE", async () => {
  const statements = [];
  const client = {
    $queryRaw: async () => [{ nextIndex: 7 }],
    $executeRaw: async sql => statements.push(sql.strings.join("?")),
  };
  const record = withOracleProvenance({ basis: ORACLE_BASIS.ZENODO_TOC, sourceId: "b_thin", text: "12.1 The SELECT Statement", locator: "zenodo:19880169#toc[12]" },
    { sourceUrl: "https://zenodo.org/x.pdf", method: "zenodo_oai_pdf", license: "CC BY 4.0", retrievedAt: "2026-11-25T00:00:00.000Z", matchedIdentity: { via: "doi", value: "10.5281/zenodo.19880169" }, pageIdentity: { kind: "toc_index" }, checksum: "abc" });
  await writeCache(client, { bookId: "b_thin", identity: resolveIdentity(book()), records: [record] });
  assert.ok(statements.some(sql => sql.includes(`"pageIdentity"->>'oracle' = 'true'`) && sql.includes("DELETE")), "reversible DELETE present");
  assert.ok(statements.some(sql => sql.includes("INSERT INTO book_chunk") && sql.includes(`"chunkIndex"`)), "ordinary chunk row inserted");
  assert.equal(await readCache({ $queryRaw: async () => [] }, { bookId: "b_thin", identity: resolveIdentity(book()) }).then(rows => rows.length), 0);
});

// ---------------------------------------------------------------------------
// Zero side effects when disabled + criteria byte identity
// ---------------------------------------------------------------------------

test("flag OFF: oracle never invoked, zero fetches, no evidence", () => withEnv({}, async () => {
  assert.equal(isOracleEnabled(), false, "default false (production-inert)");
  assert.equal(DEFAULTS.enabled, false);
  let called = 0;
  const oracle = createEvidenceOracle({ client: { $queryRaw: async () => [], $executeRaw: async () => {} }, fetchImpl: async () => { called++; return response("{}"); } });
  const result = await oracle.collect({ book: book(), topic: "SQL SELECT statements" });
  assert.equal(result.skippedReason, "disabled");
  assert.equal(result.records.length, 0);
  assert.equal(called, 0);
}));

test("§112 judge criteria stay byte-identical (no oracle file edits to the judge)", () => {
  const source = fs.readFileSync(path.join(__dirname, "../src/modules/ai/references/evaluate-topic-evidence.js"), "utf8");
  const fragments = [
    "A candidate is supported when the excerpt explicitly evidences at least one substantive constituent concept",
    "A compound week scope is judged as one unit, but a single source need not cover every listed concept",
    "Broader field adjacency is not concept overlap, and a one- or two-word discipline overlap is not a shared constituent concept.",
    "Researching information systems and computing",
    'z.enum(["supported", "unsupported"])',
    'z.enum(["full_component", "partial_component", "related_only", "none"])',
    "const MIN_QUOTE_LENGTH = 12;",
  ];
  for (const fragment of fragments) assert.ok(source.includes(fragment), `criteria fragment missing: ${fragment.slice(0, 50)}`);
  for (const file of ["evidence-oracle.js", "evidence-bundle.js", "constants.js"]) {
    const text = fs.readFileSync(path.join(__dirname, `../src/modules/ai/references/${file}`), "utf8");
    assert.ok(!text.includes("assessmentRules") && !text.includes("systemPrompt"), `${file} must not own judge criteria`);
  }
});
