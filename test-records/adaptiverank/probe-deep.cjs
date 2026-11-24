"use strict";
// READ-ONLY deep probe: does a deeper/lower-floor vector pass surface judgeable
// candidates the §66 week-gap pass (limitPerPool=5) never reached?
const fs = require("node:fs");
const path = require("node:path");
const ROOT = __dirname;
const BACKEND = path.resolve(ROOT, "../../backend");
const { prisma } = require(path.join(BACKEND, "src/shared/lib/db"));
const { discoverCandidates } = require(path.join(BACKEND, "src/modules/book-lookup/lib/catalog-evidence"));
const { findBooksByVectorSimilarity } = require(path.join(BACKEND, "src/modules/book-lookup/embedding.repository"));
const { CATALOG_SOURCE_TAGS } = require(path.join(BACKEND, "src/modules/ai/references/constants"));
const p0 = require(path.join(ROOT, "probe.json"));

(async () => {
  const out = [];
  for (const row of p0.results) {
    const entry = { rowIndex: row.rowIndex, week: row.week, phrase: row.phrase, variants: {} };
    for (const [label, floor, limit] of [["current", 0.25, 5], ["deep025", 0.25, 20], ["deep010", 0.10, 20], ["deep005", 0.05, 30]]) {
      const vectorSearch = (vec, opts) => findBooksByVectorSimilarity(vec, { ...opts, minSimilarity: floor });
      const result = await discoverCandidates(row.phrase, { contextQuery: row.contextQuery, sourceTags: CATALOG_SOURCE_TAGS,
        excludeBookIds: [], limitPerPool: limit, chunkLimit: 3, vectorSearch });
      const cands = result.candidates.map(book => ({ id: book.id, title: book.title, source: book.sourceTags?.[0] ?? null,
        similarity: book.similarity ?? null, paths: Object.keys(book.paths ?? {}),
        judgeable: (p0.results.find(r => r.rowIndex === row.rowIndex).floors[0.25].candidates.find(c => c.id === book.id)?.judgeable) ?? null }));
      // Re-evaluate judgeability locally for candidates not in the shallow set.
      const FUNCTION_WORDS = new Set(["a", "an", "the", "and", "or", "of", "in", "on", "for", "to", "as", "at", "by", "with", "from", "into", "per", "via", "its", "their", "using", "use", "based"]);
      const norm = v => String(v ?? "").toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();
      const stem = w => { const b = String(w).replace(/'s$/, ""); const e = b.match(/(?:s|x|z|ch|sh)es$/); const s = e ? b.slice(0, -2) : b.replace(/(?:ing|ed|s)$/, ""); return s.length >= 4 ? s : b; };
      const tokens = phrase => [...new Set(norm(phrase).split(/[^\p{L}\p{N}]+/u).filter(t => t.length >= 3 && !FUNCTION_WORDS.has(t)))];
      const mentions = (ev, phrase) => { const ts = new Set(norm(ev).split(/[^\p{L}\p{N}]+/u).map(stem)); return tokens(phrase).some(t => ts.has(stem(t))); };
      const phraseHit = (hay, phrase) => ` ${norm(hay).replace(/[^\p{L}\p{N}]+/gu, " ")} `.includes(` ${norm(phrase).replace(/[^\p{L}\p{N}]+/gu, " ")} `);
      const subtopicPhrases = row.subtopicPhrases ?? [];
      for (const book of result.candidates) {
        const title = String(book.title ?? "");
        const titleHit = phraseHit(title, row.phrase) || (subtopicPhrases.some(u => tokens(u).filter(t => new Set(tokens(title).map(stem)).has(stem(t))).length >= 2));
        const toc = Array.isArray(book.rawData?.tableOfContents) ? book.rawData.tableOfContents : [];
        const ev = (title && titleHit ? 1 : 0) + (toc.some(t => mentions(t, row.phrase)) ? 1 : 0) + (mentions(String(book.description ?? ""), row.phrase) ? 1 : 0);
        const c = cands.find(x => x.id === book.id);
        if (c) c.judgeable = ev > 0;
        if (c) c.evidenceCount = ev;
      }
      entry.variants[label] = { floor, limit, status: result.status, metrics: result.metrics,
        candidateCount: cands.length, judgeableCount: cands.filter(c => c.judgeable).length,
        below025: cands.filter(c => c.similarity != null && c.similarity < 0.25).length,
        candidates: cands.sort((a, b) => b.judgeable - a.judgeable || (b.similarity ?? 0) - (a.similarity ?? 0)) };
      console.log(`row ${row.rowIndex} ${row.week} ${label} (floor ${floor}, limit ${limit}): ${entry.variants[label].candidateCount} cands, ${entry.variants[label].judgeableCount} judgeable, ${entry.variants[label].below025} below 0.25`);
    }
    const shallowIds = new Set(entry.variants.current.candidates.map(c => c.id));
    const deepJudgeable = entry.variants.deep010.candidates.filter(c => c.judgeable && !shallowIds.has(c.id));
    entry.newJudgeableBelowShallow = deepJudgeable;
    console.log(`  NEW judgeable below shallow cap: ${deepJudgeable.length}`, deepJudgeable.slice(0, 8).map(c => `${c.title} (${c.similarity}, ${c.source}, ev${c.evidenceCount})`).join(" | "));
    out.push(entry);
  }
  fs.writeFileSync(path.join(ROOT, "probe-deep.json"), JSON.stringify({ generatedAt: new Date().toISOString(), results: out }, null, 2));
  console.log("\nWrote probe-deep.json");
})().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
