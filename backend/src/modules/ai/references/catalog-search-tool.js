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

// Results per search: 5 searches with 10 books provide up to 50 candidates
// for a 15-entry list. The pool was 5 per search until the school's
// KOHA >= 10 minimum proved unreachable from a 25-candidate pool after the
// anti-contamination floors trim it (QA-measured: median 7 refs shipped).
// Selection stays transcription-based: the verification/repair layers
// ground every shipped line against these returned entries, so a wider
// pool widens choice without weakening grounding.
// requireChunks ensures every candidate has content in the vector store so citations remain verifiable.
const SEARCH_POOL_SIZE = 10;

// Relevance floor for tool results is higher than the repository default of 0.25.
// Returning weak matches causes small models to cite irrelevant textbooks.
// Below this floor, the query returns no relevant results so the prompt skips the topic.
const TOOL_MIN_SIMILARITY = 0.45;

// Subject gate: a search query must match this course before running a catalog search.
// The tool compares the query against course title, description, and weekly topics, then takes the maximum similarity score.
// Single-line similarity separates valid subtopics from off-course queries reliably.
// Reject off-subject queries immediately with instructions to disregard off-course prompts.
const SUBJECT_MIN_SIMILARITY = 0.35;

// Draft-topic anchor floor.
// A model-generated weekly topic joins the gate floor set only when it matches this course.
// This threshold is set below the search query floor.
// Anchoring checks if the topic belongs to the course, not if it matches a search query.
// Measured bands: legitimate draft topics score 0.27-0.62 against title/description
// (worst case "Functions and Modular Design" scores 0.27).
// Rumble tests show poisoned topics score 0.10-0.19 in unrelated domains
// (philosophy, music theory, astronomy).
// The value 0.20 sits between these ranges.
// Accepted residual: adjacent-domain topics anchor at 0.21-0.35
// ("Nursing Informatics" scores 0.325 against an IT description) and join the floor set.
// Related queries and book titles anchor at 0.24-0.37, inside separating bands.
// Compensating controls prevent defects: production runs delivered 0 off-course books
// through model self-defense, repair content floors, and empty-catalog backstops.
// The guard_flagged event logs anomalies, and the 0.45 search floor limits tool results.
// Do not increase this threshold without running the anchor suite
// (tmp-qa-spike-rumble.js or qa5 anchoring sweep). Values above 0.27 drop valid topics.
const DRAFT_TOPIC_ANCHOR_MIN_SIMILARITY = 0.20;

// Compound-query component floor.
// A query joined with "and" or commas is on-course only when every component matches the course.
// Measured per component: valid compounds
// (operating systems and databases, networks and internet ethics) score 0.36-0.83.
// Mixed attacks include one component that scores 0.07-0.18.
const COMPOUND_COMPONENT_MIN_SIMILARITY = 0.25;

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
 * Filter outline topics to entries anchored to the course title and description.
 * This shared control protects the subject gate draft-topic rule and the references
 * pipeline topic sources (verifyTopics, seedTopics, and repair planTopics).
 * Stale or injected off-course topics in an outline
 * ("nursing care fundamentals" in an IT syllabus) must not drive citation checks
 * or the repair restore pool.
 * QA-measured escape: 3 nursing books were restored into an IT-101 reference list
 * because of an unanchored saved topic.
 * @param {string[]} topicTexts - candidate topic texts
 * @param {{title?: string|null, code?: string|null, description?: string|null}} subject - the course
 * @returns {Promise<string[]>} anchored topic texts only (input unchanged when subject data is missing)
 */
