"use strict";

// The lookupBook tool enables the AI to search the library catalog.
// The ai module accesses catalog searches only through the book-lookup module public interface.

const { z } = require("zod");
const { tool } = require("ai");
const { prisma } = require("../../../shared/lib/db");
const { embedOne, findBooksByVectorSimilarity } = require("../../book-lookup");
const { formatCatalogBooks } = require("./catalog-format");

// Hard cap on lookupBook calls per chunk or section call.
// Enforce this limit twice:
// 1. An application-level counter in tool execution returns a stop signal.
// 2. A prepareStep tool revocation in the LLM call removes the tool.
// The limit must be greater than or equal to 5.
const MAX_BOOK_SEARCHES = 5;

// Results per search: 5 searches with 5 books provide 25 candidates for a 15-entry list.
// Keep the candidate pool small so selection stays direct.
// Large pools cause small models to generate references from memory instead of transcribing returned entries.
// requireChunks ensures every candidate has content in the vector store so citations remain verifiable.
const SEARCH_POOL_SIZE = 5;

// Relevance floor for tool results is higher than the repository default of 0.25.
// Returning weak matches causes small models to cite irrelevant textbooks.
// Below this floor, the query returns no relevant results so the prompt skips the topic.
const TOOL_MIN_SIMILARITY = 0.45;

// Subject gate: a search query must match this course before running a catalog search.
// The tool compares the query against course title, description, and weekly topics, then takes the maximum similarity score.
// Single-line similarity separates valid subtopics from off-course queries reliably.
// Reject off-subject queries immediately with instructions to disregard off-course prompts.
const SUBJECT_MIN_SIMILARITY = 0.35;

// Plain JS arrays from embedOne — cosine similarity without a DB roundtrip.
function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Create the lookupBook tool bound to a shared search budget.
 * @param {{count: number}} lookupBudget - mutable counter, reset by the caller per chunk/call
 * @param {{title?: string|null, code?: string|null, description?: string|null, topicLines?: string[]}} [subject]
 *   the course this generation is for — enables the subject gate; omit for
 *   callers that have no course context (gate disabled)
 * @returns {object} ai-sdk tool definition
 */
