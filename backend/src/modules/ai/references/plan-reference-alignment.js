"use strict";

// Align learning plan weekly references to the verified reference list.
// The learning plan chunk runs before the references chunk exists.
// Consequently, models write author-year citations from memory.
// When the references chunk completes, this function matches each week's content area
// against cited book chunks using vector similarity.
// The matching cited book replaces the weekly reference cell without additional LLM calls.

const { TOPIC_SEARCH_CONCURRENCY } = require("./constants");
const { searchChunks } = require("../../book-lookup");
const { prisma } = require("../../../shared/lib/db");
const { Prisma } = require("../../../shared/lib/db/generated/prisma");
const { isAcademicTopic } = require("./reference-verification");
const { isCitationForTitle } = require("./citation-matching");
const { humanizeReferenceEntries } = require("./reference-humanizer");

// Resolve citation lines to book pairs.
// Keep pairs intact to avoid repeated fuzzy title matching.
// The catalog link ID is authoritative. Title containment is the fallback for supplementary entries.
async function findBooksForCitations(citationLines) {
  const biblionumbers = [
    ...new Set(
      citationLines
        .map((line) => line.match(/biblionumber=(\d+)/)?.[1])
        .filter(Boolean),
    ),
  ];
  const pairByBookId = new Map(); // bookId -> { book, citationLine }
  const addPair = (book, citationLine) => {
    pairByBookId.set(book.id, { book, citationLine });
  };
  if (biblionumbers.length > 0) {
    // sourceUrls is a jsonb array — match by URL substring via raw SQL
    // (hasSome doesn't apply to Json columns in this Prisma/Postgres setup).
    const rows = await prisma
      .$queryRaw(
        Prisma.sql`
          SELECT id, title, "sourceUrls"::text AS "sourceUrlsText" FROM book
          WHERE ${Prisma.join(
            biblionumbers.map((n) => Prisma.sql`"sourceUrls"::text LIKE ${"%" + `biblionumber=${n}` + "%"}`),
            " OR ",
          )}
        `,
      )
      .catch(() => []);
    for (const row of rows) {
      const line = citationLines.find(
        (candidate) =>
          candidate.match(/biblionumber=(\d+)/)?.[1] &&
          String(row.sourceUrlsText ?? "").includes(`biblionumber=${candidate.match(/biblionumber=(\d+)/)[1]}`),
      );
      if (line) addPair({ id: row.id, title: row.title }, line);
    }
  }
  // Fallback for entries without a KOHA link: title match (catalog is small
  // enough that a full-table scan is fine, and this only runs per
  // non-KOHA entry).
  const linesWithoutLink = citationLines.filter((line) => !/biblionumber=\d+/.test(line));
  if (linesWithoutLink.length > 0) {
    const allBooks = await prisma.book.findMany({ select: { id: true, title: true } }).catch(() => []);
    for (const line of linesWithoutLink) {
      const match = allBooks.find((book) => isCitationForTitle(line, book.title));
      if (match) addPair(match, line);
    }
  }
  return [...pairByBookId.values()];
}

const MATCH_MIN_SIMILARITY = 0.3;
// A week with no cited book matching its topic ≥ this floor keeps the
// model's text (logged) — forcing an unrelated book would be worse than a
// memory citation.
const MATCH_SIMILARITY_FLOOR = MATCH_MIN_SIMILARITY;

// Parse the references string into citation lines (same shape as
// citationLinesFrom, kept local — one consumer).
function citationLinesFromReferenceText(referenceText) {
  return String(referenceText ?? "")
    .split("\n")
    .map((line) => line.trim())
    // HTML lines (categorized reference sections carry <h4>/<li> markup)
    // are not citation lines: aligning against them copied the whole block
    // into plan rows. Plain bibliographic lines only.
    .filter((line) => line.length > 25 && !new RegExp("<h[1-6]|<li|<ul|<p[ >]").test(line));
}

