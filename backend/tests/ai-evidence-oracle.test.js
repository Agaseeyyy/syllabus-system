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
  TITLE_OVERLAP_THRESHOLD, distinctiveTokens, titleIdentityMatch, identityFingerprint, sanitizeSourceUrl,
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
// §126 D1 — DOI rungs must gate on the external record's TITLE, not only recid.
// ---------------------------------------------------------------------------
const FS_TITLE = "Full-Stack Web Development: A Comprehensive Guide by Mrs. Swathi Kotturu, Dr. V. Veerabhadram, Mrs. Kiranmai Vanaparthi, Dr. A. Manikandan";
const FS_SHORT_TITLE = "Full-Stack Web Development: A Comprehensive Guide";
const DB_TITLE = "Databases and SQL: From 0 to 100";
const RECORD_CLIENT = { $queryRaw: async () => [{ nextIndex: 0 }], $executeRaw: async () => {} };

function zenodoRecord({ id, doi, conceptDoi, title, creators }) {
  return JSON.stringify({ id, doi, conceptdoi: conceptDoi, access_right: "open",
    metadata: { title, creators: creators.map(name => ({ name })), license: { id: "cc-by-4.0" } }, files: [] });
}
const fsRecord = () => zenodoRecord({ id: 17797671, doi: "10.5281/zenodo.17797671",
  conceptDoi: "10.5281/zenodo.17797670", title: FS_TITLE, creators: ["Indo-continental Academic Publishers"] });
const dbRecord = (title = DB_TITLE) => zenodoRecord({ id: 19880169, doi: "10.5281/zenodo.19880169",
  conceptDoi: "10.5281/zenodo.19880168", title, creators: ["Siadati, Saman"] });

test("D1 threshold: ≥0.6 of the shorter title's distinctive tokens separates wrong-book DOI from known-good deposits", () => {
  assert.equal(TITLE_OVERLAP_THRESHOLD, 0.6);
  // PASS 1 — catalog short title is fully contained in the deposit title.
  const fs = titleIdentityMatch(FS_TITLE, FS_SHORT_TITLE, ["Indo-continental Academic Publishers"], ["Swathi Kotturu"]);
  assert.equal(fs.ok, true);
  assert.equal(fs.ratio, 1, "all 6 distinctive catalog tokens overlap");
  assert.equal(fs.shorter, 6);
  // PASS 2 — the book's own deposit (exact title, reordered author name).
  assert.deepEqual([...distinctiveTokens(DB_TITLE)].sort(), ["100", "databas", "sql"]);
  const db = titleIdentityMatch(DB_TITLE, DB_TITLE, ["Siadati, Saman"], ["Saman Siadati"]);
  assert.equal(db.ok, true);
  assert.equal(db.ratio, 1);
  assert.equal(db.authorCorroborated, true);
  // REJECT — valid Full-Stack DOI pair supplied for the Databases book (D1 live case).
  const wrong = titleIdentityMatch(FS_TITLE, DB_TITLE, ["Indo-continental Academic Publishers"], ["Saman Siadati"]);
  assert.equal(wrong.ok, false);
  assert.equal(wrong.reason, "title_mismatch");
  assert.equal(wrong.ratio, 0, "zero shared distinctive tokens");
  // Missing/empty remote title is an explicit reject (anti-fabrication).
  const missing = titleIdentityMatch("", DB_TITLE, [], ["Saman Siadati"]);
  assert.equal(missing.ok, false);
  assert.equal(missing.reason, "remote_title_missing");
});

async function zenodoCollect({ recordJson, title = DB_TITLE, dois = ["https://doi.org/10.5281/zenodo.19880169"] }) {
  return withEnv({ EVIDENCE_ORACLE_ENABLED: "true", EVIDENCE_ORACLE_OPENLIBRARY: "false",
    EVIDENCE_ORACLE_GOOGLE_BOOKS: "false", EVIDENCE_ORACLE_PUBLISHER: "false" }, async () => {
    const oracle = createEvidenceOracle({ client: RECORD_CLIENT, fetchImpl: async () => response(recordJson) });
    const catalogBook = { ...book({ sourceUrls: dois, rawData: { doi: dois[0].split("doi.org/")[1] } }), title };
    return oracle.collect({ book: catalogBook, topic: "SQL SELECT statements", weekRef: "d1-gate" });
  });
}

