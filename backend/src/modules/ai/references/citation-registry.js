"use strict";

const bookLookup = require("../../book-lookup");
const { citationLinesFromReferenceText, extractCatalogLinkId, matchesFormattedCitation } = require("./citation-matching");
const { composeCatalogCitation } = require("./catalog-format");
const { humanizeReferenceEntries } = require("./reference-humanizer");
const { AppError } = require("../../../shared/utils/AppError");

function catalogCitationId(book) {
  const ids = catalogCitationIds(book);
  return ids.find(id => id.startsWith("b:")) ?? ids[0] ?? `book:${book.id}`;
}

function catalogCitationIds(book) {
  const ids = (book.sourceUrls ?? []).map(extractCatalogLinkId).filter(Boolean);
  const doi = book.rawData?.doi ?? book.rawData?.DOI ?? book.rawData?.Doi;
  if (doi) ids.push(`d:${String(doi).replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "").replace(/\.$/, "").toLowerCase()}`);
  return [...new Set(ids)];
}

function canonicalCitation(book) {
  return humanizeReferenceEntries(composeCatalogCitation(book)).trim();
}

async function resolveCitationRegistry(referenceText, books = [], client, referenceEvidence = []) {
  const lines = citationLinesFromReferenceText(referenceText);
  const ids = [...new Set(lines.map(extractCatalogLinkId).filter(Boolean))];
  if (!lines.length) return { lines, byLine: new Map(), books: [] };
  const candidates = await bookLookup.resolveCatalogCandidates({ bookIds: [...new Set([...books.map(book => book.id), ...referenceEvidence.map(item => item.bookId).filter(Boolean)])], citationIds: ids,
    citationTexts: lines.filter(line => !extractCatalogLinkId(line) && !referenceEvidence.some(item => item.bookId && item.renderedCitation === line)) }, client);
  const byLine = new Map();
  for (const line of lines) {
    const id = extractCatalogLinkId(line);
    const explicit = referenceEvidence.filter(item => item.bookId && item.renderedCitation === line);
    const matches = candidates.filter(book => {
      if (explicit.length && !explicit.some(item => item.bookId === book.id)) return false;
      if (id && !catalogCitationIds(book).includes(id)) return false;
      const doiUrls = catalogCitationIds(book).filter(value => value.startsWith("d:")).map(value => `https://doi.org/${value.slice(2)}`);
      const citation = [composeCatalogCitation(book), ...(book.sourceUrls ?? []), ...doiUrls].join(" ");
      return matchesFormattedCitation(line, { title: book.title, year: book.publishYear, citation }) || canonicalCitation(book) === line;
    });
    if (matches.length > 1) {
      const error = new AppError(`The citation for "${matches[0].title}" resolves to multiple catalog records. Select the exact edition before continuing.`, 422);
      error.reasonCode = "CITATION_IDENTITY_AMBIGUOUS";
      error.data = { citation: line, selectedBookIds: explicit.map(item => item.bookId), candidateBookIds: matches.map(book => book.id) };
      console.warn("[ai/references] ambiguous citation identity", JSON.stringify(error.data));
      throw error;
    }
    if (explicit.length && matches.length === 0) throw new AppError(`The selected catalog record no longer matches its citation: ${line}. Regenerate references before continuing.`, 422);
    if (matches.length) byLine.set(line, matches[0]);
  }
  return { lines, byLine, books: [...new Map([...byLine.values()].map(book => [book.id, book])).values()] };
}

module.exports = { catalogCitationId, catalogCitationIds, canonicalCitation, resolveCitationRegistry };
