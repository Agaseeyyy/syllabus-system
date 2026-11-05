"use strict";

// Read-only, representative pipeline evaluation for plan topic-to-reference
// matching. Runs the real alignment twice on one saved proposal (never
// applying anything), records every model judgment, then re-assesses each
// recorded case in isolation to measure judge stability. Also verifies that
// hybrid retrieval returns no byte-identical same-book chunks (the fusion
// dedup) and counts the legacy duplicates it protects against.
// Run from the repository root:
//   node backend/scripts/evaluate-reference-pipeline.js PROPOSAL_ID OUTPUT_PREFIX [SYLLABUS_ID]
const fs = require("node:fs");
const Module = require("node:module");
require("dotenv").config({ path: "backend/.env", quiet: true });
const { prisma } = require("../src/shared/lib/db");
const { Prisma } = require("../src/shared/lib/db/generated/prisma");
// Intercept the verifier as the alignment module loads it, so the artifact
// records the FINAL decisions (post quote validation, including the
// deterministic pre-model refusals) against the exact inputs production
// judged — not the raw model output.
const alignmentPath = require.resolve("../src/modules/ai/references/plan-reference-alignment");
const evidencePath = require.resolve("../src/modules/ai/references/evaluate-topic-evidence");
const realEvidence = require(evidencePath);
const judged = [];
const originalLoad = Module._load;
Module._load = function (request, parent, ...args) {
  if (parent?.filename === alignmentPath && request === "./evaluate-topic-evidence") {
    return {
      evaluateTopicEvidence: async (cases, callModel, options) => {
        const decisions = await realEvidence.evaluateTopicEvidence(cases, callModel, options);
        cases.forEach((item, index) => judged.push({
          topic: item.topic, evidence: item.evidence, rowContext: item.rowContext ?? "", bookContext: item.bookContext ?? null,
          decision: decisions[index] ?? { verdict: "unavailable" },
        }));
        return decisions;
      },
    };
  }
  return originalLoad.call(this, request, parent, ...args);
};
const { alignPlanReferencesToCitedBooks, citationLinesFromReferenceText } = require("../src/modules/ai/references/plan-reference-alignment");
const { extractCatalogLinkId } = require("../src/modules/ai/references/citation-matching");
const { evaluateTopicEvidence } = require(evidencePath);
const { findSubjectAnchoredEntries } = require("../src/modules/ai/references/reference-repair");
const { searchChunks } = require("../src/modules/book-lookup");
const { extractAcademicSubtopics } = require("../src/modules/ai/references/plan-topics");

const DEFAULT_SYLLABUS_ID = "cmvykpsj0000qdwseryje304i";

function statusHistogram(rows) {
  const counts = {};
  for (const row of rows) for (const item of row.referenceReview?.diagnostics ?? []) counts[item.status] = (counts[item.status] ?? 0) + 1;
  return counts;
}

function supportedPairs(rows) {
  return new Set(rows.flatMap(row => (row.referenceReview?.diagnostics ?? [])
    .filter(item => item.status === "supported").map(item => `${rows.indexOf(row)}:${item.subtopic}`)));
}

