"use strict";

// Citation text formatting and matching for the reference-grounding checks.
// A "citation line" is one bibliographic entry as the model outputs it
// ("Authors. Year. Title. Publisher. URL.") — these helpers parse and match
// them against the catalog entries the lookupBook tool returned.

const { KOHA_TAG } = require("./constants");
const { parseFragment } = require("parse5");

// Parse a references section into citation lines (identity/formatting only —
// topic authorization never flows through this). HTML references sections
// contribute list/paragraph content under a References heading; plain text
// contributes non-markup lines.
function citationLinesFromReferenceText(referenceText) {
  const text = String(referenceText ?? "");
  if (/<h[1-6]\b|<(?:ul|ol|p)\b/i.test(text)) {
    const nodes = parseFragment(text).childNodes ?? [];
    const lines = [];
    let inReferences = !/<h[1-6]\b/i.test(text);
    const content = node => {
      let value = node.nodeName === "#text" ? node.value : "";
      for (const child of node.childNodes ?? []) value += content(child);
      const href = node.tagName === "a" && node.attrs?.find(attribute => attribute.name === "href")?.value;
      return href && !value.includes(href) ? `${value} ${href}` : value;
    };
    const collect = node => {
      if (/^h[1-6]$/.test(node.tagName ?? "")) {
        inReferences = /references|bibliography/i.test(content(node).trim());
      } else if (inReferences) {
        if (node.tagName === "li" || node.tagName === "p") lines.push(content(node).trim());
        else for (const child of node.childNodes ?? []) collect(child);
      } else {
        for (const child of node.childNodes ?? []) collect(child);
      }
    };
    for (const node of nodes) collect(node);
    return lines.filter(line => line.length > 25);
  }
  return text
    .split("\n")
    .map((line) => line.trim())
    // HTML lines (categorized reference sections carry <h4>/<li> markup)
    // are not citation lines. Plain bibliographic lines only.
    .filter((line) => line.length > 25 && !new RegExp("<h[1-6]|<li|<ul|<p[ >]").test(line));
}

// Edit only bibliographic entries, never the neighboring Tools group. The
// planner and all adapters use this same rendering path.
function updateBibliographyText(text, { remove = [], add = [] } = {}) {
  const value = String(text ?? "");
  if (!/<(?:ul|ol|p|h[1-6])\b/i.test(value)) {
    if (!remove.length && !add.length) return value;
    return [...value.split("\n").filter(line => !remove.includes(line.trim())), ...add].join("\n").trim();
  }
  if (!remove.length && !add.length) return value;
  const { serialize } = require("parse5");
  const root = parseFragment(value);
  const textOf = node => {
    const content = node.nodeName === "#text" ? node.value : (node.childNodes ?? []).map(textOf).join("");
    const href = node.tagName === "a" && node.attrs?.find(attr => attr.name === "href")?.value;
    return href && !content.includes(href) ? `${content} ${href}` : content;
  };
  let inReferences = !/<h[1-6]\b/i.test(value);
  let referenceList = null;
  const visit = node => {
    for (const child of [...(node.childNodes ?? [])]) {
      if (/^h[1-6]$/.test(child.tagName ?? "")) inReferences = /references|bibliography/i.test(textOf(child));
      if (inReferences && ["ul", "ol"].includes(child.tagName)) referenceList = child;
      if (inReferences && ["li", "p"].includes(child.tagName) && remove.includes(textOf(child).trim())) {
        node.childNodes.splice(node.childNodes.indexOf(child), 1);
      } else visit(child);
    }
  };
  visit(root);
  if (add.length) {
    const escape = value => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const extra = parseFragment(`<ul>${add.map(line => `<li>${escape(line)}</li>`).join("")}</ul>`).childNodes[0];
    if (referenceList) referenceList.childNodes.push(...extra.childNodes);
    else root.childNodes.push(...parseFragment("<h4>References</h4>").childNodes, extra);
  }
  return serialize(root);
}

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
    bookId: line.match(/\| BookId: (\S+)/)?.[1]?.trim() ?? null,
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
  // Inline markup (<em>title</em>) and HTML entities (&amp;) are presentation,
  // not identity. Decode entities before stripping tags so "Routing &amp;
  // Switching" matches the catalog's "Routing & Switching" instead of leaving
  // an extra "amp" token that breaks the title/author vocabulary check.
  const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", "#39": "'", nbsp: " " };
  const decodeEntities = value => String(value).replace(/&(#?\w+);/gu, (match, name) => ENTITIES[name.toLowerCase()] ?? match);
  const normalize = value => decodeEntities(value).replace(/<[^>]*>/gu, " ").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const citation = normalize(text);
  const title = normalize(entry.title);
  const canonical = normalize(entry.citation);
  const links = decodeEntities(text).match(/https?:\/\/[^\s]+/gu) ?? [];
  if (links.some(link => !decodeEntities(entry.citation).includes(link.replace(/[.,;)]*$/u, "")))) return false;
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
  updateBibliographyText,
  normalizeTitle,
  isCitationForTitle,
  extractCatalogLinkId,
  parseCatalogEntries,
  matchesFormattedCitation,
  citationLinesFromReferenceText,
};
