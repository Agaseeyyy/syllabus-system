"use strict";

// Deterministic post-alignment of the learning plan's per-week references
// column to the verified reference list. The plan chunk runs BEFORE the
// references chunk exists, so the model writes author-year citations from
// memory (measured: "Kurose and Ross 2021", "Brookshear and Brylow 2020" —
// books that appear nowhere in the final reference list). After the
// references chunk lands, each week's content_area is vector-matched
// against the CITED books' chunks specifically, and the row's references
// cell is rewritten to the best-matching cited book. Zero extra LLM calls —
// same philosophy as repairReferencesFromCatalog: real catalog data wins
// over model memory.

const { searchChunks } = require("../../book-lookup");
const { prisma } = require("../../../shared/lib/db");
const { Prisma } = require("../../../shared/lib/db/generated/prisma");
const { isAcademicTopic } = require("./reference-verification");
const { isCitationForTitle } = require("./citation-matching");

// Resolve cited citation lines to their (book, line) pairs — the pairing is
// carried through, so later steps never re-derive it by fuzzy title matching
// in the other direction. URL/biblionumber is the authoritative signal (the
// prompt requires every KOHA entry to carry the OPAC link); title
// containment is the fallback for supplementary entries.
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
    .filter((line) => line.length > 25);
}

// "Patt, Yale N. 2020. Introduction to computing systems. McGraw Hill..." →
// "Patt 2020" — short author-year form for the tight references cells.
function shortAuthorYear(citationLine) {
  const year = citationLine.match(/\b(19|20)\d{2}\b/)?.[0];
  const firstAuthor = citationLine.split(/[.,]/)[0]?.trim();
  if (!firstAuthor) return null;
  return year ? `${firstAuthor} ${year}` : firstAuthor;
}

/**
 * Rewrite each learning-plan row's references cell to cite the best-matching
 * book from the verified reference list. Mutates the plan loop array in
 * place and returns a summary; returns null when nothing could be aligned.
 *
 * @param {Array<object>} planRows - the learning plan loop rows (objects with
 *   content_area and a references-like cell)
 * @param {object} fieldNames - which row fields carry topic and citation:
 *   { topicField?: string, referencesField?: string } (defaults: content_area / references)
 * @param {string} referenceText - the verified reference list (one entry per line)
 * @returns {{aligned: number, kept: number, unmatched: string[]}|null}
 */
async function alignPlanReferencesToCitedBooks(planRows, referenceText, { topicField = "content_area", referencesField = "references" } = {}) {
  if (!Array.isArray(planRows) || planRows.length === 0) return null;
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

  for (const row of planRows) {
    if (!row || typeof row !== "object") continue;
    const topic = row[topicField];
    if (typeof topic !== "string" || !topic.trim()) continue;
    if (!isAcademicTopic(topic)) continue; // CARE weeks etc. keep their text

    let matches;
    try {
      matches = await searchChunks(topic, { limit: 5, minSimilarity: MATCH_MIN_SIMILARITY, bookIds: citedBookIds });
    } catch (err) {
      console.warn(`[ai/references] plan-alignment search failed for "${topic.slice(0, 50)}":`, err?.message);
      continue;
    }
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
    const short = shortAuthorYear(pair.citationLine) ?? pair.book.title;
    // Evidence anchor: the chunk that grounded this week's citation. The UI
    // (or an auditor) can show the exact book passage instead of trusting a
    // book-level label. Stored on the row as structured metadata — template
    // rendering ignores unknown cells.
    const current = row[referencesField];
    if (typeof current === "string" && current.trim() === short) {
      summary.aligned += 1; // already aligned (idempotent re-runs)
      continue;
    }
    row[referencesField] = short;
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