async function main() {
  const [, , proposalId, outputPrefix, syllabusId = DEFAULT_SYLLABUS_ID] = process.argv;
  if (!proposalId || !outputPrefix || process.argv.length < 4) throw new Error("Usage: node backend/scripts/evaluate-reference-pipeline.js PROPOSAL_ID OUTPUT_PREFIX [SYLLABUS_ID]");
  const [proposal, syllabus, config] = await Promise.all([
    prisma.syllabusAiUpdate.findUnique({ where: { id: proposalId }, select: { groups: true } }),
    prisma.syllabus.findUnique({ where: { id: syllabusId }, select: { id: true, contents: true, courses: { select: { title: true, courseCode: true } } } }),
    prisma.aiConfig.findUnique({ where: { id: "default" }, select: { model: true, baseUrl: true, apiKey: true } }),
  ]);
  if (!proposal || !syllabus || !config) throw new Error("Proposal, syllabus or AI configuration not found");
  Object.assign(process.env, { LLM_MODEL: config.model, CUSTOM_BASE_URL: config.baseUrl, LLM_API_KEY: config.apiKey });
  const { generateOnce } = require("../src/modules/ai/llm/llm-call");
  const plan = proposal.groups.find(group => group.targetSection === "learning_plan");
  const referencesGroup = proposal.groups.find(group => group.targetSection === "suggested_additional_references");
  if (!Array.isArray(plan?.changes) || typeof referencesGroup?.changes !== "string") throw new Error("Proposal lacks the expected learning plan or reference section");
  const subject = { title: syllabus.courses.title, code: syllabus.courses.courseCode, description: syllabus.contents.course_description };
  const courseContext = [subject.title, subject.code, subject.description].filter(Boolean).join(" ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1800);
  const assessCitedEntries = entries => findSubjectAnchoredEntries(entries, subject);
  const referenceText = referencesGroup.changes;

  const gated = [];  // every course-gate call: { entries, eligible }
  const wrapGate = async entries => {
    const eligible = await assessCitedEntries(entries);
    gated.push({ entries: entries.map(entry => entry.title), eligible: [...eligible] });
    return eligible;
  };

  const runs = [];
  const supportedEvidence = [];
  for (let run = 0; run < 2; run++) {
    const rows = structuredClone(plan.changes);
    const summary = await alignPlanReferencesToCitedBooks(rows, referenceText, { topicField: "content_area", referencesField: "references", courseContext, assessCitedEntries: wrapGate }, generateOnce);
    // Record which evidence finally authorized each citation (the selection),
    // with the provenance category and the FULL excerpt so every accepted
    // quote can be audited against its source text from the artifact alone.
    const selection = rows.map(row => ({ refsHead: String(row.references ?? "").slice(0, 80), evidence: (row.referenceReview?.evidence ?? []).map(item => ({ subtopic: item.subtopic, bookId: item.bookId, citationId: item.citationId, chunkId: item.chunkId, evidenceSource: item.evidenceSource ?? "legacy_chunk", quote: item.quote ?? null, excerpt: String(item.chunkExcerpt ?? "").slice(0, 1600) })) }));
    runs.push({ aligned: summary?.aligned ?? 0, kept: summary?.kept ?? 0, unmatched: summary?.unmatched ?? [], statuses: statusHistogram(rows), supported: [...supportedPairs(rows)], selection });
    for (const row of rows) {
      for (const item of row.referenceReview?.evidence ?? []) {
        const supported = (row.referenceReview?.diagnostics ?? []).some(d => d.subtopic === item.subtopic && d.status === "supported");
        if (supported && item.bookId && item.subtopic) supportedEvidence.push({ subtopic: item.subtopic, bookId: item.bookId, quote: item.quote ?? null });
      }
    }
  }
  const positives = [...new Map(supportedEvidence.map(item => [`${item.subtopic}\u0000${item.bookId}`, item])).values()];

  // Judge stability on the exact cases the pipeline judged (same topic,
  // evidence, rowContext, bookContext as production), using the FINAL
  // decisions — post quote validation, including pre-model refusals — across
  // the two runs, vs k isolated reassessments of the identical input.
  const caseKey = item => JSON.stringify([item.topic, item.rowContext, item.evidence, item.bookContext]);
  const unique = new Map();
  for (const item of judged) {
    const key = caseKey(item);
    if (!unique.has(key)) unique.set(key, { ...item, batchVerdicts: [], batchQuotes: [], batchReasons: [] });
    const decision = item.decision ?? { verdict: "unavailable" };
    unique.get(key).batchVerdicts.push(decision.verdict);
    if (decision.quote) unique.get(key).batchQuotes.push(decision.quote);
    if (decision.reason) unique.get(key).batchReasons.push(decision.reason);
  }
  // Every case is stored; the (costly) k-repeat reassessment covers up to 40
  // cases, supported verdicts first — acceptances are the population the
  // audit most needs re-sampled.
  const cases = [...unique.values()];
  const reassessed = [...cases]
    .sort((a, b) => Number(b.batchVerdicts.includes("supported")) - Number(a.batchVerdicts.includes("supported")) || a.topic.localeCompare(b.topic))
    .slice(0, 40);
  const REPEATS = 3;
  for (const item of reassessed) {
    const payload = { topic: item.topic, evidence: item.evidence, ...(item.rowContext ? { rowContext: item.rowContext } : {}), ...(item.bookContext ? { bookContext: item.bookContext } : {}), courseContext };
    item.isolated = [];
    for (let repeat = 0; repeat < REPEATS; repeat++) {
      try {
        const [decision] = await evaluateTopicEvidence([payload], generateOnce, { signal: AbortSignal.timeout(30000) });
        item.isolated.push(decision ?? { verdict: "unavailable" });
      } catch { item.isolated.push({ verdict: "unavailable" }); }
    }
  }
  const allSame = list => new Set(list).size <= 1;
  const verdictsOf = list => list.map(decision => decision?.verdict ?? "unavailable");
  const judgeStability = {
    pipelineCases: cases.length,
    pipelineConsistentAcrossRuns: cases.filter(item => allSame(item.batchVerdicts)).length,
    deterministicRefusals: cases.filter(item => item.batchReasons.includes("topic_term_absent")).length,
    reassessedCases: reassessed.length,
    isolatedConsistent: reassessed.filter(item => allSame(verdictsOf(item.isolated))).length,
    pipelineMatchesEveryIsolated: reassessed.filter(item => item.batchVerdicts.length && item.isolated.length && item.isolated.every(decision => decision.verdict === item.batchVerdicts[0])).length,
    supportedAllIsolatedSupported: reassessed.filter(item => item.batchVerdicts.includes("supported") && item.isolated.every(decision => decision.verdict === "supported")).length,
    supportedSomeIsolatedNot: reassessed.filter(item => item.batchVerdicts.includes("supported") && !item.isolated.every(decision => decision.verdict === "supported")).length,
  };

  // Deterministic retrieval stage: cited-book scope, fusion-dedup check, and
  // the legacy duplicate population the dedup protects against.
  const listedIds = citationLinesFromReferenceText(referenceText).map(line => extractCatalogLinkId(line)).filter(Boolean);
  // sourceUrls holds full URLs, so resolve with the same substring semantics
  // the alignment itself uses (Prisma array_contains would match whole elements).
  const citedBooks = listedIds.length ? await prisma.$queryRaw(Prisma.sql`
    SELECT id, title FROM book WHERE ${Prisma.join(
      listedIds.map(id => Prisma.sql`"sourceUrls"::text LIKE ${"%" + id.slice(2) + "%"}`),
      " OR ",
    )}`) : [];
  const citedIds = citedBooks.map(book => book.id);
  const legacyDupes = citedIds.length ? await prisma.$queryRaw`
    SELECT COALESCE(sum(extra), 0)::int AS extra FROM (
      SELECT "bookId", sum(cnt) - count(*) AS extra FROM (
        SELECT "bookId", content, count(*) AS cnt FROM book_chunk WHERE "bookId" IN (${Prisma.join(citedIds)}) GROUP BY "bookId", content HAVING count(*) > 1
      ) d GROUP BY "bookId"
    ) s` : [{ extra: 0 }];
  const subtopics = [...new Set(plan.changes.flatMap(row => extractAcademicSubtopics(row.content_area, row.row_type)))];
  const retrieval = { subtopics: subtopics.length, withCandidates: 0, fusionDuplicates: 0 };
  const perTopic = [];
  const matchesByTopic = new Map();
  for (const topic of subtopics) {
    let matches = [];
    try { matches = citedIds.length ? await searchChunks(topic, { limit: 15, minSimilarity: 0.3, bookIds: citedIds }) : []; } catch { /* reported as zero candidates */ }
    matchesByTopic.set(topic, matches);
    const seen = new Set();
    for (const match of matches) {
      const key = JSON.stringify([match.bookId, match.content]);
      if (seen.has(key)) retrieval.fusionDuplicates += 1;
      seen.add(key);
    }
    if (matches.length) retrieval.withCandidates += 1;
    perTopic.push({ topic, candidates: matches.length, books: [...new Set(matches.map(match => match.bookId))].length });
  }
  // Label-free evaluation against the finalized References: the books the
  // pipeline supported are weak positives; recall@10 asks whether scoped
  // retrieval surfaces them before any judge runs.
  const recallHits = positives.filter(item => (matchesByTopic.get(item.subtopic) ?? []).slice(0, 10).some(match => match.bookId === item.bookId));

  const run1 = new Set(runs[0].supported);
  const run2 = new Set(runs[1].supported);
  const overlap = [...run1].filter(pair => run2.has(pair));
  const report = {
    proposalId, syllabusId: syllabus.id, course: subject, model: config.model, generatedAt: new Date().toISOString(),
    runOverlap: { run1: run1.size, run2: run2.size, both: overlap.length, onlyRun1: run1.size - overlap.length, onlyRun2: run2.size - overlap.length, pairs: { both: overlap, onlyRun1: [...run1].filter(pair => !run2.has(pair)), onlyRun2: [...run2].filter(pair => !run1.has(pair)) } },
    runs: runs.map(({ supported, ...rest }) => ({ ...rest, supportedCount: supported.length })),
    gate: gated, judgeStability,
    retrieval: {
      ...retrieval, legacyDuplicateChunks: legacyDupes[0]?.extra ?? 0, perTopic,
      coverageRetrieved: retrieval.withCandidates, coverageSupported: runs[0].supported.length,
      weakLabelRecall: { positives: positives.length, hitsInTop10: recallHits.length, missed: positives.filter(item => !recallHits.includes(item)) },
    },
    cases,
  };
  const outPath = `${outputPrefix}.pipeline-eval.json`;
  const out = fs.openSync(outPath, "wx", 0o600);
  try { fs.writeFileSync(out, JSON.stringify(report, null, 2)); } finally { fs.closeSync(out); }
  console.log(JSON.stringify({ outPath, runs: runs.map(({ supported, ...rest }) => ({ ...rest, supportedCount: supported.length })), runOverlap: report.runOverlap, judgeStability, retrieval: report.retrieval }, null, 2));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