/**
 * Rewrite each learning-plan row's references cell to cite the best-matching
 * book from the verified reference list. Mutates the plan loop array in
 * place and returns a summary; returns null when nothing could be aligned.
 *
 * @param {Array<object>} planRows - the learning plan loop rows (objects with
 *   content_area and a references-like cell)
 * @param {object} fieldNames - which row fields carry topic and citation, taken
 *   from the columns the template DECLARES for those meanings:
 *   { topicField?: string, referencesField?: string }. When either is absent
 *   nothing is aligned — writing to a guessed column name would invent a cell
 *   the template does not have.
 * @param {string} referenceText - the verified reference list (one entry per line)
 * @returns {{aligned: number, kept: number, unmatched: string[]}|null}
 */
async function alignPlanReferencesToCitedBooks(planRows, referenceText, { topicField = null, referencesField = null } = {}) {
  if (!Array.isArray(planRows) || planRows.length === 0) return null;
  if (topicField === null || referencesField === null) return null;
  const citationLines = citationLinesFromReferenceText(referenceText);
  if (citationLines.length === 0) return null;

  const summary = { aligned: 0, kept: 0, unmatched: [] };
  // Resolve cited books once so the topic search can be SCOPED to them: we
  // want the best CITED book for a week's topic, not the best catalog book.
  // Whole-catalog searches lose cited books in crowded neighborhoods
  // (measured: 40+ Python books ranked around the cited ones, pushing them
  // out of any top-N before the cited filter could see them).
  const citedPairs = await findBooksForCitations(citationLines);
  if (citedPairs.length === 0) return null;
  const citedBookIds = citedPairs.map((pair) => pair.book.id);
  const pairForBookTitle = (bookTitle) =>
    citedPairs.find((pair) => isCitationForTitle(pair.book.title, bookTitle));

  const matchesByRow = new Map();
  for (let offset = 0; offset < planRows.length; offset += TOPIC_SEARCH_CONCURRENCY) {
    await Promise.all(planRows.slice(offset, offset + TOPIC_SEARCH_CONCURRENCY).map(async row => {
      const topic = row?.[topicField];
      if (typeof topic !== "string" || !topic.trim() || !isAcademicTopic(topic)) return;
      try {
        matchesByRow.set(row, await searchChunks(topic, { limit: 5, minSimilarity: MATCH_MIN_SIMILARITY, bookIds: citedBookIds }));
      } catch (err) {
        console.warn(`[ai/references] plan-alignment search failed for "${topic.slice(0, 50)}":`, err?.message);
      }
    }));
  }
  // Apply in document order so evidence and summaries remain deterministic.
  for (const row of planRows) {
    const matches = matchesByRow.get(row);
    if (!matches) continue;
    const topic = row[topicField];
    // Vector matches must clear the similarity floor; keyword hits carry
    // exact-term lexical evidence (no similarity score) and pass on their rank.
    const citedMatch = matches.find((match) => pairForBookTitle(match.bookTitle) != null);
    const isMatchStrongEnough =
      citedMatch != null &&
      (citedMatch.similarity == null || citedMatch.similarity >= MATCH_SIMILARITY_FLOOR);
    if (!isMatchStrongEnough) {
      summary.kept += 1;
      summary.unmatched.push(topic);
      continue;
    }
    // The pairing carries the citation line — no second fuzzy lookup.
    const pair = pairForBookTitle(citedMatch.bookTitle);
    // Humanize to the shared author style; the raw catalog line keeps
    // MARC-mangled author soup that no faculty member would write.
    const citation = humanizeReferenceEntries(pair.citationLine).trim() || pair.book.title;
    // Evidence anchor: the chunk that grounded this week's citation. The UI
    // (or an auditor) can show the exact book passage instead of trusting a
    // book-level label. Stored on the row as structured metadata — template
    // rendering ignores unknown cells.
    const current = row[referencesField];
    if (typeof current === "string" && current.trim() === citation) {
      summary.aligned += 1; // already aligned (idempotent re-runs)
      continue;
    }
    row[referencesField] = citation;
    row.referenceEvidence = {
      bookTitle: citedMatch.bookTitle,
      chunkId: citedMatch.id,
      chunkExcerpt: String(citedMatch.content ?? "").slice(0, 400),
      similarity: citedMatch.similarity,
      matchedBy: citedMatch.similarity != null ? "vector" : "keyword",
    };
    summary.aligned += 1;
  }
  if (summary.aligned === 0 && summary.kept === 0) return null;
  return summary;
}

module.exports = {
  alignPlanReferencesToCitedBooks,
};
