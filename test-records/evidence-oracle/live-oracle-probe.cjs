"use strict";
// LIVE receipt for the oracle module only (no pipeline run): real Zenodo OA
// fetch, real pdftotext, real provenance-tagged book_chunk cache write.
// Usage: node live-oracle-probe.cjs "<topic>" [BOOK_ID]
require("dotenv").config({ path: require("node:path").join(__dirname, "../../backend/.env") });
const fs = require("node:fs");
const path = require("node:path");
const { prisma } = require("../../backend/src/shared/lib/db");
const { createEvidenceOracle, resolveIdentity } = require("../../backend/src/modules/ai/references/evidence-oracle");

const topic = process.argv[2] ?? "SQL SELECT statements and window functions";
const bookId = process.argv[3] ?? "cmusresms00axis8k8t26ijdd";
(async () => {
  const book = await prisma.book.findUnique({ where: { id: bookId }, include: { authors: true } });
  if (!book) throw new Error(`book ${bookId} missing`);
  const identity = resolveIdentity(book);
  const oracle = createEvidenceOracle({ client: prisma });
  const result = await oracle.collect({ book, topic, weekRef: "Week 15-16", weekKey: "live-probe" });
  const receipt = {
    probedAt: new Date().toISOString(), topic, book: { id: book.id, title: book.title, descriptionChars: String(book.description ?? "").length,
      tocEntries: Array.isArray(book.rawData?.tableOfContents) ? book.rawData.tableOfContents.length : 0,
      sourceUrls: book.sourceUrls },
    identity, attempts: result.attempts, sources: result.sources, fromCache: result.fromCache,
    lines: result.records.map(record => ({ basis: record.basis, text: record.text, locator: record.locator, provenance: record.provenance })),
    skippedReason: result.skippedReason, stats: oracle.stats(),
  };
  fs.writeFileSync(path.join(__dirname, `live-probe-${Date.now()}.json`), JSON.stringify(receipt, null, 2));
  console.log(JSON.stringify({ identity, attempts: result.attempts, lines: result.records.map(r => r.text), fromCache: result.fromCache, stats: oracle.stats() }, null, 2));
})().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