test("D1 Zenodo rung: cross-title DOI pair is identity_rejected/title_mismatch with 0 lines", async () => {
  const result = await zenodoCollect({ recordJson: fsRecord(),
    dois: ["https://doi.org/10.5281/zenodo.17797670", "https://doi.org/10.5281/zenodo.17797671"] });
  assert.deepEqual(result.attempts.filter(a => a.source === "zenodo"), [{ source: "zenodo", status: "identity_rejected",
    detail: "title_mismatch", titleReason: "title_mismatch", titleRatio: 0 }]);
  assert.equal(result.records.length, 0);
  assert.equal(result.fetches, 1, "record fetched, PDF fetch not spent on a wrong book");
  assert.equal(result.skippedReason, "no_admissible_external_evidence");
});

test("D1 Zenodo rung: both known-good title cases pass the gate; missing remote title is rejected", async () => {
  const shortCatalog = await zenodoCollect({ recordJson: fsRecord(), title: FS_SHORT_TITLE,
    dois: ["https://doi.org/10.5281/zenodo.17797670", "https://doi.org/10.5281/zenodo.17797671"] });
  assert.ok(shortCatalog.attempts.some(a => a.source === "zenodo" && a.status === "no_pdf"),
    "Full-Stack record passes the title gate (no PDF in stub)");

  const ownRecord = await zenodoCollect({ recordJson: dbRecord() });
  assert.ok(ownRecord.attempts.some(a => a.source === "zenodo" && a.status === "no_pdf"),
    "Databases record passes the title gate (no PDF in stub)");

  const noTitle = await zenodoCollect({ recordJson: dbRecord("") });
  assert.deepEqual(noTitle.attempts[0], { source: "zenodo", status: "identity_rejected",
    detail: "title_mismatch", titleReason: "remote_title_missing", titleRatio: 0 });
  assert.equal(noTitle.records.length, 0);
});

const LANDING_DOI = "https://doi.org/10.1000/abc";
function landingHtml({ title = DB_TITLE, author = "Siadati, Saman" } = {}) {
  return `<html><head><meta name="citation_title" content="${title}">` +
    (author ? `<meta name="citation_author" content="${author}">` : "") +
    `<title>${title}</title></head><body>DOI ${LANDING_DOI}</body></html>`;
}
async function landingCollect(html, title = DB_TITLE) {
  return withEnv({ EVIDENCE_ORACLE_ENABLED: "true", EVIDENCE_ORACLE_OPENLIBRARY: "false",
    EVIDENCE_ORACLE_GOOGLE_BOOKS: "false", EVIDENCE_ORACLE_PUBLISHER: "false" }, async () => {
    const oracle = createEvidenceOracle({ client: RECORD_CLIENT, fetchImpl: async () => response(html) });
    const catalogBook = { ...book({ sourceUrls: [LANDING_DOI], rawData: { doi: "10.1000/abc" } }), title };
    return oracle.collect({ book: catalogBook, topic: "SQL SELECT statements", weekRef: "d1-landing" });
  });
}

