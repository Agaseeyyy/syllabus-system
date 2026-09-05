"use strict";

// The lookupBook tool the AI uses to search the library catalog. Exposed to
// the ai module (and any future consumer needing grounded catalog searches);
// book-lookup internals are reached only through that module's public entry.

const { z } = require("zod");
const { tool } = require("ai");
const { prisma } = require("../../../shared/lib/db");
const { embedOne, findBooksByVectorSimilarity } = require("../../book-lookup");
const { formatCatalogBooks } = require("./catalog-format");

// Hard cap on lookupBook calls per chunk/section call. Enforced twice:
// app-level counter in the tool execute (returns a stop signal) and
// prepareStep tool revocation in the LLM call (removes the tool). Must be
// >= the mandatory query count (5) or the tool revocation cuts the model
// off mid-seeds and forces the no-tool finalization path.
const MAX_BOOK_SEARCHES = 5;

// Results per search: 5 searches x 5 books = ~25 candidates for a ~15-entry
// list. The pool stays small on purpose so selection stays 1:1 — measured:
// big pools push flash models to regenerate from memory instead of
// transcribing returned entries. requireChunks: every candidate must have
// content in the vector store, so each citation is topic-verifiable.
const SEARCH_POOL_SIZE = 5;

// Relevance floor for tool results, above the repository's permissive 0.25
// default: serving weak matches is worse than serving none — a flash model
// will faithfully transcribe whatever it is given (measured: a CARE-week
// query scored 0.39-0.44 against nursing-education books, and every one of
// them ended up cited). Below this floor the query is answered with "none
// relevant", which the prompt turns into correct behavior: skip that topic.
const TOOL_MIN_SIMILARITY = 0.45;

/**
 * Create the lookupBook tool bound to a shared search budget.
 * @param {{count: number}} lookupBudget - mutable counter, reset by the caller per chunk/call
 * @returns {object} ai-sdk tool definition
 */
function createLookupBookTool(lookupBudget) {
  return tool({
    description: "Search the library catalog for textbooks related to a course topic. Use this to find authoritative references for each major topic area.",
    inputSchema: z.object({
      query: z.string().describe("A search query for finding relevant textbooks (course name, topic, or subtopic)"),
    }),
    execute: async ({ query }) => {
      lookupBudget.count += 1;
      if (lookupBudget.count > MAX_BOOK_SEARCHES) {
        return "BOOK_SEARCH_LIMIT_REACHED: no more searches. Use the books already collected and produce the final JSON now. Do NOT call lookupBook again.";
      }
      try {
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
