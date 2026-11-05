"use strict";

// Read-only proposal replay. Outputs are created exclusively to avoid replacing labels.
// Run from the repository root: node backend/scripts/build-grounding-review.js PROPOSAL_ID OUTPUT_PREFIX
const fs = require("node:fs");
const crypto = require("node:crypto");
require("dotenv").config({ path: "backend/.env", quiet: true });
const { prisma } = require("../src/shared/lib/db");
const { searchChunks } = require("../src/modules/book-lookup");
const { extractAcademicSubtopics } = require("../src/modules/ai/references/plan-topics");
const { isCitationForTitle } = require("../src/modules/ai/references/citation-matching");
const { evaluateTopicEvidence, TOPIC_EVIDENCE_BATCH_SIZE } = require("../src/modules/ai/references/evaluate-topic-evidence");

async function main() {
  const [, , proposalId, outputPrefix] = process.argv;
  if (!proposalId || !outputPrefix || process.argv.length !== 4) throw new Error("Usage: node backend/scripts/build-grounding-review.js PROPOSAL_ID OUTPUT_PREFIX");
  const [proposal, config] = await Promise.all([
    prisma.syllabusAiUpdate.findUnique({ where: { id: proposalId }, select: { groups: true } }),
    prisma.aiConfig.findUnique({ where: { id: "default" }, select: { model: true, baseUrl: true, apiKey: true } }),
  ]);
  if (!proposal || !config) throw new Error("Proposal or AI configuration not found");
  const plan = proposal.groups.find(group => group.targetSection === "learning_plan");
  const references = proposal.groups.find(group => group.targetSection === "suggested_additional_references");
  if (!Array.isArray(plan?.changes) || typeof references?.changes !== "string") throw new Error("Proposal lacks the expected learning plan or reference section");
  Object.assign(process.env, { LLM_MODEL: config.model, CUSTOM_BASE_URL: config.baseUrl, LLM_API_KEY: config.apiKey });
  const { generateOnce } = require("../src/modules/ai/llm/llm-call");
  const html = references.changes;
  const { parseFragment } = require("parse5");
  const nodes = parseFragment(html).childNodes ?? [];
  const textOf = node => node.nodeName === "#text" ? node.value : (node.childNodes ?? []).map(textOf).join(" ");
  const citationOfLinks = node => (node.childNodes ?? []).map(child => child.tagName === "a" ? child.attrs?.find(attr => attr.name === "href")?.value ?? "" : citationOfLinks(child)).join(" ");
  const citationOf = node => `${textOf(node)} ${citationOfLinks(node)}`;
  const lines = [];
  let inReferences = false;
  for (const node of nodes) {
    if (/^h[1-6]$/.test(node.tagName ?? "")) { inReferences = /^references$/i.test(textOf(node).trim()); continue; }
    if (!inReferences) continue;
    const visit = item => { if (item.tagName === "li") lines.push(citationOf(item)); else for (const child of item.childNodes ?? []) visit(child); };
    visit(node);
  }
  // Preserve href-only catalog IDs, scoped to the References section.
  const section = html.match(/<h[1-6][^>]*>\s*References\s*<\/h[1-6]>([\s\S]*?)(?=<h[1-6]\b|$)/i)?.[1] ?? "";
  const kohaIds = new Set([...section.matchAll(/biblionumber=(\d+)/gi)].map(match => match[1]));
  const books = await prisma.book.findMany({ select: { id: true, title: true, sourceUrls: true } });
  const finalBookIds = new Set(books.filter(book => [...JSON.stringify(book.sourceUrls ?? []).matchAll(/biblionumber=(\d+)/gi)].some(match => kohaIds.has(match[1]))).map(book => book.id));
  for (const line of lines.filter(line => !/biblionumber=\d+/i.test(line))) {
    const matches = books.filter(book => isCitationForTitle(line, book.title));
    if (matches.length === 1) finalBookIds.add(matches[0].id);
  }
  const topics = [...new Set(plan.changes.flatMap(row => extractAcademicSubtopics(row.content_area, row.row_type)))];
  const cases = [];
  const seen = new Set();
  for (const topic of topics) {
    for (const [pool, options] of [["final", { bookIds: [...finalBookIds] }], ["catalog", {}]]) {
      if (pool === "final" && !finalBookIds.size) continue;
      const matches = await searchChunks(topic, { ...options, limit: 5, minSimilarity: 0.3 });
      for (const [index, match] of matches.entries()) {
        const key = JSON.stringify([topic, match.id]);
        const existing = cases.find(item => item.key === key);
        if (existing) { existing.pools.push({ pool, rank: index + 1 }); continue; }
        if (!match.content?.trim() || seen.has(key)) continue;
        seen.add(key);
        cases.push({ key, topic, match, pools: [{ pool, rank: index + 1 }] });
      }
    }
  }
  const verdicts = cases.map(() => "unavailable");
  for (let offset = 0; offset < cases.length; offset += TOPIC_EVIDENCE_BATCH_SIZE) {
    try {
      const batch = cases.slice(offset, offset + TOPIC_EVIDENCE_BATCH_SIZE);
      const results = await evaluateTopicEvidence(batch.map(item => ({ topic: item.topic, evidence: item.match.content.slice(0, 1600) })), generateOnce, { signal: AbortSignal.timeout(30000) });
      results.forEach((result, index) => { verdicts[offset + index] = result?.verdict ?? "unavailable"; });
    } catch (error) { console.warn(`Verifier batch ${offset} unavailable: ${error.message}`); }
  }
  // Randomize review order and IDs; provenance and verdicts live in a separate key.
  const records = cases.map((item, index) => ({ ...item, verdict: verdicts[index], shuffle: crypto.randomBytes(16).toString("hex") })).sort((a, b) => a.shuffle.localeCompare(b.shuffle));
  const review = { instructions: "Judge whether the provided excerpt establishes coverage of the topic; do not infer unseen book contents. Label supported, partial, unsupported, or unavailable. Leave null until reviewed. Source type is unknown and may be catalog metadata.", cases: records.map((item, index) => ({ caseId: `case-${String(index + 1).padStart(4, "0")}`, topic: item.topic, excerpt: item.match.content.slice(0, 1600), facultyLabel: null, facultyNotes: "" })) };
  const key = { proposalId, model: config.model, generatedAt: new Date().toISOString(), note: "Final-list identity uses exact Koha IDs or unambiguous title matching; source type is unknown.", cases: records.map((item, index) => ({ caseId: `case-${String(index + 1).padStart(4, "0")}`, bookId: item.match.bookId, bookTitle: item.match.bookTitle, chunkId: item.match.id, sourceUrl: item.match.sourceUrl ?? null, finalListMatch: finalBookIds.has(item.match.bookId), pools: item.pools, verdict: item.verdict })) };
  const reviewPath = `${outputPrefix}.review.json`;
  const keyPath = `${outputPrefix}.key.json`;
  // Reserve both paths before writing; never overwrite an existing review.
  const reviewFile = fs.openSync(reviewPath, "wx", 0o600);
  let keyFile;
  try { keyFile = fs.openSync(keyPath, "wx", 0o600); }
  catch (error) { fs.closeSync(reviewFile); fs.unlinkSync(reviewPath); throw error; }
  try { fs.writeFileSync(reviewFile, JSON.stringify(review, null, 2)); fs.writeFileSync(keyFile, JSON.stringify(key, null, 2)); }
  finally { fs.closeSync(reviewFile); fs.closeSync(keyFile); }
  console.log(JSON.stringify({ reviewPath, keyPath, topics: topics.length, cases: cases.length, finalBookIds: finalBookIds.size, model: config.model }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