test("D1 fetchDoiLanding: wrong landing title rejected, matching title passes, missing title rejected", async () => {
  const wrong = await landingCollect(landingHtml({ title: FS_TITLE, author: "Indo-continental Academic Publishers" }));
  assert.deepEqual(wrong.attempts[0], { source: "doi_landing", status: "identity_rejected",
    detail: "title_mismatch", titleReason: "title_mismatch", titleRatio: 0 });
  assert.equal(wrong.records.length, 0);

  const pass = await landingCollect(landingHtml());
  assert.ok(pass.attempts.some(a => a.source === "doi_landing" && a.status === "no_pdf"),
    "matching landing title passes the gate (no PDF link in stub)");

  const noTitle = await landingCollect(`<html><body>DOI ${LANDING_DOI}</body></html>`);
  assert.deepEqual(noTitle.attempts[0], { source: "doi_landing", status: "identity_rejected",
    detail: "title_mismatch", titleReason: "remote_title_missing", titleRatio: 0 });
  assert.equal(noTitle.records.length, 0);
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

test("D2: budget exhaustion is recorded before a disabled next rung (per-week and global)", () => withEnv({
  EVIDENCE_ORACLE_ENABLED: "true", EVIDENCE_ORACLE_ZENODO: "false",
  EVIDENCE_ORACLE_GOOGLE_BOOKS: "false", EVIDENCE_ORACLE_PUBLISHER: "false",
  EVIDENCE_ORACLE_FETCHES_PER_WEEK: "1", EVIDENCE_ORACLE_GLOBAL_FETCH_BUDGET: "99",
}, async () => {
  const isbnBook = book({ sourceUrls: [], rawData: {}, isbn13: "9781119149224" });
  const fetchImpl = async () => response(JSON.stringify({ hits: { hits: [] } }));
  // (a) per-week exhausted after Open Library; google_books is the disabled next rung.
  const perWeek = createEvidenceOracle({ client: RECORD_CLIENT, fetchImpl });
  const a = await perWeek.collect({ book: isbnBook, topic: "SQL SELECT statements", weekRef: "d2-per-week" });
  assert.equal(a.skippedReason, "per_week_fetch_budget");
  assert.ok(a.attempts.some(attempt => attempt.source === "zenodo" && attempt.status === "disabled"),
    "zenodo was disabled before the budget ran out");
  assert.ok(a.attempts.some(attempt => attempt.source === "google_books" && attempt.status === "budget" && attempt.reason === "per_week_fetch_budget"),
    "disabled next rung records the budget reason, not `disabled`");
  assert.equal(a.attempts.some(attempt => attempt.source === "google_books" && attempt.status === "disabled"), false);
  // (b) same, with the global cap exhausted first (override to 1 for this oracle).
  const globalOracle = createEvidenceOracle({ client: RECORD_CLIENT, fetchImpl,
    env: { ...process.env, EVIDENCE_ORACLE_GLOBAL_FETCH_BUDGET: "1" } });
  await globalOracle.collect({ book: isbnBook, topic: "SQL SELECT statements", weekRef: "d2-warmup" });
  const b = await globalOracle.collect({ book: isbnBook, topic: "SQL SELECT statements", weekRef: "d2-global" });
  assert.equal(b.skippedReason, "global_fetch_budget");
  assert.ok(b.attempts.some(attempt => attempt.source === "zenodo" && attempt.status === "budget" && attempt.reason === "global_fetch_budget"));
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

// ---------------------------------------------------------------------------
// §129 — D1 key hygiene + D2 reasoned Google identity rejection.
// FAKE_KEY is synthetic test material; no real credential is used or printed.
// ---------------------------------------------------------------------------
const FAKE_KEY = "AIza" + "TESTTESTTESTTEST";
const GOOGLE_ENV = {
  EVIDENCE_ORACLE_ENABLED: "true", EVIDENCE_ORACLE_ZENODO: "false",
  EVIDENCE_ORACLE_OPENLIBRARY: "false", EVIDENCE_ORACLE_PUBLISHER: "false",
  EVIDENCE_ORACLE_GOOGLE_BOOKS: "true", GOOGLE_BOOKS_API_KEY: FAKE_KEY,
};
const SNIPPET = "PHP and MySQL with Jon Duckett covers database queries and SQL statements";
const googleBook = () => book({ sourceUrls: [], rawData: {}, isbn13: "9781119149224" });
const googleVolume = (id = "v1", identifier = "9781119149224") => ({
  id, searchInfo: { textSnippet: SNIPPET },
  volumeInfo: { industryIdentifiers: [{ identifier }], title: "PHP & MySQL", authors: ["Jon Duckett"] },
});
function recordingClient() {
  const executed = [];
  const queried = [];
  return {
    executed, queried,
    $queryRaw: async sql => {
      const text = sql.strings.join("?");
      queried.push(text);
      return text.includes(`MAX("chunkIndex")`) ? [{ nextIndex: 0 }] : [];
    },
    $executeRaw: async sql => executed.push(`${sql.strings.join("?")}|${JSON.stringify(sql.values ?? [])}`),
  };
}

test("sanitizeSourceUrl: every credential param removed (repeats, encoded names); benign params intact", () => {
  const base = "https://www.googleapis.com/books/v1/volumes";
  for (const name of ["key", "api_key", "apikey", "token", "access_token"]) {
    const clean = sanitizeSourceUrl(`${base}?q=sql&${name}=SECRET&limit=3`);
    assert.equal(clean, `${base}?q=sql&limit=3`, `${name} must be stripped`);
    assert.equal(clean.includes("SECRET"), false);
  }
  assert.equal(sanitizeSourceUrl(`${base}?key=A&q=x&key=B&token=C&page=2`), `${base}?q=x&page=2`);
  assert.equal(sanitizeSourceUrl(`${base}?k%65y=SECRET&Q=a%20b&nested=%26`), `${base}?Q=a%20b&nested=%26`);
  assert.equal(sanitizeSourceUrl(`${base}?KEY=SECRET&Access_Token=X`), base);
  assert.equal(sanitizeSourceUrl(`${base}?key=only`), base);
  assert.equal(sanitizeSourceUrl(`${base}#frag`), `${base}#frag`);
  assert.equal(sanitizeSourceUrl(null), null);
});

test("D1 Google rung: keyed URL only reaches ctx.get; provenance + book_chunk write are key-free", async () => {
  const fetched = [];
  const client = recordingClient();
  const oracle = createEvidenceOracle({ client, env: GOOGLE_ENV,
    fetchImpl: async url => { fetched.push(url); return response(JSON.stringify({ items: [googleVolume()] })); } });
  const result = await oracle.collect({ book: googleBook(), topic: "database queries and SQL statements", weekRef: "hygiene" });
  assert.equal(result.records.length, 1);
  assert.equal(fetched.length, 1);
  assert.equal(fetched[0].includes("key="), true, "the outbound call is the ONLY keyed boundary");
  const prov = result.records[0].provenance;
  assert.equal(prov.sourceUrl.includes("key="), false);
  assert.equal(prov.sourceUrl.includes("AIza"), false);
  assert.ok(prov.sourceUrl.includes("googleapis.com/books/v1/volumes?q=isbn%3A9781119149224"));
  assert.ok(client.executed.some(sql => sql.includes("INSERT INTO book_chunk")), "a chunk row write was recorded");
  const persisted = JSON.stringify({ attempts: result.attempts, records: result.records, prov,
    executed: client.executed, queried: client.queried });
  assert.equal(persisted.includes("AIza"), false, "no key token in any persisted payload or event");
  assert.equal(persisted.includes("key="), false, "no key= in any persisted payload or event");
});

test("D1 error path: a transport error quoting the keyed URL is redacted in attempts", async () => {
  const oracle = createEvidenceOracle({ client: recordingClient(), env: GOOGLE_ENV,
    fetchImpl: async () => { throw new Error(`HTTP 429 for https://www.googleapis.com/books/v1/volumes?q=isbn&key=${FAKE_KEY}`); } });
  const result = await oracle.collect({ book: googleBook(), topic: "database queries and SQL statements" });
  const attempt = result.attempts.find(entry => entry.source === "google_books");
  assert.equal(attempt.status, "quota_unavailable");
  assert.equal(attempt.detail.includes("AIza"), false);
  assert.equal(attempt.detail.includes("key=AIza"), false, "credential value is masked");
  assert.ok(attempt.detail.includes("key=<REDACTED>"), "masked key= form retained for readability");
  assert.equal(JSON.stringify(result).includes("AIza"), false);
});

test("D1 cache read: a legacy keyed sourceUrl is sanitized before it reaches records", async () => {
  const identity = resolveIdentity(googleBook());
  const keyed = `https://www.googleapis.com/books/v1/volumes?q=isbn&key=${FAKE_KEY}`;
  const pi = { oracle: true, oracleIdentity: identityFingerprint(identity),
    prov: { basis: ORACLE_BASIS.GOOGLE_SNIPPET, method: "google_volumes",
      retrievedAt: new Date(Date.now() - 1000).toISOString(), sourceUrl: keyed,
      pageIdentity: { kind: "product_snippet", pageRef: null } } };
  const client = { $queryRaw: async () => [{ content: SNIPPET, sourceUrl: keyed, pageIdentity: pi }], $executeRaw: async () => {} };
  const oracle = createEvidenceOracle({ client, env: GOOGLE_ENV,
    fetchImpl: async () => { throw new Error("cache hit must not fetch"); } });
  const result = await oracle.collect({ book: googleBook(), topic: "database queries and SQL statements" });
  assert.equal(result.fromCache, true);
  assert.equal(result.records[0].provenance.sourceUrl.includes("key="), false);
  assert.equal(JSON.stringify(result).includes("AIza"), false);
});

async function googleRun(items, env = GOOGLE_ENV) {
  const oracle = createEvidenceOracle({ client: recordingClient(), env,
    fetchImpl: async () => response(JSON.stringify(items.length ? { items } : {})) });
  return oracle.collect({ book: googleBook(), topic: "database queries and SQL statements", weekRef: "d2-google" });
}

test("D2 Google reason matrix: isbn_mismatch / no_volume / no_admissible_volumes / ok", async () => {
  const wrongIsbn = await googleRun([googleVolume("wrong", "9780000000000")]);
  assert.deepEqual(wrongIsbn.attempts.find(entry => entry.source === "google_books"),
    { source: "google_books", status: "identity_rejected", detail: "isbn_mismatch",
      reasons: ["isbn_mismatch"], rejected: 1, volumes: 1 });
  assert.equal(wrongIsbn.records.length, 0);

  const withoutIds = { id: "none", searchInfo: { textSnippet: SNIPPET }, volumeInfo: { title: "Some Other Book" } };
  const noIds = await googleRun([withoutIds]);
  assert.deepEqual(noIds.attempts.find(entry => entry.source === "google_books"),
    { source: "google_books", status: "identity_rejected", detail: "no_volume",
      reasons: ["no_volume"], rejected: 1, volumes: 1 });

  const empty = await googleRun([]);
  assert.deepEqual(empty.attempts.find(entry => entry.source === "google_books"),
    { source: "google_books", status: "no_admissible_volumes", lines: 0, volumes: 0 });
  assert.equal(empty.records.length, 0);

  const pass = await googleRun([googleVolume("good", "9781119149224")]);
  assert.deepEqual(pass.attempts.find(entry => entry.source === "google_books"),
    { source: "google_books", status: "ok", lines: 1, volumes: 1 });
  assert.equal(pass.records.length, 1);
});

test("D2 title+author volume mismatch is identity_rejected/title_mismatch", async () => {
  const oracle = createEvidenceOracle({ client: recordingClient(), env: GOOGLE_ENV,
    fetchImpl: async () => response(JSON.stringify({ items: [googleVolume()] })) });
  const result = await oracle.collect({ book: book({ sourceUrls: [], rawData: {} }),
    topic: "database queries and SQL statements", weekRef: "d2-title" });
  const attempt = result.attempts.find(entry => entry.source === "google_books");
  assert.equal(attempt.status, "identity_rejected");
  assert.equal(attempt.detail, "title_mismatch");
  assert.equal(result.records.length, 0);
});
