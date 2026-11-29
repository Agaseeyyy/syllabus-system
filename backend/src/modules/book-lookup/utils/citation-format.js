"use strict";

// Canonical catalog citation rendering.
//
// This is the SAME bibliography form the AI reference pipeline writes into
// Section VI (`ai/references/catalog-format.composeCatalogCitation` plus
// `reference-humanizer`), kept here as a pure helper so a book a faculty
// member adds by hand from the catalog search panel produces a line that is
// byte-identical to a generated one. That matters beyond cosmetics: the
// citation verifier resolves Section VI lines back to catalog records by
// matching this rendered form, so a hand-added line in a different style
// (APA parentheses, for instance) would be flagged as ungrounded.
//
// Kept in sync with ai/references/catalog-format.js deliberately rather than
// imported: book-lookup is a lower module than ai, and the ai module would
// otherwise depend on itself through the book-lookup barrel
// (citation-registry -> book-lookup). A test pins the two renderings equal.

function authorNames(value) {
  if (Array.isArray(value)) {
    return value.map((author) => (typeof author === "string" ? author : author?.name)).filter(Boolean).join(", ");
  }
  return typeof value === "string" ? value : "";
}

const PRIVATE_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa"];
function isPrivateHostname(hostname) {
  const host = String(hostname ?? "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (host === "localhost" || host === "::1" || host === "0:0:0:0:0:0:0:1") return true;
  if (PRIVATE_HOST_SUFFIXES.some(suffix => host.endsWith(suffix))) return true;
  const octets = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!octets) return false;
  const [a, b] = octets.slice(1).map(Number);
  return a === 0 || a === 10 || a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127);
}

function firstSourceUrl(value) {
  if (!Array.isArray(value)) return undefined;
  // Same public-link rule as ai/references/catalog-format.js. A stored
  // localhost Koha URL is an ingestion artifact, not a citable locator.
  const candidates = value.flatMap(raw => {
    try {
      const parsed = new URL(String(raw));
      return /^https?:$/.test(parsed.protocol) && !isPrivateHostname(parsed.hostname) ? [{ raw: String(raw), parsed }] : [];
    } catch {
      return [];
    }
  });
  // Some records carry the identifier in the path rather than the query
  // string, so inspect both; the public-host preference still uses the query.
  const biblio = candidates.filter(candidate =>
    /(?:^|[?&/])biblionumber=\d+/i.test(`${candidate.parsed.pathname}${candidate.parsed.search}`));
  const preferred = biblio.find(candidate =>
    candidate.parsed.protocol === "https:" &&
    candidate.parsed.hostname.toLowerCase() === "library.cspc.edu.ph" &&
    /^\/cgi-bin\/koha\/opac-detail\.pl$/i.test(candidate.parsed.pathname) &&
    /(?:^|[?&])biblionumber=\d+/i.test(candidate.parsed.search));
  const fallback = biblio.find(candidate => candidate.parsed.protocol === "https:") ?? biblio[0];
  return (preferred ?? fallback)?.raw;
}

function rawDataDoi(value) {
  if (!value || typeof value !== "object") return undefined;
  return value.doi ?? value.DOI ?? value.Doi;
}

/**
 * Render a catalog record as its canonical bibliography line:
 * "Authors. Year. Title. Publisher. URL."
 * @param {object} book - catalog record (id, title, publishYear/year, authors, publisher, sourceUrls, rawData)
 * @returns {string} the citation line, ending in a period
 */
function composeCatalogCitation(book) {
  const authors = authorNames(book?.authors);
  const year = book?.publishYear ?? book?.year;
  const url = firstSourceUrl(book?.sourceUrls);
  const doi = rawDataDoi(book?.rawData);
  const link = url || (doi ? `https://doi.org/${doi}` : null);
  return [
    authors || book?.publisher || "(no author)",
    year || "(unknown year)",
    book?.title || "(untitled)",
    book?.publisher || "",
    link || "",
  ]
    // Catalog fields can carry their own trailing separator ("Willford Press,"):
    // stripping it here keeps the canonical line free of ",." mid-line, which
    // otherwise reads as an unverifiable malformed citation on re-edit.
    .map((part) => String(part).replace(/[.,;:]+\s*$/u, ""))
    .filter((part) => part !== "")
    .join(". ")
    .replace(/\.\./g, ".")
    .replace(/[.,;:]+$/, "")
    .concat(".");
}

/**
 * Table-of-contents entries kept for the search panel's preview. MARC 505
 * lists are already short; this only bounds a pathological record.
 * @param {object} book - catalog record
 * @param {number} [limit] - maximum entries
 * @returns {string[]}
 */
function tableOfContentsPreview(book, limit = 12) {
  const toc = book?.rawData?.tableOfContents;
  if (!Array.isArray(toc)) return [];
  return toc.map((entry) => String(entry ?? "").trim()).filter(Boolean).slice(0, limit);
}

/**
 * Source tags as a plain string array, tolerating a JSON column that is null
 * or holds something unexpected.
 * @param {object} book - catalog record
 * @returns {string[]}
 */
function sourceTagsOf(book) {
  return Array.isArray(book?.sourceTags) ? book.sourceTags.filter((tag) => typeof tag === "string") : [];
}

module.exports = {
  composeCatalogCitation,
  tableOfContentsPreview,
  sourceTagsOf,
};
