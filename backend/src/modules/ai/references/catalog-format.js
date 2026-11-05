"use strict";

const { createHash } = require("node:crypto");

// Formats catalog search results for the lookupBook tool output. The format
// is a contract: the AI prompt orders the model to copy the pre-composed
// "Citation:" line verbatim into the reference list, and the grounding
// checks (citation-matching.js) parse these exact field markers back out.
// Selection beats generation for flash-class models — a pre-composed
// bibliographic line is transcribed faithfully where a model-composed one
// gets paraphrased or invented.

// Bibliographic facts come from the canonical catalog record — the planner
// renders weekly citations from this helper too, so a citation can never
// invent authors, editions, years, URLs or page numbers (plan §F).
function composeCatalogCitation(book) {
  const authorNames = (value) =>
    Array.isArray(value)
      ? value.map((a) => (typeof a === "string" ? a : a?.name)).filter(Boolean).join(", ")
      : typeof value === "string"
        ? value
        : "";
  const firstSourceUrl = (value) => (Array.isArray(value) ? value.find(url => /biblionumber=\d+/.test(url)) ?? value.find(Boolean) : undefined);
  const rawDataDoi = (value) => {
    if (!value || typeof value !== "object") return undefined;
    return value.doi ?? value.DOI ?? value.Doi;
  };
  const authors = authorNames(book.authors);
  const year = book.publishYear ?? book.year;
  const url = firstSourceUrl(book.sourceUrls);
  const doi = rawDataDoi(book.rawData);
  const link = url || (doi ? `https://doi.org/${doi}` : null);
  return [
    authors || book.publisher || "(no author)",
    year || "(unknown year)",
    book.title || "(untitled)",
    book.publisher || "",
    link || "",
  ]
    .filter((s) => s !== "")
    .join(". ")
    .replace(/\.\./g, ".")
    .replace(/[.,;:]+$/, "")
    .concat(".");
}

/**
 * Render catalog books as lookupBook tool output: one "SOURCE: … | 1. Title: …"
 * line per book, each carrying a ready-to-copy Citation line.
 * @param {Array<object>} books - prisma book rows (with authors, sourceTags, sourceUrls)
 * @returns {string} newline-joined lines, "" for an empty pool
 */
function formatCatalogBooks(books) {
  if (!Array.isArray(books) || books.length === 0) return "";

  const authorNames = (value) =>
    Array.isArray(value)
      ? value.map((a) => (typeof a === "string" ? a : a?.name)).filter(Boolean).join(", ")
      : typeof value === "string"
        ? value
        : "";
  const firstSourceUrl = (value) => (Array.isArray(value) ? value.find(Boolean) : undefined);
  const rawDataDoi = (value) => {
    if (!value || typeof value !== "object") return undefined;
    return value.doi ?? value.DOI ?? value.Doi;
  };

  return books
    .map((book, index) => {
      // Book table exposes the true publication year as publishYear (no
      // "year" column); sourceUrls is a JSON array; doi lives in rawData.
      const authors = authorNames(book.authors);
      const year = book.publishYear ?? book.year;
      const url = firstSourceUrl(book.sourceUrls);
      const doi = rawDataDoi(book.rawData);
      const tags = Array.isArray(book.sourceTags) ? book.sourceTags : [];
      const parts = [
        `SOURCE: ${tags.length > 0 ? tags.join("+") : "UNKNOWN"}`,
        `${index + 1}. Title: ${book.title || "(untitled)"}`,
      ];
      // Supplementary IDs must survive reordering and multiple tool calls.
      // Per-call B1/B2 IDs resolved to whichever search happened last.
      const linkId = url ? url.match(/biblionumber=(\d+)/)?.[1] : null;
      const identity = book.id || doi || url || JSON.stringify([book.title, authors, year, book.publisher]);
      // Koha links can be shared by imported rows with conflicting ISBNs.
      // Selection identifies the database record, never an arbitrary link alias.
      const refId = !book.id && linkId ? `K${linkId}` : `B${createHash("sha256").update(String(identity)).digest("hex")}`;
      parts.push(`RefId: ${refId}`);
      if (book.id) parts.push(`BookId: ${book.id}`);
      if (authors) parts.push(`Authors: ${authors}`);
      parts.push(`Year: ${year ?? "(unknown)"}`);
      if (book.publisher) parts.push(`Publisher: ${book.publisher}`);
      if (url) parts.push(`URL: ${url}`);
      if (doi) parts.push(`DOI: ${doi}`);
      const citation = composeCatalogCitation(book);
      parts.push(`Citation: ${citation}`);
      return parts.join(" | ");
    })
    .join("\n");
}

module.exports = {
  formatCatalogBooks,
  composeCatalogCitation,
};