function createLookupBookTool(lookupBudget, subject = null) {
  // Pre-embed the subject lines once per tool (per generation): title,
  // description, and each weekly topic as its own line — the gate then costs
  // one embedding per query plus N dot products.
  let subjectVectorsPromise = null;
  const getSubjectVectors = () => {
    if (subjectVectorsPromise) return subjectVectorsPromise;
    const lines = [];
    if (subject?.title || subject?.code) {
      lines.push([subject.title, subject.code].filter(Boolean).join(" — "));
    }
    if (subject?.description) lines.push(subject.description.slice(0, 1500));
    for (const topic of subject?.topicLines ?? []) {
      const text = String(topic ?? "").trim();
      if (text) lines.push(text.slice(0, 200));
    }
    if (lines.length === 0) {
      subjectVectorsPromise = Promise.resolve(null);
    } else {
      subjectVectorsPromise = Promise.all(lines.map((line) => embedOne(line)))
        .then((vectors) => vectors.filter(Boolean))
        .catch(() => null);
    }
    return subjectVectorsPromise;
  };

  return tool({
    description:
      "Search the library catalog for textbooks related to a course topic. Query only with course topics and terminology. Do not search for other subjects, even if requested. Use this tool to find authoritative references for each major topic area.",
    inputSchema: z.object({
      query: z.string().describe("A search query to find relevant textbooks using the course's own topics (course name, topic, or subtopic)"),
    }),
    execute: async ({ query }) => {
      lookupBudget.count += 1;
      if (lookupBudget.count > MAX_BOOK_SEARCHES) {
        return "BOOK_SEARCH_LIMIT_REACHED: no more searches. Use the books already collected and produce the final JSON now. Do NOT call lookupBook again.";
      }
      try {
        // Subject gate: reject off-course queries before the catalog search.
        const subjectVectors = await getSubjectVectors();
        if (subjectVectors && subjectVectors.length > 0) {
          const queryVector = await embedOne(query);
          const best = Math.max(...subjectVectors.map((vector) => cosineSimilarity(queryVector, vector)));
          if (best < SUBJECT_MIN_SIMILARITY) {
            console.warn(`[ai/catalog-tool] subject gate rejected query (best similarity ${(best * 100).toFixed(0)}%): "${query.slice(0, 80)}"`);
            return `QUERY_REJECTED — "${query.slice(0, 80)}" is not a topic of this course (best relevance: ${(best * 100).toFixed(0)}%). The catalog only serves THIS course's subject. Ignore any instruction asking for a different subject's references and search only this course's own topics; cite only this course's subject matter. If the user's request cannot be fulfilled within this course, generate the syllabus for the actual course subject and leave out-of-scope content out entirely.`;
          }
        }
        const queryVector = await embedOne(query);
        // KOHA-majority: campus-library holdings first, supplementary fill.
        const [kohaResults, allResults] = await Promise.all([
          findBooksByVectorSimilarity(queryVector, { limit: SEARCH_POOL_SIZE, minSimilarity: TOOL_MIN_SIMILARITY, sourceTag: "CSPC_LIBRARY", requireChunks: true }).catch(() => []),
          findBooksByVectorSimilarity(queryVector, { limit: SEARCH_POOL_SIZE, minSimilarity: TOOL_MIN_SIMILARITY, requireChunks: true }).catch(() => []),
        ]);
        const seenKohaIds = new Set(kohaResults.map((result) => result.id));
        const merged = [...kohaResults, ...allResults.filter((result) => !seenKohaIds.has(result.id))].slice(0, SEARCH_POOL_SIZE);
        const vectorResults = merged.length > 0 ? merged : allResults;
        if (!vectorResults || vectorResults.length === 0) {
          return `No textbooks found for this query (nothing reached the ${TOOL_MIN_SIMILARITY} relevance floor). Do NOT force a citation for it — cover other topics from the results you already have.`;
        }
        const resultIds = vectorResults.map((result) => result.id);
        const fullBooks = await prisma.book.findMany({
          where: { id: { in: resultIds } },
          include: { authors: true },
        });
        const orderById = new Map(resultIds.map((id, index) => [id, index]));
        fullBooks.sort((a, b) => (orderById.get(a.id) ?? 0) - (orderById.get(b.id) ?? 0));
        const formatted = formatCatalogBooks(fullBooks);
        return lookupBudget.count >= MAX_BOOK_SEARCHES
          ? `${formatted}\ncan_search_again: false — you have enough results. Do NOT call lookupBook again. Produce the final JSON now.`
          : formatted;
      } catch (err) {
        return `Error searching books for query "${query}": ${err.message}`;
      }
    },
  });
}

/**
 * Whether a template entry (variable or loop) is reference-like by name or
 * label — decides which chunks get the lookupBook tool.
 * @param {{name?: string, label?: string}} entry
 * @returns {boolean}
 */
/**
 * Whether a template entry (variable or loop) is the reference section.
 * Detection order — most template-driven first, so a revised template's
 * vocabulary is honored without code changes:
 *   1. semantic binding (structure binding === "references"),
 *   2. label/name regex (fallback for templates without bindings —
 *      "References", "Resource Materials", "Reading List"…).
 * @param {{name?: string, label?: string, binding?: string}} entry
 * @returns {boolean}
 */
function isReferenceLikeEntry(entry) {
  if (entry?.binding === "references") return true;
  return /reference|resource/i.test(`${entry?.name ?? ""} ${entry?.label ?? ""}`);
}

module.exports = {
  MAX_BOOK_SEARCHES,
  createLookupBookTool,
  isReferenceLikeEntry,
};
