"use strict";
// READ-ONLY catalog probe for the §113 adaptive relaxed second-pass study.
// Input: the baseline proposal's own referenceMapping (the exact compound
// phrases planner judged). Calls the REAL discoverCandidates / vector path;
// never writes a draft, proposal, config or catalog record.
// Usage: DOTENV_CONFIG_PATH=backend/.env node test-records/adaptiverank/probe.cjs
const fs = require("node:fs");
const path = require("node:path");
const ROOT = __dirname;
const BACKEND = path.resolve(ROOT, "../../backend");
const { prisma } = require(path.join(BACKEND, "src/shared/lib/db"));
const { discoverCandidates } = require(path.join(BACKEND, "src/modules/book-lookup/lib/catalog-evidence"));
const { findBooksByVectorSimilarity } = require(path.join(BACKEND, "src/modules/book-lookup/embedding.repository"));
const { CATALOG_SOURCE_TAGS } = require(path.join(BACKEND, "src/modules/ai/references/constants"));

// Verbatim planner helpers (topic-citation-planner.js:70,113-149,315-336).
const FUNCTION_WORDS = new Set(["a", "an", "the", "and", "or", "of", "in", "on", "for", "to", "as", "at", "by", "with", "from", "into", "per", "via", "its", "their", "using", "use", "based"]);
const normalizeText = v => String(v ?? "").toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();
const stem = w => { const b = String(w).replace(/'s$/, ""); const e = b.match(/(?:s|x|z|ch|sh)es$/); const s = e ? b.slice(0, -2) : b.replace(/(?:ing|ed|s)$/, ""); return s.length >= 4 ? s : b; };
const contentTokens = phrase => [...new Set(normalizeText(phrase).split(/[^\p{L}\p{N}]+/u).filter(t => t.length >= 3 && !FUNCTION_WORDS.has(t)))];
const mentionsComponent = (evidence, phrase) => { const tokens = new Set(normalizeText(evidence).split(/[^\p{L}\p{N}]+/u).map(stem)); const needed = contentTokens(phrase); return needed.length === 0 || needed.some(t => tokens.has(stem(t))); };
const containsPhrase = (haystack, phrase) => { const text = ` ${normalizeText(haystack).replace(/[^\p{L}\p{N}]+/gu, " ")} `; return text.includes(` ${normalizeText(phrase).replace(/[^\p{L}\p{N}]+/gu, " ")} `); };
// §74 subtopic admission: a title names >=2 distinct authored content tokens.
function judgeableEvidence(book, phrase, subtopicPhrases = []) {
  const out = [];
  const title = String(book.title ?? "");
  if (title && (containsPhrase(title, phrase) || (subtopicPhrases.length && contentTokens(title).length >= 2 &&
      subtopicPhrases.some(u => contentTokens(u).filter(t => new Set(contentTokens(title).map(stem)).has(stem(t))).length >= 2)))) {
    out.push({ basis: "catalog_title", text: title });
  }
  const toc = book.rawData && Array.isArray(book.rawData.tableOfContents) ? book.rawData.tableOfContents : [];
  for (const entry of toc) if (typeof entry === "string" && mentionsComponent(entry, phrase)) out.push({ basis: "catalog_contents", text: entry });
  if (mentionsComponent(String(book.description ?? ""), phrase)) out.push({ basis: "catalog_description", text: String(book.description).slice(0, 260) });
  return out;
}
const clean = v => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

const RELAXED_FLOORS = [0.25 /* current default */, 0.18, 0.12, 0.08];

(async () => {
  const proposal = JSON.parse(fs.readFileSync(path.join(ROOT, "baseline-proposal.json"), "utf8"));
  const draft = JSON.parse(fs.readFileSync(path.join(ROOT, "baseline-syllabus.json"), "utf8"));
  const lp = proposal.groups.find(g => g.targetSection === "learning_plan");
  const mappings = lp.metadata.referenceMapping ?? [];
  const emptyRows = mappings.filter(m => !m.sources?.length && m.gaps?.some(g => g.reason === "no_supported_evidence"));
  const courseSubject = { title: clean(draft.contents?.course_title), code: clean(draft.contents?.course_code), description: clean(draft.contents?.course_description) };
  const results = [];
  for (const m of emptyRows) {
    const phrase = m.topics[0].text;
    const authored = [m.topicText, ...m.topics[0].components.map(c => c.phrase)].filter(Boolean).map(clean);
    const subtopicPhrases = authored.length > 1 ? [...new Set(authored)].filter(u => contentTokens(u).length >= 2) : [];
    const contextQuery = [courseSubject.title, courseSubject.code, clean(m.topicText), phrase].filter(Boolean).join(". ");
    const row = { rowIndex: m.rowIndex, week: clean(lp.changes[m.rowIndex]?.time_frame), phrase, contextQuery,
      topicText: clean(m.topicText).slice(0, 300), subtopicPhrases, floors: {} };
    for (const floor of RELAXED_FLOORS) {
      const vectorSearch = (vec, opts) => findBooksByVectorSimilarity(vec, { ...opts, minSimilarity: floor });
      const result = await discoverCandidates(phrase, { contextQuery, sourceTags: CATALOG_SOURCE_TAGS,
        excludeBookIds: [], limitPerPool: 5, chunkLimit: 3, vectorSearch });
      row.floors[floor] = {
        status: result.status,
        metrics: { pathRows: result.metrics.pathRows, candidateCount: result.metrics.candidateCount, totalMs: result.metrics.totalMs },
        candidates: result.candidates.map(book => {
          const ev = judgeableEvidence(book, phrase, subtopicPhrases);
          return { id: book.id, title: book.title, year: book.publishYear ?? null, source: book.sourceTags?.[0] ?? null,
            similarity: book.similarity ?? null, paths: book.paths ?? {}, judgeable: ev.length > 0,
            evidence: ev.slice(0, 4), descriptionLen: String(book.description ?? "").length,
            tocLen: Array.isArray(book.rawData?.tableOfContents) ? book.rawData.tableOfContents.length : 0 };
        }).sort((a, b) => b.judgeable - a.judgeable || (b.similarity ?? 0) - (a.similarity ?? 0)),
      };
      const f = row.floors[floor];
      f.candidateCount = f.candidates.length;
      f.judgeableCount = f.candidates.filter(c => c.judgeable).length;
      f.belowDefault = floor < 0.25 ? f.candidates.filter(c => c.similarity != null && c.similarity < 0.25) : [];
      console.log(`row ${m.rowIndex} ${row.week} floor=${floor}: ${f.candidateCount} candidates, ${f.judgeableCount} judgeable, vectorRows=${f.metrics.pathRows.vector}, chunkRows=${f.metrics.pathRows.chunks}`);
    }
    results.push(row);
  }
  const out = { generatedAt: new Date().toISOString(), db: "syllabus_catalog_prod_clone_20261103",
    sourceDraftId: draft.id, proposalId: proposal.id, courseSubject, floors: RELAXED_FLOORS, results };
  fs.writeFileSync(path.join(ROOT, "probe.json"), JSON.stringify(out, null, 2));
  console.log("\nWrote probe.json");
})().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
