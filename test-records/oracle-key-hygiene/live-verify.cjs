"use strict";

// §129 — live direct-module Google rung verification on the local clone DB.
// Real network for the first call; injected throwing fetch for the cache hit.
// NEVER prints a key: every artifact and console line goes through redact().
require("dotenv").config({
  path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env",
  quiet: true,
});
const fs = require("node:fs");
const path = require("node:path");
const { prisma, Prisma } = require("../../backend/src/shared/lib/db");
const {
  ORACLE_ENV_KEYS, isThinRecord, resolveIdentity, createEvidenceOracle,
} = require("../../backend/src/modules/ai/references/evidence-oracle");

const ROOT = __dirname;
const BOOK_ID = "cmtsgcrwr005lcz8kyyxcgti4"; // Duckett, PHP & MySQL, 9781119149224
const TOPIC = "PHP MySQL database queries";
const KEY = process.env.GOOGLE_BOOKS_API_KEY || "";
const MASK = "AIza<MASKED>";

function redact(value) {
  if (typeof value === "string") {
    return (KEY ? value.split(KEY).join(MASK) : value)
      .replace(/([?&](?:key|api_key|apikey|token|access_token)=)[^&#\s"']+/gi, "$1<TOKEN>")
      .replace(/\bAIza[A-Za-z0-9_-]{8,}\b/g, MASK);
  }
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [
      /^(GOOGLE_BOOKS_API_KEY|DATABASE_URL|PASSWORD|SECRET|API_KEY|COOKIE|AUTHORIZATION)$/i.test(k) ? "<MASKED>" : k,
      redact(v),
    ]));
  }
  return value;
}
const save = (name, value) => fs.writeFileSync(path.join(ROOT, name), JSON.stringify(redact(value), null, 2) + "\n");
const LOG = [];
const SAY = message => { const safe = redact(message); LOG.push(safe); console.log(safe); };

function envForGoogle() {
  const env = { ...process.env };
  for (const name of ORACLE_ENV_KEYS) delete env[name];
  env.EVIDENCE_ORACLE_ENABLED = "true";
  env.EVIDENCE_ORACLE_GOOGLE_BOOKS = "true";
  env.EVIDENCE_ORACLE_ZENODO = "false";
  env.EVIDENCE_ORACLE_OPENLIBRARY = "false";
  env.EVIDENCE_ORACLE_PUBLISHER = "false";
  env.GOOGLE_BOOKS_API_KEY = KEY;
  return env;
}
const cacheRows = () => prisma.$queryRaw`
  SELECT "chunkIndex", "sourceUrl", "pageIdentity" FROM book_chunk
  WHERE "bookId" = ${BOOK_ID} AND "pageIdentity"->>'oracle' = 'true' ORDER BY "chunkIndex"`;
const clearCache = () => prisma.$executeRaw`
  DELETE FROM book_chunk WHERE "bookId" = ${BOOK_ID} AND "pageIdentity"->>'oracle' = 'true'`;
const globalCacheCount = async () => {
  const rows = await prisma.$queryRaw`
    SELECT count(*)::bigint AS n FROM book_chunk WHERE "pageIdentity"->>'oracle' = 'true'`;
  return Number(rows[0].n);
};

