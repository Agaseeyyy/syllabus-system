"use strict";
// READ-ONLY direct probe: replicate the planner's discovery for the benchmark
// draft's refused weeks and show what the enriched record stages for the judge.
// No writes. Source draft is SELECT-only; pre-enrichment state is reconstructed
// in memory from BACKUP-book-*.json (no DB rollback/re-apply).
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const path = require("node:path");
const BACKEND = path.resolve(__dirname, "../../backend");
const { prisma } = require(path.join(BACKEND, "src/shared/lib/db"));
const { buildTopicRequirements } = require(path.join(BACKEND, "src/modules/ai/references/plan-topics"));
const { buildEvidenceAddendum } = require(path.join(BACKEND, "src/modules/ai/references/evidence-bundle"));
const { discoverCandidates } = require(path.join(BACKEND, "src/modules/book-lookup/lib/catalog-evidence"));
const { findBooksByVectorSimilarity } = require(path.join(BACKEND, "src/modules/book-lookup/embedding.repository"));
const { CATALOG_SOURCE_TAGS } = require(path.join(BACKEND, "src/modules/ai/references/constants"));

const BOOK_ID = "cmtyr3mfv01bx0g8kat1zmoo7";
const SOURCE = "cmwv2rcwh0002ucsek6y6vzdl";
const clean = v => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
const FUNCTION_WORDS = new Set(["a", "an", "the", "and", "or", "of", "in", "on", "for", "to", "as", "at", "by", "with", "from", "into", "per", "via", "its", "their", "using", "use", "based"]);
const normalizeText = v => String(v ?? "").toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();
const stem = word => { const base = String(word).replace(/'s$/, ""); const pluralEs = base.match(/(?:s|x|z|ch|sh)es$/); const stripped = pluralEs ? base.slice(0, -2) : base.replace(/(?:ing|ed|s)$/, ""); return stripped.length >= 4 ? stripped : base; };
const contentTokens = phrase => [...new Set(normalizeText(phrase).split(/[^\p{L}\p{N}]+/u).filter(t => t.length >= 3 && !FUNCTION_WORDS.has(t)))];
const mentionsComponent = (evidence, phrase) => { const tokens = new Set(normalizeText(evidence).split(/[^\p{L}\p{N}]+/u).map(stem)); const needed = contentTokens(phrase); return needed.length === 0 || needed.some(t => tokens.has(stem(t))); };
function weekRequirement(requirement) {
  if (!requirement.topics.length) return requirement;
  const lines = [...new Set(requirement.topics.map(t => t.text))];
  const authoredUnits = [requirement.headingContext, ...lines].filter(Boolean);
  const scope = authoredUnits.join("; ").trim();
  if (!scope) return requirement;
  const subtopicPhrases = authoredUnits.length > 1 ? [...new Set(authoredUnits)].filter(unit => contentTokens(unit).length >= 2) : [];
  return { ...requirement, topics: [{ id: "t1", text: scope, hash: requirement.topicHash, annotationKey: requirement.topics[0].annotationKey,
    annotationKeys: [...new Set(requirement.topics.map(t => t.annotationKey).filter(Boolean))], subtopicPhrases,
    components: [{ id: "t1:c1", phrase: scope, inherited: false }] }] };
}

(async () => {
  const src = await prisma.syllabus.findUnique({ where: { id: SOURCE }, select: { contents: true } });
  if (!src) throw new Error(`source ${SOURCE} not found`);
  const backup = JSON.parse(fs.readFileSync(path.join(__dirname, `BACKUP-book-${BOOK_ID}.json`), "utf8"));
  const contents = src.contents;
  const columns = { weekField: "time_frame", topicField: "content_area", referencesField: "references", careWeekField: null };
  const rows = structuredClone(contents.learning_plan);
  const requirements = buildTopicRequirements(rows, columns);
  const courseSubject = { title: clean(contents.course_title), code: clean(contents.course_code), description: clean(contents.course_description) };
  const results = [];
  for (const req of requirements) {
    if (!["instructional", "assessment"].includes(req.classification) || !req.topics.length) continue;
    const weekText = clean(req.weekText);
    const wr = weekRequirement(req);
    const phrase = wr.topics[0].components[0].phrase;
    const contextQuery = [courseSubject.title, courseSubject.code, req.headingContext, wr.topics[0].text, phrase].filter(Boolean).join(". ");
    const result = await discoverCandidates(phrase, { contextQuery, sourceTags: CATALOG_SOURCE_TAGS, excludeBookIds: [],
      limitPerPool: 5, chunkLimit: 3, vectorSearch: findBooksByVectorSimilarity });
    const target = result.candidates.find(book => book.id === BOOK_ID);
    const entry = { rowIndex: req.rowIndex, weekText, phrase,
      candidateCount: result.candidates.length, targetFound: Boolean(target),
      targetPaths: target?.paths ?? null, contentsPathRows: result.metrics?.pathRows?.contents ?? null,
      vectorSimilarity: target?.similarity ?? null,
      liveTocEntries: Array.isArray(target?.rawData?.tableOfContents) ? target.rawData.tableOfContents.length : 0,
      addendumNow: target ? buildEvidenceAddendum(target, phrase) : null,
      addendumBefore: target ? buildEvidenceAddendum({ ...target, rawData: backup.book.rawData }, phrase) : null,
      admissibleTocNow: target ? (target.rawData?.tableOfContents ?? []).filter(line => mentionsComponent(line, phrase)) : [],
      admissibleTocBefore: target ? (backup.book.rawData?.tableOfContents ?? []).filter(line => mentionsComponent(line, phrase)) : [],
    };
    results.push(entry);
    console.log(`[${req.rowIndex}] ${weekText} :: targetFound=${entry.targetFound} paths=${JSON.stringify(entry.targetPaths)} toc=${entry.liveTocEntries} admissible=${entry.admissibleTocNow.length}`);
  }
  // The compound week phrase is ANDed by websearch_to_tsquery, so no single
  // ToC line can match it. Probe the refused weeks' CONSTITUENT topics too —
  // these are the real per-topic discovery queries the fix must satisfy.
  const topicProbes = [];
  for (const [week, queries] of [
    ["Week 2-3", ["npm", "Node.js", "CommonJS modules"]],
    ["Week 4", ["Express.js", "HTTP requests", "routing basics"]],
    ["Week 7-8 (expected empty)", ["EJS", "partials"]],
  ]) {
    for (const query of queries) {
      const result = await discoverCandidates(query, { contextQuery: query, sourceTags: CATALOG_SOURCE_TAGS,
        excludeBookIds: [], limitPerPool: 5, chunkLimit: 3, vectorSearch: findBooksByVectorSimilarity });
      const target = result.candidates.find(book => book.id === BOOK_ID);
      topicProbes.push({ week, query, contentsPathRows: result.metrics?.pathRows?.contents ?? null,
        targetFound: Boolean(target), targetPaths: target?.paths ?? null,
        evidenceText: target ? buildEvidenceAddendum(target, query).lines : [],
        beforeEvidenceText: target ? buildEvidenceAddendum({ ...target, rawData: backup.book.rawData }, query).lines : [],
        // Before enrichment the target had NO rawData.tableOfContents key, so
        // runContents' `rawData->'tableOfContents' IS NOT NULL` excluded it.
        beforeCouldStageViaContents: false });
      console.log(`  topic[${week}] ${query}: contentsRows=${result.metrics?.pathRows?.contents ?? null} targetFound=${Boolean(target)} paths=${JSON.stringify(target?.paths ?? null)}`);
    }
  }
  const out = { generatedAt: new Date().toISOString(), database: "syllabus_catalog_prod_clone_20261103", sourceDraft: SOURCE,
    targetBookId: BOOK_ID, courseSubject, results, topicProbes };
  fs.writeFileSync(path.join(__dirname, "direct-probe.json"), JSON.stringify(out, null, 2));
  for (const r of results.filter(r => /Week\s*(2|4|7)/.test(r.weekText))) {
    console.log(`\n--- ${r.weekText} ---`);
    console.log("phrase:", r.phrase.slice(0, 160));
    console.log("BEFORE addendum lines:", JSON.stringify(r.addendumBefore?.lines ?? []));
    console.log("AFTER  addendum lines:", JSON.stringify(r.addendumNow?.lines ?? []));
    console.log("admissible ToC now:", JSON.stringify(r.admissibleTocNow.slice(0, 4)));
  }
})().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
