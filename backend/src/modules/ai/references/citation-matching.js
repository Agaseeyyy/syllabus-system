"use strict";

// Citation text formatting and matching for the reference-grounding checks.
// A "citation line" is one bibliographic entry as the model outputs it
// ("Authors. Year. Title. Publisher. URL.") — these helpers parse and match
// them against the catalog entries the lookupBook tool returned.

const { KOHA_TAG } = require("./constants");

/**
 * Normalize a title or citation line for fuzzy matching: lowercase, strip
 * punctuation, collapse whitespace.
 * @param {string} rawText - title or citation line
 * @returns {string} normalized text
 */
function normalizeTitle(rawText) {
  return String(rawText || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Check if a citation line and a catalog title identify the same book.
 * Standard citation lines contain author, year, title, and publisher.
 * Exact string matching is too strict. The citation line must contain the catalog title.
 * The catalog title must have distinguishing content of at least 3 tokens or 15 characters.
 * QA-measured: a generic title like "Calculus" matched any citation with that word,
 * bypassed verification, and allowed 15 fabricated textbooks to pass.
 * Do not match in the reverse direction.
 * A short citation fragment found inside a longer title does not confirm identity.
 * @param {string} citationLine - raw output line
 * @param {string} catalogTitle - title returned by the catalog tool
 * @returns {boolean}
 */
function isCitationForTitle(citationLine, catalogTitle) {
  const normalizedLine = normalizeTitle(citationLine);
  const normalizedTitle = normalizeTitle(catalogTitle);
  if (!normalizedLine || !normalizedTitle) return false;
  const tokens = normalizedTitle.split(" ").filter((token) => token.length > 0);
  const hasDistinguishingContent =
    tokens.length >= 3 || normalizedTitle.replace(/\s/g, "").length >= 15;
  if (!hasDistinguishingContent) return false;
  // Check the first 40 characters of the title.
  // Library titles can include author suffixes ("Title / Author").
  // Citation lines omit these suffixes.
  // Requiring the complete title rejects grounded lines.
  // The start of the title provides the stable identifier.
  return normalizedLine.includes(normalizedTitle.slice(0, 40));
}

/**
 * Extract the exact catalog link id from a citation line: "b:<biblionumber>"
 * for KOHA OPAC URLs, "d:<doi>" for DOI links. URLs are the authoritative
 * match signal — titles can be normalized by the model, links cannot.
 * @param {string} citationLine
 * @returns {string|null} link id or null when the line carries neither
 */
function extractCatalogLinkId(citationLine) {
  const line = String(citationLine || "");
  const biblionumber = line.match(/biblionumber=(\d+)/)?.[1];
  if (biblionumber) return `b:${biblionumber}`;
  // DOIs contain dots — capture the full token, then strip one trailing period.
  const doiRaw = line.match(/(?:doi\.org\/|DOI:\s*)(\S+)/)?.[1];
  if (!doiRaw) return null;
  return `d:${doiRaw.replace(/[.]$/, "").toLowerCase()}`;
}

/**
 * Parse one lookupBook result line into a catalog entry: source, title,
 * pre-composed citation, and link. Returns null for non-entry lines.
 * Line shape (see formatCatalogBooks): "SOURCE: TAGS | 1. Title: … | … | Citation: …"
 * @param {string} toolLine - one line from a lookupBook result
 * @returns {{title: string, citation: string|null, link: string|null, isKoha: boolean}|null}
 */
function parseCatalogEntry(toolLine) {
  const line = String(toolLine || "");
  const title = line.match(/\d+\.\s*Title:\s*([^|]+)/)?.[1]?.trim();
  if (!title) return null;
  const sourceTags = line.match(/SOURCE:\s*([A-Z_+|]+?)\s*\|/)?.[1] || "";
  const yearToken = line.match(/\bYear:\s*(\d{4})\b/)?.[1];
  const refId = line.match(/\| RefId: (\S+)/)?.[1]?.trim() ?? null;
  return {
    title,
    refId,
    sourceTags: sourceTags.split("+").filter(Boolean),
    citation: line.match(/\| Citation: ([^|]+)/)?.[1]?.trim() ?? null,
    link: line.match(/\| URL: (\S+)/)?.[1] || line.match(/\| DOI: (\S+)/)?.[1] || null,
    isKoha: new RegExp(KOHA_TAG, "i").test(sourceTags),
    year: yearToken ? parseInt(yearToken, 10) : null,
  };
}

/**
 * Parse all catalog entries from the accumulated lookupBook tool outputs.
 * @param {string[]} toolTexts - raw tool result strings
 * @returns {Array<{title: string, citation: string|null, link: string|null, isKoha: boolean}>}
 */
function parseCatalogEntries(toolTexts) {
  const entries = [];
  for (const text of toolTexts ?? []) {
    for (const line of String(text).split("\n")) {
      const entry = parseCatalogEntry(line);
      if (entry) entries.push(entry);
    }
  }
  return entries;
}

// Presentation can change; the title, publication year and source facts cannot.
// Restrict vocabulary to the verified record so a matching title cannot hide
// invented coauthors, editions or publishers. Author initials are presentation.
function matchesFormattedCitation(text, entry) {
  const normalize = value => String(value).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const citation = normalize(text);
  const title = normalize(entry.title);
  const canonical = normalize(entry.citation);
  const links = String(text).match(/https?:\/\/[^\s]+/gu) ?? [];
  if (links.some(link => !entry.citation.includes(link.replace(/[.,;)]*$/u, "")))) return false;
  if (!title || !canonical || !(` ${citation} `).includes(` ${title} `)) return false;
  if (entry.year && !citation.split(" ").includes(String(entry.year))) return false;
  const allowed = new Set(canonical.split(/\s+/u));
  const authorSpan = entry.citation.split(/\.\s+(?=\d{4}|\(unknown year\))/u)[0];
  const authorTokens = normalize(authorSpan).split(/\s+/u);
  const firstAuthor = normalize(authorSpan.split(",")[0]).split(/\s+/u).filter(token => token.length > 1);
  if (firstAuthor.length && !firstAuthor.some(token => citation.split(" ").includes(token))) return false;
  authorTokens.forEach(token => allowed.add(token[0]));
  ["and", "et", "al", "n", "d"].forEach(token => allowed.add(token));
  return citation.split(/\s+/u).every(token => allowed.has(token));
}

module.exports = {
  normalizeTitle,
  isCitationForTitle,
  extractCatalogLinkId,
  parseCatalogEntries,
  matchesFormattedCitation,
};
