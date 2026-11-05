"use strict";

// Optional contextual assessment: append PROPOSAL_ID ROW_INDEX SUBTOPIC.
// The PDF is supplied locally; this script never fetches a catalog URL.
const fs = require("node:fs");
const { spawnSync } = require("node:child_process");
const { resolve } = require("node:path");
require("dotenv").config({ path: "backend/.env", quiet: true });
const { prisma } = require("../src/shared/lib/db");
const { verifyLegacyDocument } = require("../src/modules/book-lookup/utils/legacy-document-verification");

async function main() {
  const [, , chunkId, file, rawDoi, proposalId, rowIndex, subtopic] = process.argv;
  if (!chunkId || !file || !/^10\.\d{4,9}\/[a-z0-9._;()/:+-]+$/i.test(rawDoi ?? "") || ![5, 8].includes(process.argv.length)) throw new Error("Usage: node backend/scripts/verify-legacy-chunk.js CHUNK_ID LOCAL_PDF DOI [PROPOSAL_ID ROW_INDEX SUBTOPIC]");
  const [chunk] = await prisma.$queryRaw`SELECT bc.id, bc.content, bc."sourceUrl", b.title, b."sourceUrls" FROM book_chunk bc JOIN book b ON b.id = bc."bookId" WHERE bc.id = ${chunkId}`;
  if (!chunk) throw new Error("Chunk not found");
  const handle = fs.openSync(resolve(file), "r");
  let bytes;
  try {
    const stat = fs.fstatSync(handle);
    if (!stat.isFile() || stat.size < 5 || stat.size > 30_000_000) throw new Error("PDF must be a regular file of at most 30 MB");
    bytes = fs.readFileSync(handle);
  } finally { fs.closeSync(handle); }
  if (bytes.length > 30_000_000 || bytes.subarray(0, 5).toString() !== "%PDF-") throw new Error("Invalid PDF");
  const response = await fetch(`https://api.crossref.org/works/${encodeURIComponent(rawDoi)}`, { redirect: "error", signal: AbortSignal.timeout(15000), headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`DOI metadata unavailable (HTTP ${response.status})`);
  const reader = response.body.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 1_000_000) { await reader.cancel(); throw new Error("DOI metadata exceeds size limit"); }
    parts.push(value);
  }
  const metadata = JSON.parse(Buffer.concat(parts).toString("utf8")).message;
  if (!["book", "monograph", "edited-book"].includes(metadata?.type)) throw new Error("DOI metadata is not a book record");
  const text = spawnSync("pdftotext", ["-layout", "-", "-"], { input: bytes, encoding: "utf8", timeout: 20000, maxBuffer: 20_000_000 });
  if (text.error || text.status !== 0) throw new Error("PDF text extraction failed or exceeded limits");
  const result = verifyLegacyDocument({ book: { title: chunk.title, sourceUrls: chunk.sourceUrls }, chunk, documentBytes: bytes, documentText: text.stdout, authority: { title: metadata.title?.[0], doi: metadata.DOI, isbns: metadata.ISBN } });
  if (!result.verified || !proposalId) { console.log(JSON.stringify({ chunkId, ...result })); return; }
  if (!/^\d+$/.test(rowIndex) || !subtopic) throw new Error("Invalid row index or subtopic");
  const [proposal, config] = await Promise.all([
    prisma.syllabusAiUpdate.findUnique({ where: { id: proposalId }, select: { groups: true, syllabus: { select: { contents: true } } } }),
    prisma.aiConfig.findUnique({ where: { id: "default" }, select: { model: true, baseUrl: true, apiKey: true } }),
  ]);
  const row = proposal?.groups?.find(group => group.targetSection === "learning_plan")?.changes?.[Number(rowIndex)];
  const { extractAcademicSubtopics } = require("../src/modules/ai/references/plan-topics");
  if (!row || !extractAcademicSubtopics(row.content_area, row.row_type).includes(subtopic)) throw new Error("Subtopic not found in selected proposal row");
  if (!config) throw new Error("AI configuration unavailable");
  Object.assign(process.env, { LLM_MODEL: config.model, CUSTOM_BASE_URL: config.baseUrl, LLM_API_KEY: config.apiKey });
  const { generateOnce } = require("../src/modules/ai/llm/llm-call");
  const { evaluateTopicEvidence } = require("../src/modules/ai/references/evaluate-topic-evidence");
  const [first] = await evaluateTopicEvidence([{ topic: subtopic, evidence: chunk.content.slice(0, 1600) }], generateOnce, { signal: AbortSignal.timeout(30000) });
  const [confirmation] = first?.verdict === "supported" ? await evaluateTopicEvidence([{ topic: subtopic, evidence: chunk.content.slice(0, 1600) }], generateOnce, { signal: AbortSignal.timeout(30000) }) : [{ verdict: "not_assessed" }];
  console.log(JSON.stringify({ chunkId, ...result, proposalId, rowIndex: Number(rowIndex), subtopic, first, confirmation, supported: first?.verdict === "supported" && confirmation?.verdict === "supported" }));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