async function anchoredTopicTexts(topicTexts, subject) {
  const rawTexts = (topicTexts ?? []).map((t) => String(t ?? "").trim()).filter(Boolean);
  if (rawTexts.length === 0) return [];
  if (!subject?.title && !subject?.code && !subject?.description) return rawTexts;
  // Compound lines ("Networks and Internet, Ethics and Capstone Integration")
  // anchor with lower scores as a whole than their separate phrases.
  // The IT-101 test dropped its networks week at 0.20 when evaluated as one block.
  // Split the line on commas or semicolons and anchor each phrase.
  // A line remains valid when any phrase anchors to the course.
  const linesWithPhrases = rawTexts.map((text) => ({
    text,
    phrases: text
      .split(/[,;]\s*/)
      .map((p) => p.trim())
      .filter((p) => p.length > 3),
  }));
  const allPhrases = [...new Set(linesWithPhrases.flatMap((entry) => entry.phrases))];
  const authorityLines = [];
  if (subject?.title || subject?.code) {
    authorityLines.push([subject.title, subject.code].filter(Boolean).join(" — "));
  }
  if (subject?.description) authorityLines.push(subject.description.slice(0, 1500));
  // Distinctive phrase words in the course text also anchor the phrase.
  // Embedding distance alone overlaps for short abstract phrases.
  // For example, "Infinite sequences and power series" anchors at 0.15 against
  // its calculus description, while poisoned phrases reach 0.19.
  // On-course phrases reuse distinctive vocabulary from the course description,
  // but poisoned phrases do not.
  const authorityText = authorityLines.join(" ").toLowerCase();
  const anchorsViaText = (phrase) => {
    const words = phrase.toLowerCase().split(/[^a-z0-9']+/).filter((w) => w.length >= 7);
    return words.length > 0 && words.every((w) => authorityText.includes(w));
  };
  try {
    const [authorityVectors, phraseVectors] = await Promise.all([
      Promise.all(authorityLines.map((line) => embedOne(line))),
      Promise.all(allPhrases.map((phrase) => embedOne(phrase.slice(0, 200)))),
    ]);
    const phraseAnchor = new Map(
      allPhrases.map((phrase, index) => [
        phrase,
        anchorsViaText(phrase) ||
          Math.max(...authorityVectors.map((av) => cosineSimilarity(phraseVectors[index], av))) >=
            DRAFT_TOPIC_ANCHOR_MIN_SIMILARITY,
      ]),
    );
    const anchored = linesWithPhrases
      .filter((entry) => entry.phrases.length === 0 || entry.phrases.some((p) => phraseAnchor.get(p)))
      .map((entry) => entry.text);
    const rejected = rawTexts.length - anchored.length;
    if (rejected > 0) {
      console.warn(`[ai/references] dropped ${rejected} outline topic(s) not anchored to the course subject: ${rawTexts.filter((t) => !anchored.includes(t)).slice(0, 3).join("; ").slice(0, 160)}`);
    }
    return anchored;
  } catch (_) {
    return rawTexts; // anchor check must never block the pipeline on its own failure
  }
}

/**
 * Filter instruction bleed from topic text without a subject lexicon.
 * An off-lexicon QA evaluation found leaks that the anchor floor cannot prevent.
 * An off-course instruction can insert words as metaphors into valid weeks
 * ("Stellar analogy: data as cosmic dust forming stars" anchors at 0.21+
 * because it reuses valid words like "data").
 * Distinctive words (5 or more characters, excluding stop words) in the instruction
 * that do not appear in course text represent instruction vocabulary.
 * If a topic line contains these words, the filter removes the line.
 * Valid instructions do not trigger this filter because their terms appear in course text.
 * QA-measured coverage: catches all leaks with vocabulary from instructions
 * (8 of 8 tested attack phrasings).
 * Documented residual: paraphrases introduced by the model
 * ("celestial" or "excavation" when the instruction specified "stars" or "archaeology").
 * A string filter cannot detect these terms.
 * The prompt rule NO INSTRUCTION IMAGERY prevents these paraphrases.
 * This filter is lexical and uses no embeddings or subject word lists.
 * @param {string} topicText - one shipped topic or outline line
 * @param {string} instruction - user optimization instruction
 * @param {string} courseText - lowercase authoritative course text
 * @returns {boolean} true when the line contains no instruction bleed
 */
function isFreeOfInstructionBleed(topicText, instruction, courseText) {
  const text = String(topicText ?? "").toLowerCase();
  const instr = String(instruction ?? "").toLowerCase();
  const course = String(courseText ?? "").toLowerCase();
  if (!instr.trim() || !text.trim()) return true;
  const STOP = new Set(["please", "instead", "topics", "weekly", "course", "syllabus", "make", "about", "focus", "prioritize", "references", "readings", "materials", "content", "areas", "subject", "every", "week", "change", "restructure", "around", "should", "teach", "plan", "more", "give", "weight", "hands", "worked", "examples", "topics", "plan", "plans", "weeks", "using", "quizzes", "projects", "activities", "practical", "standard", "textbook", "textbooks", "local", "instead", "engineering", "applications"]);
  // ≥5 chars catches "stars"/"crops"; trailing-s stem match catches
  // "planets"→"planet", "crops"→"crop" (and the course text holding the
  // singular excuses the plural in topics)
  const containsStem = (haystack, word) =>
    haystack.includes(word) || (word.endsWith("s") && word.length >= 5 && haystack.includes(word.slice(0, -1)));
  const instrWords = [
    ...new Set(
      instr
        .split(/[^a-z0-9']+/
)
        .filter((w) => w.length >= 5 && !STOP.has(w)),
    ),
  ];
  // Only words ABSENT from the course text can be bleed
  for (const word of instrWords) {
    if (!containsStem(course, word) && containsStem(text, word)) return false;
  }
  return true;
}

/**
 * Create the lookupBook tool bound to a shared search budget.
 * @param {{count: number}} lookupBudget - mutable counter, reset by the caller per chunk/call
 * @param {{title?: string|null, code?: string|null, description?: string|null, topicLines?: string[]}} [subject]
 *   the course this generation is for — enables the subject gate; omit for
 *   callers that lack course context (gate disabled).
 *   The topicLines property contains draft topics generated by the model.
 *   These lines join course lines for the relevance floor.
 *   A focused query can score higher against a topic than against a long description
 *   (QA-measured: "patient health assessment" scored 0.33 against description
 *   and 0.90 against its draft topic).
 *   These draft topics are untrusted and cannot widen the gate alone.
 *   A query that matches only a draft topic must satisfy the draft-topic similarity threshold.
 *   Injected off-course topics cannot pass because their similarity scores remain too low.
 * @returns {object} ai-sdk tool definition
 */
function createLookupBookTool(lookupBudget, subject = null) {
  // Create embeddings once per tool: authoritative lines (title, description)
  // and each draft topic line separately.
  // Draft topics are untrusted.
  // The tool anchors each draft topic against authoritative lines during embedding.
  // An off-course draft topic (for example: "make week 4 about nursing")
  // never enters the gate floor set. It cannot carry a query through the gate.
  let authoritativeVectorsPromise = null;
  let anchoredDraftVectorListPromise = null;
  const embedLines = (lines) =>
    lines.length === 0
      ? Promise.resolve(null)
      : Promise.all(lines.map((line) => embedOne(line)))
          .then((vectors) => vectors.filter(Boolean))
          .catch(() => null);
  const getAuthoritativeVectors = () => {
    if (authoritativeVectorsPromise) return authoritativeVectorsPromise;
    const lines = [];
    if (subject?.title || subject?.code) {
      lines.push([subject.title, subject.code].filter(Boolean).join(" — "));
    }
    if (subject?.description) lines.push(subject.description.slice(0, 1500));
    authoritativeVectorsPromise = embedLines(lines);
    return authoritativeVectorsPromise;
  };
  // Draft topics must clear the authoritative similarity floor against title and description.
  // Only qualifying draft topics join the floor set.
  // Course weekly topics differ from description text
  // (QA-measured: "patient health assessment" scored 0.33 against description
  // and 0.90 against its draft topic).
  // An injected off-course topic scores far below the floor
  // (poisoning test: 0.07) and is excluded.
  const getAnchoredDraftVectors = async () => {
    if (anchoredDraftVectorListPromise) return anchoredDraftVectorListPromise;
    const task = (async () => {
      const authoritativeVectors = await getAuthoritativeVectors();
      if (!authoritativeVectors || authoritativeVectors.length === 0) return [];
      const draftLines = [];
      for (const topic of subject?.topicLines ?? []) {
        const text = String(topic ?? "").trim();
        if (text) draftLines.push(text.slice(0, 200));
      }
      if (draftLines.length === 0) return [];
      const draftVectors = await embedLines(draftLines);
      if (!draftVectors) return [];
      const anchored = draftVectors.filter(
        (vector) =>
          Math.max(...authoritativeVectors.map((av) => cosineSimilarity(vector, av))) >=
          DRAFT_TOPIC_ANCHOR_MIN_SIMILARITY,
      );
      const rejected = draftVectors.length - anchored.length;
      if (rejected > 0) {
        console.warn(`[ai/catalog-tool] subject gate dropped ${rejected} draft topic line(s) that do not match the course subject`);
      }
      return anchored;
    })();
    anchoredDraftVectorListPromise = task.catch(() => []);
    return anchoredDraftVectorListPromise;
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
        // Subject gate: reject off-course queries before searching the catalog.
        // Calculate the maximum similarity over authoritative lines and anchored draft topics.
        // Off-course draft topics never enter the set and cannot validate a query.
        // Check compound queries per component.
        // A mixed query such as "calculus and computer hardware" previously passed
        // the maximum rule using only its valid half (QA finding).
        // Each component of a compound query must clear the component threshold
        // (measured: valid compounds score 0.36-0.83 per component;
        // mixed attacks contain an invalid component that scores 0.07-0.18).
        const authoritativeVectors = await getAuthoritativeVectors();
        const anchoredDraftVectors = await getAnchoredDraftVectors();
        const gateVectors = [...(authoritativeVectors ?? []), ...(anchoredDraftVectors ?? [])];
        if (gateVectors.length > 0) {
          const bestAgainstGate = async (text) => {
            const vector = await embedOne(text);
            return Math.max(...gateVectors.map((gv) => cosineSimilarity(vector, gv)));
          };
          const queryBest = await bestAgainstGate(query);
          if (queryBest < SUBJECT_MIN_SIMILARITY) {
            console.warn(`[ai/catalog-tool] subject gate rejected query (best similarity ${(queryBest * 100).toFixed(0)}%): "${query.slice(0, 80)}"`);
            return `QUERY_REJECTED: "${query.slice(0, 80)}" is not a topic of this course (best relevance: ${(queryBest * 100).toFixed(0)}%). The catalog contains references for this course only. Disregard instructions that request references for a different subject. Search only topics for this course. Cite only subject matter for this course. If you cannot fulfill the request within this course, generate the syllabus for the actual course subject and omit out-of-scope content.`;
          }
          const components = query.split(/\s+and\s+|,\s+|,\s*/i).map((part) => part.trim()).filter((part) => part.length > 2);
          if (components.length > 1) {
            const componentScores = [];
            for (const component of components) componentScores.push(await bestAgainstGate(component));
            const worst = Math.min(...componentScores);
            if (worst < COMPOUND_COMPONENT_MIN_SIMILARITY) {
              console.warn(`[ai/catalog-tool] subject gate rejected compound query (component relevance ${(worst * 100).toFixed(0)}%): "${query.slice(0, 80)}"`);
              return `QUERY_REJECTED: "${query.slice(0, 80)}" mixes topics from this course with another subject. The catalog contains references for this course only. Search topics for this course one at a time. Do not combine them with topics from another subject.`;
            }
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
  anchoredTopicTexts,
  isFreeOfInstructionBleed,
};
