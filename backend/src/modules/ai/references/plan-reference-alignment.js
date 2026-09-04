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
const { isAcademicTopic } = require("./reference-verification");
const { normalizeTitle, isCitationForTitle } = require("./citation-matching");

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
  // The topics are matched against the whole catalog, but only CITED books
  // are acceptable replacements — so remember which cited title each match
  // corresponds to and reuse the match for its own citation short form.
  const citedByNormalizedTitle = new Map();
  for (const line of citationLines) {
    citedByNormalizedTitle.set(normalizeTitle(line), line);
  }
  const isCitedBookTitle = (bookTitle) =>
    [...citedByNormalizedTitle.keys()].some((normalized) => isCitationForTitle(normalized, bookTitle));

  for (const row of planRows) {
    if (!row || typeof row !== "object") continue;
    const topic = row[topicField];
    if (typeof topic !== "string" || !topic.trim()) continue;
    if (!isAcademicTopic(topic)) continue; // CARE weeks etc. keep their text

    let matches;
    try {
      matches = await searchChunks(topic, { limit: 10, minSimilarity: MATCH_MIN_SIMILARITY });
    } catch (err) {
      console.warn(`[ai/references] plan-alignment search failed for "${topic.slice(0, 50)}":`, err?.message);
      continue;
    }
    const citedMatch = matches.find((match) => isCitedBookTitle(match.bookTitle));
    if (!citedMatch || citedMatch.similarity < MATCH_SIMILARITY_FLOOR) {
      summary.kept += 1;
      summary.unmatched.push(topic);
      continue;
    }
    const citationLine = citedByNormalizedTitle.get(
      [...citedByNormalizedTitle.keys()].find((normalized) => isCitationForTitle(normalized, citedMatch.bookTitle)),
    );
    const short = shortAuthorYear(citationLine) ?? citedMatch.bookTitle;
    const current = row[referencesField];
    if (typeof current === "string" && current.trim() === short) {
      summary.aligned += 1; // already aligned (idempotent re-runs)
      continue;
    }
    row[referencesField] = short;
    summary.aligned += 1;
  }
  if (summary.aligned === 0 && summary.kept === 0) return null;
  return summary;
}

module.exports = {
  alignPlanReferencesToCitedBooks,
};