(async () => {
  const report = { generatedAt: new Date().toISOString(), bookId: BOOK_ID,
    key: { present: !!KEY, len: KEY.length, prefix: KEY.startsWith("AIza") ? MASK : "<non-AIza masked>" },
    checks: {} };
  const book = await prisma.book.findUnique({ where: { id: BOOK_ID }, include: { authors: true } });
  if (!book) throw new Error(`book ${BOOK_ID} not found in the local clone DB`);
  const thin = { ...book, rawData: { ...(book.rawData || {}), tableOfContents: [] } };
  report.checks.book = { title: book.title, isbn13: book.isbn13,
    identity: resolveIdentity(thin), thin: isThinRecord(thin, []) };
  SAY(`book: id=${BOOK_ID} isbn13=${book.isbn13} thin=${isThinRecord(thin, [])}`);

  await clearCache();
  const env = envForGoogle();
  const first = await createEvidenceOracle({ client: prisma, env })
    .collect({ book: thin, topic: TOPIC, weekRef: "key-hygiene-first", weekKey: "g3_key_hygiene_first", chunks: [] });
  const rows = await cacheRows();
  report.checks.first = { fromCache: first.fromCache, fetches: first.fetches, skippedReason: first.skippedReason,
    attempts: first.attempts, lines: first.records.map(r => ({ text: r.text, locator: r.locator, provenance: r.provenance })),
    cacheRows: rows };
  const provUrl = first.records[0]?.provenance?.sourceUrl ?? "";
  const rowUrls = rows.map(r => r.sourceUrl ?? "");
  const allText = JSON.stringify({ attempts: first.attempts, lines: report.checks.first.lines, rows });
  report.checks.firstAssertions = {
    linesExtracted: first.records.length > 0,
    outboundFetchUsedKey: env.GOOGLE_BOOKS_API_KEY.length > 0 && first.fetches > 0,
    provenanceHasKeyParam: /[?&](?:key|api_key|apikey|token|access_token)=/i.test(provUrl),
    provenanceHasKeyToken: /AIza/.test(provUrl),
    anyPersistedKeyToken: allText.includes("AIza"),
    anyPersistedKeyParam: /[?&](?:key|api_key|apikey|token|access_token)=/i.test(allText),
    cacheRowCount: rows.length,
  };
  SAY(`first: fromCache=${first.fromCache} fetches=${first.fetches} lines=${first.records.length} rows=${rows.length}`);
  SAY(`persisted sourceUrl: ${redact(provUrl).slice(0, 160)}`);
  SAY(`key-free persisted: ${!report.checks.firstAssertions.provenanceHasKeyParam && !report.checks.firstAssertions.anyPersistedKeyToken}`);

  let repeatFetchCalls = 0;
  const second = await createEvidenceOracle({ client: prisma, env,
    fetchImpl: async () => { repeatFetchCalls++; throw new Error("FETCH_ON_CACHE_HIT"); },
  }).collect({ book: thin, topic: TOPIC, weekRef: "key-hygiene-repeat", weekKey: "g3_key_hygiene_repeat", chunks: [] });
  report.checks.repeat = { fromCache: second.fromCache, fetches: second.fetches,
    attempts: second.attempts, lines: second.records.map(r => r.text), fetchImplCalls: repeatFetchCalls,
    identicalLineText: JSON.stringify(second.records.map(r => r.text)) === JSON.stringify(first.records.map(r => r.text)) };
  SAY(`repeat: fromCache=${second.fromCache} fetches=${second.fetches} fetchImplCalls=${repeatFetchCalls}`);

  const deleted = await clearCache();
  report.cleanup = { deletedRows: Number(deleted), globalOracleRowsAfter: await globalCacheCount() };
  SAY(`cleanup: deleted=${report.cleanup.deletedRows} globalOracleRows=${report.cleanup.globalOracleRowsAfter}`);
  save("live-verify.json", report);
  fs.writeFileSync(path.join(ROOT, "live-verify.log"), LOG.join("\n") + "\n");
  const a = report.checks.firstAssertions;
  const ok = a.linesExtracted && a.cacheRowCount > 0 && !a.provenanceHasKeyParam && !a.provenanceHasKeyToken
    && !a.anyPersistedKeyToken && !a.anyPersistedKeyParam
    && report.checks.repeat.fromCache && report.checks.repeat.fetchImplCalls === 0
    && report.cleanup.globalOracleRowsAfter === 0;
  console.log(`VERDICT ${ok ? "PASS" : "FAIL"}`);
  if (!ok) process.exitCode = 1;
})().catch(error => {
  SAY(`FATAL ${String(error?.stack ?? error)}`);
  fs.writeFileSync(path.join(ROOT, "live-verify.log"), LOG.join("\n") + "\n");
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
