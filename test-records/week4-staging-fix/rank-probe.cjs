"use strict";
// READ-ONLY: replicate planner bundleFor/rankBundles for Week 4's exact live
// compound query at relaxed depth 20/32/40. Shows whether surfacing the book
// in the pool is enough for it to enter K=5. No writes, no judge calls.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const path = require("node:path");
const B = path.resolve(__dirname, "../../backend");
const { prisma } = require(path.join(B, "src/shared/lib/db"));
const { discoverCandidates } = require(path.join(B, "src/modules/book-lookup/lib/catalog-evidence"));
const { findBooksByVectorSimilarity } = require(path.join(B, "src/modules/book-lookup/embedding.repository"));
const { CATALOG_SOURCE_TAGS, KOHA_TAG } = require(path.join(B, "src/modules/ai/references/constants"));

const BOOK_ID = "cmtyr3mfv01bx0g8kat1zmoo7";
const P = JSON.parse(fs.readFileSync(path.join(__dirname, "probe.json"), "utf8"));
let phrase = P.liveCompoundPhrase;
const baseContext = [P.courseSubject.title, P.courseSubject.code].filter(Boolean).join(". ");
const contextQuery = `${baseContext}. ${phrase}`;
const FUNCTION_WORDS = new Set(["a", "an", "the", "and", "or", "of", "in", "on", "for", "to", "as", "at", "by", "with", "from", "into", "per", "via", "its", "their", "using", "use", "based"]);
const normalizeText = v => String(v ?? "").toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();
const stem = word => { const base = String(word).replace(/'s$/, ""); const m = base.match(/(?:s|x|z|ch|sh)es$/); const s = m ? base.slice(0, -2) : base.replace(/(?:ing|ed|s)$/, ""); return s.length >= 4 ? s : base; };
const contentTokens = p => [...new Set(normalizeText(p).split(/[^\p{L}\p{N}]+/u).filter(t => t.length >= 3 && !FUNCTION_WORDS.has(t)))];
const mentionsComponent = (e, p) => { const toks = new Set(normalizeText(e).split(/[^\p{L}\p{N}]+/u).map(stem)); const need = contentTokens(p); return !need.length || need.some(t => toks.has(stem(t))); };
const containsPhrase = (h, p) => ` ${normalizeText(h).replace(/[^\p{L}\p{N}]+/gu, " ")} `.includes(` ${normalizeText(p).replace(/[^\p{L}\p{N}]+/gu, " ")} `);
const BASIS_RANK = { identified_page: 3, catalog_contents: 2, catalog_description: 2, catalog_title: 1 };
const contextTokens = contentTokens(P.courseSubject.title);

const bundle = book => {
  const records = [];
  const toc = Array.isArray(book.rawData?.tableOfContents) ? book.rawData.tableOfContents : [];
  const sorted = toc.map((entry, i) => ({ entry, i })).sort((a, b) =>
    Number(containsPhrase(b.entry, phrase)) - Number(containsPhrase(a.entry, phrase)) ||
    Number(mentionsComponent(b.entry, phrase)) - Number(mentionsComponent(a.entry, phrase)));
  for (const { entry, i } of sorted.slice(0, 12)) if (String(entry).length >= 6) records.push({ basis: "catalog_contents", text: entry, locator: `tableOfContents[${i}]` });
  const description = String(book.description ?? "").trim();
  const starts = Array.from({ length: Math.ceil(description.length / 1600) }, (_, i) => i * 1600)
    .sort((a, b) => Number(mentionsComponent(description.slice(b, b + 1600), phrase)) - Number(mentionsComponent(description.slice(a, a + 1600), phrase)));
  for (const start of starts.slice(0, 2)) records.push({ basis: "catalog_description", text: description.slice(start, start + 1600) });
  records.sort((a, b) => Number(containsPhrase(b.text, phrase)) - Number(containsPhrase(a.text, phrase)) || (BASIS_RANK[b.basis] ?? 0) - (BASIS_RANK[a.basis] ?? 0));
  const admitted = records.filter(r => mentionsComponent(r.text, phrase));
  if (!admitted.length) return null;
  const tokens = new Set(contentTokens([book.title, book.subtitle, book.description, ...admitted.map(r => r.text)].filter(Boolean).join(" ")).map(stem));
  const contextMatches = contextTokens.filter(t => tokens.has(stem(t))).length;
  const score = Number(containsPhrase(admitted[0].text, phrase)) * 2 + contextMatches / Math.max(1, contextTokens.length);
  return { score, best: admitted[0].text.slice(0, 90), basis: admitted[0].basis, contextMatches };
};

(async () => {
  const out = [];
  const cases = [
    { label: "compound", query: P.liveCompoundPhrase, depths: [20, 32, 40] },
    ...P.week4.topics.map(t => ({ label: t.text, query: t.text, depths: [20] })),
    { label: "Express.js", query: "Express.js", depths: [20] },
  ];
  for (const c of cases) {
    phrase = c.query;
    const context = `${baseContext}. ${c.query}`;
    for (const depth of c.depths) {
      const result = await discoverCandidates(c.query, { contextQuery: context, sourceTags: CATALOG_SOURCE_TAGS, excludeBookIds: [],
        limitPerPool: depth, chunkLimit: 3, vectorSearch: (q, o) => findBooksByVectorSimilarity(q, { ...o, minSimilarity: 0.18 }) });
      const pool = (result.candidates ?? []).filter(b => b.id && CATALOG_SOURCE_TAGS.some(tag => b.sourceTags?.includes(tag)));
      const ranked = pool.map(b => ({ b, m: bundle(b) })).filter(x => x.m).map(x => ({
        id: x.b.id, title: x.b.title, campus: Boolean(x.b.sourceTags?.includes(KOHA_TAG)), source: x.b.sourceTags?.[0],
        score: x.m.score, best: x.m.best, basis: x.m.basis })).sort((a, b) => Number(b.campus) - Number(a.campus) || b.score - a.score);
      const target = ranked.find(x => x.id === BOOK_ID);
      const entry = { label: c.label, query: c.query, depth, poolSize: pool.length, rankable: ranked.length,
        targetRank: target ? ranked.indexOf(target) + 1 : null, target: target ?? null, top8: ranked.slice(0, 8) };
      out.push(entry);
      console.log(`${c.label} depth=${depth} pool=${pool.length} rankable=${ranked.length} targetRank=${entry.targetRank} targetScore=${target?.score}`);
      console.log("  top5:", JSON.stringify(entry.top8.slice(0, 5).map(x => `${x.title} campus=${x.campus} score=${x.score}`)));
      if (target) console.log("  target:", JSON.stringify(target));
    }
  }
  // Merge the 5 constituent-line discovery pools (the candidate fix) and
  // rank through the UNCHANGED bundle/score/campus path, still using the full
  // compound component phrase for evidence and the judge.
  {
    phrase = P.liveCompoundPhrase;
    const units = P.liveCompoundPhrase.split("; ").map(s => s.trim()).filter(Boolean);
    const byId = new Map();
    for (const unit of units) {
      const result = await discoverCandidates(unit, { contextQuery: `${baseContext}. ${unit}`, sourceTags: CATALOG_SOURCE_TAGS,
        excludeBookIds: [], limitPerPool: 20, chunkLimit: 3,
        vectorSearch: (q, o) => findBooksByVectorSimilarity(q, { ...o, minSimilarity: 0.18 }) });
      for (const book of result.candidates ?? []) if (!byId.has(book.id)) byId.set(book.id, book);
    }
    const ranked = [...byId.values()].filter(b => b.id && CATALOG_SOURCE_TAGS.some(tag => b.sourceTags?.includes(tag)))
      .map(b => ({ b, m: bundle(b) })).filter(x => x.m).map(x => ({ id: x.b.id, title: x.b.title,
        campus: Boolean(x.b.sourceTags?.includes(KOHA_TAG)), score: x.m.score, best: x.m.best }))
      .sort((a, b) => b.score - a.score || Number(b.campus) - Number(a.campus));
    const target = ranked.find(x => x.id === BOOK_ID);
    const merged = { units, poolSize: byId.size, rankable: ranked.length,
      targetRank: target ? ranked.indexOf(target) + 1 : null, target: target ?? null, top10: ranked.slice(0, 10) };
    out.push(merged);
    console.log(`MERGED-CONSTITUENT pool=${merged.poolSize} rankable=${merged.rankable} targetRank=${merged.targetRank}`);
    console.log("  top10:", JSON.stringify(merged.top10.map(x => `${x.title} campus=${x.campus} score=${x.score}`)));
    if (target) console.log("  target:", JSON.stringify(target));
  }
  fs.writeFileSync(path.join(__dirname, "rank-probe.json"), JSON.stringify({ contextTokens, out }, null, 2));
})().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
