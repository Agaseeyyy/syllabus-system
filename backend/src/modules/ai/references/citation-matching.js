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
 * Whether a citation line and a catalog title refer to the same book.
 * "Authors. Year. Title. Publisher." lines embed the title, so exact-segment
 * matching is too strict — bidirectional substring containment is required.
 * @param {string} citationLine - raw output line
 * @param {string} catalogTitle - title as the tool returned it
 * @returns {boolean}
 */
function isCitationForTitle(citationLine, catalogTitle) {
  const normalizedLine = normalizeTitle(citationLine);
  const normalizedTitle = normalizeTitle(catalogTitle).slice(0, 40);
  if (!normalizedLine || !normalizedTitle) return false;
  return (
    normalizedLine.includes(normalizedTitle) ||
    normalizedTitle.includes(normalizedLine.slice(0, 40))
  );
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
  return {
    title,
    citation: line.match(/\| Citation: ([^|]+)/)?.[1]?.trim() ?? null,
    link: line.match(/\| URL: (\S+)/)?.[1] || line.match(/\| DOI: (\S+)/)?.[1] || null,
    isKoha: new RegExp(KOHA_TAG, "i").test(sourceTags),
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

module.exports = {
  normalizeTitle,
  isCitationForTitle,
  extractCatalogLinkId,
  parseCatalogEntry,
  parseCatalogEntries,
};
