"use strict";
// READ-ONLY trace probe for the §118 Week-4 candidate-staging defect.
// Mirrors test-records/adaptiverank/{probe,direct-live}.cjs and
// test-records/evidence-enrichment-fix/direct-probe.cjs. No writes, no applies,
// no judge calls; the source draft is SELECT-only and the four owner drafts are
// never modified. Dumps discovery rank/path/similarity for the enriched record
// under Week 4's compound query at §66 depth 5 and §113 depth 20, plus simple
// constituent queries.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const path = require("node:path");
const B = path.resolve(__dirname, "../../backend");
const { prisma } = require(path.join(B, "src/shared/lib/db"));
const { buildTopicRequirements } = require(path.join(B, "src/modules/ai/references/plan-topics"));
const { discoverCandidates } = require(path.join(B, "src/modules/book-lookup/lib/catalog-evidence"));
const { findBooksByVectorSimilarity } = require(path.join(B, "src/modules/book-lookup/embedding.repository"));
const { CATALOG_SOURCE_TAGS } = require(path.join(B, "src/modules/ai/references/constants"));

const SOURCE = "cmwv2rcwh0002ucsek6y6vzdl";
const BOOK_ID = "cmtyr3mfv01bx0g8kat1zmoo7";
const clean = v => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

const FUNCTION_WORDS = new Set(["a", "an", "the", "and", "or", "of", "in", "on", "for", "to", "as", "at", "by", "with", "from", "into", "per", "via", "its", "their", "using", "use", "based"]);
const normalizeText = v => String(v ?? "").toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();
const stem = word => { const base = String(word).replace(/'s$/, ""); const pluralEs = base.match(/(?:s|x|z|ch|sh)es$/); const stripped = pluralEs ? base.slice(0, -2) : base.replace(/(?:ing|ed|s)$/, ""); return stripped.length >= 4 ? stripped : base; };
const contentTokens = phrase => [...new Set(normalizeText(phrase).split(/[^\p{L}\p{N}]+/u).filter(t => t.length >= 3 && !FUNCTION_WORDS.has(t)))];
const mentionsComponent = (evidence, phrase) => { const tokens = new Set(normalizeText(evidence).split(/[^\p{L}\p{N}]+/u).map(stem)); const needed = contentTokens(phrase); return needed.length === 0 || needed.some(t => tokens.has(stem(t))); };
const containsPhrase = (haystack, phrase) => {
  const text = ` ${normalizeText(haystack).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  return text.includes(` ${normalizeText(phrase).replace(/[^\p{L}\p{N}]+/gu, " ")} `);
};
const BASIS_RANK = { identified_page: 3, catalog_contents: 2, catalog_description: 2, catalog_title: 1 };

(async () => {
  const src = await prisma.syllabus.findUnique({ where: { id: SOURCE }, select: { contents: true } });
  if (!src) throw new Error(`source draft ${SOURCE} not found`);
  const columns = { weekField: "time_frame", topicField: "content_area", referencesField: "references", careWeekField: null };
  const rows = structuredClone(src.contents.learning_plan);
  const requirements = buildTopicRequirements(rows, columns);
  const courseSubject = { title: clean(src.contents.course_title), code: clean(src.contents.course_code), description: clean(src.contents.course_description) };
  const week4 = requirements.find(req => /^week\s*4\b/i.test(clean(req.weekText)));
  if (!week4) throw new Error("Week 4 requirement not found");

  const trace = { generatedAt: new Date().toISOString(), sourceDraft: SOURCE, database: "syllabus_catalog_prod_clone_20261103",
    targetBookId: BOOK_ID, courseSubject, headingContext: week4.headingContext ?? null,
    week4: { rowIndex: week4.rowIndex, weekText: clean(week4.weekText), classification: week4.classification,
      topics: week4.topics.map(t => ({ text: t.text, components: t.components.map(c => c.phrase) })) }, probes: [] };
  console.log("WEEK4", JSON.stringify(trace.week4, null, 2));

  const probe = async (label, phrase, depth, minSimilarity) => {
    const contextQuery = [courseSubject.title, courseSubject.code, week4.headingContext, phrase].filter(Boolean).join(". ");
    const result = await discoverCandidates(phrase, { contextQuery, sourceTags: CATALOG_SOURCE_TAGS, excludeBookIds: [],
      limitPerPool: depth, chunkLimit: 3,
      vectorSearch: (queryVector, vectorOptions) => findBooksByVectorSimilarity(queryVector, { ...vectorOptions, minSimilarity }) });
    const candidates = result.candidates ?? [];
    const target = candidates.find(book => book.id === BOOK_ID);
    // Replicate planner's bundleFor/rankBundles for the target rank.
    const toc = Array.isArray(target?.rawData?.tableOfContents) ? target.rawData.tableOfContents : [];
    const sorted = [...toc].sort((a, b) => Number(containsPhrase(b, phrase)) - Number(containsPhrase(a, phrase)) ||
      Number(mentionsComponent(b, phrase)) - Number(mentionsComponent(a, phrase)));
    const admissible = toc.filter(line => mentionsComponent(line, phrase));
    const best = sorted[0] ?? null;
    const contextTokens = contentTokens([week4.headingContext, courseSubject.title].filter(Boolean).join(" "));
    const tokens = new Set(contentTokens([target?.title, target?.subtitle, target?.description, ...sorted.slice(0, 12)].filter(Boolean).join(" ")).map(stem));
    const contextMatches = contextTokens.filter(token => tokens.has(stem(token))).length;
    const score = target ? Number(containsPhrase(best, phrase)) * 2 + contextMatches / Math.max(1, contextTokens.length) : null;
    const rankable = candidates.filter(book => book.id && CATALOG_SOURCE_TAGS.some(tag => book.sourceTags?.includes(tag)));
    // Ranking without campus priority (campus flag needs KOHA_TAG; compute both).
    const koha = "CSPC_LIBRARY";
    const rank = rankable.map(book => ({ id: book.id, title: book.title, campus: Boolean(book.sourceTags?.includes(koha)), similarity: book.similarity ?? null, source: book.sourceTags?.[0] ?? null }))
      .sort((a, b) => Number(b.campus) - Number(a.campus) || Number(b.similarity ?? 0) - Number(a.similarity ?? 0));
    const entry = { label, phrase, depth, minSimilarity, contextQuery, status: result.status ?? null,
      pathRows: result.metrics?.pathRows ?? null, candidateCount: candidates.length,
      targetIndex: target ? candidates.findIndex(book => book.id === BOOK_ID) : null,
      targetSimilarity: target?.similarity ?? null, targetSourceTags: target?.sourceTags ?? null,
      targetPaths: target?.paths ?? null, tocEntries: toc.length, admissibleToc: admissible.slice(0, 6),
      bestToc: best, exactCompoundInBestLine: best ? containsPhrase(best, phrase) : null,
      bundleScore: score, contextMatches, contextTokens: contextTokens.length,
      top: rank.slice(0, 12), targetApproxRank: target ? rank.findIndex(row => row.id === BOOK_ID) : null };
    trace.probes.push(entry);
    console.log(`${label} depth=${depth} floor=${minSimilarity} cands=${entry.candidateCount} targetIdx=${entry.targetIndex} sim=${entry.targetSimilarity} paths=${JSON.stringify(entry.targetPaths)} rank=${entry.targetApproxRank} best=${JSON.stringify(entry.bestToc)} adm=${entry.admissibleToc.length} score=${entry.bundleScore}`);
    console.log("  top:", JSON.stringify(entry.top.slice(0, 8).map(r => `${r.title} [${r.source}] ${r.similarity}`)));
  };

  // Exact query observed in K1/K2 week_gap_discovery diagnostics (§77B week-add
  // synthesizes one requirement whose topic text joins the authored lines).
  const liveCompound = week4.topics.map(t => t.text).join("; ");
  trace.liveCompoundPhrase = liveCompound;
  await probe(`week4-LIVE-compound d5`, liveCompound, 5, 0.25);
  await probe(`week4-LIVE-compound d20`, liveCompound, 20, 0.18);
  for (const topic of week4.topics) {
    for (const component of topic.components) {
      const phrase = component.phrase;
      await probe(`week4-component d5`, phrase, 5, 0.25);
      await probe(`week4-component d20`, phrase, 20, 0.18);
    }
  }
  for (const query of ["Express.js", "HTTP requests", "routing basics", "npm", "Node.js"]) {
    await probe(`constituent:${query} d5`, query, 5, 0.25);
    await probe(`constituent:${query} d20`, query, 20, 0.18);
  }
  fs.writeFileSync(path.join(__dirname, "probe.json"), JSON.stringify(trace, null, 2));
})().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
