"use strict";

// §102 (FIX 2) — deterministic, bounded evidence handoff for the topic judge.
//
// The judge used to receive one 1600-character description window as a single
// slot, and the most topic-relevant table-of-contents heading could sit just
// beyond that cap. This module builds a COMPACT, deterministic addendum from
// fields the catalog record already owns:
//   1. the table-of-contents line / section heading closest to the week topic,
//   2. a short description window around the topic,
//   3. the pre-composed catalog citation line.
//
// Selection is pure token overlap (no model call, no state), ties break on the
// earliest record position, and every part is truncated. Adding this text never
// changes candidate identity, ranking, the evidence gate, the judge prompt or
// the judge's strict criteria — it only makes the evidence actually visible.

const { composeCatalogCitation } = require("./catalog-format");
const { createHash } = require("node:crypto");

const EVIDENCE_BOUNDS = Object.freeze({
  tocLineMax: 240,
  descriptionWindow: 400,
  descriptionStep: 200,
  citationLineMax: 240,
});

// Only trivial function words are dropped: a short content term ("CPU", "RAM")
// must still discriminate a heading, exactly as in the planner's vocabulary.
const TOKEN_STOPWORDS = new Set(["a", "an", "the", "and", "or", "of", "to", "in", "for", "with", "from", "into", "on", "at", "by", "as", "is", "are", "be", "was", "were", "this", "that", "its", "their"]);

function collapse(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

// §102 / GLM M4+M5 — bounded, boundary-respecting trim. A cut never lands
// mid-word or mid-URL: when a URL would cross the cap it is dropped as a whole
// (the identity link is never shown broken), and every remaining cut backs up
// to the last word boundary and carries a visible ellipsis. Pure/deterministic.
function boundedText(value, max, { dropCutUrl = false } = {}) {
  const text = collapse(value);
  if (text.length <= max) return text;
  let source = text;
  if (dropCutUrl) {
    const url = text.match(/https?:\/\/\S+/);
    if (url && url.index + url[0].length > max) {
      source = text.slice(0, url.index).replace(/[\s,;:]+$/, "").trimEnd();
    }
  }
  const budget = Math.max(1, max - 1); // room for the ellipsis
  if (source.length <= budget) return `${source}…`;
  const head = source.slice(0, budget);
  const boundary = Math.max(head.lastIndexOf(" "), head.lastIndexOf("/"));
  const body = (boundary > 0 ? head.slice(0, boundary) : head).trimEnd();
  return `${body || head.trimEnd()}…`;
}

function stem(word) {
  const base = String(word).replace(/'s$/, "");
  const pluralEs = base.match(/(?:s|x|z|ch|sh)es$/);
  const stripped = pluralEs ? base.slice(0, -2) : base.replace(/(?:ing|ed|s)$/, "");
  return stripped.length >= 4 ? stripped : base;
}

function tokensOf(text) {
  return new Set(collapse(text).toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(token => token.length >= 3 && !TOKEN_STOPWORDS.has(token))
    .map(stem));
}

function topicTokens(topic) {
  return [...tokensOf(topic)];
}

// Share of distinct topic terms present in the candidate text. Deterministic,
// bounded and independent of record order; ties are broken by the caller on
// the original position so the result is reproducible.
function relevance(text, terms) {
  if (!terms.length) return 0;
  const haystack = tokensOf(text);
  let hits = 0;
  for (const term of terms) if (haystack.has(term)) hits += 1;
  return hits / terms.length;
}

// Most topic-relevant table-of-contents line / section heading. The whole ToC
// may hold a dozen headings; only the single best one is handed to the judge.
function selectBestTocLine(book, topic) {
  const toc = Array.isArray(book?.rawData?.tableOfContents) ? book.rawData.tableOfContents : [];
  const terms = topicTokens(topic);
  let best = null;
  toc.forEach((entry, index) => {
    const text = boundedText(entry, EVIDENCE_BOUNDS.tocLineMax);
    if (text.length < 6) return;
    const score = relevance(text, terms);
    if (!best || score > best.score || (score === best.score && index < best.index)) best = { text, score, index };
  });
  return best?.text ?? null;
}

// Highest-scoring compact description window. A sliding step (half a window)
// keeps a topic span that straddles a window boundary visible, while the cap
// keeps the judge payload small.
function selectDescriptionWindow(book, topic) {
  const description = collapse(book?.description ?? "");
  if (!description) return null;
  const terms = topicTokens(topic);
  const { descriptionWindow, descriptionStep } = EVIDENCE_BOUNDS;
  let best = null;
  for (let start = 0; start < description.length; start += descriptionStep) {
    const text = boundedText(description.slice(start, start + descriptionWindow), descriptionWindow);
    const score = relevance(text, terms);
    if (!best || score > best.score || (score === best.score && start < best.start)) best = { text, score, start };
  }
  return best?.text ?? null;
}

// The pre-composed citation line is already a verified identity/format contract
// (catalog-format.js); the judge sees it as data, never as an instruction.
function citationLine(book) {
  if (!book) return null;
  return boundedText(composeCatalogCitation(book), EVIDENCE_BOUNDS.citationLineMax, { dropCutUrl: true }) || null;
}

/**
 * Build the bounded evidence addendum for one catalog candidate against one
 * required topic. Every field comes from the record itself; nothing is inferred.
 * @param {object} book - catalog record (authors/description/rawData/sourceUrls)
 * @param {string} topic - the week/component phrase the candidate is judged for
 * @returns {{tocLine: string|null, descriptionWindow: string|null, citationLine: string|null, lines: string[]}}
 */
function buildEvidenceAddendum(book, topic) {
  const tocLine = selectBestTocLine(book, topic);
  const descriptionWindow = selectDescriptionWindow(book, topic);
  const citation = citationLine(book);
  const lines = [];
  if (tocLine) lines.push(`Contents: ${tocLine}`);
  if (descriptionWindow) lines.push(`Description: ${descriptionWindow}`);
  if (citation) lines.push(`Citation: ${citation}`);
  return { tocLine, descriptionWindow, citationLine: citation, lines };
}

// §117 — judge-time oracle evidence. This is the ONLY place a retrieved
// external line is shaped into a judge-readable record: the verbatim text, a
// deterministic id/content hash and the structured provenance block travel
// together. The §112 criteria, the evidence gate and the §76 selector are not
// touched; an oracle record is an ordinary evidence record with a `provenance`
// field the reviewer can display and the judge can read as data.
function oracleEvidenceId(provenance, text) {
  return `o_${createHash("sha256").update(`${provenance?.sourceUrl ?? ""}\u0000${String(text ?? "").slice(0, 400)}`)
    .digest("hex").slice(0, 16)}`;
}

function withOracleProvenance(record, provenance) {
  if (!record || !provenance) return record;
  return {
    ...record,
    evidenceId: record.evidenceId ?? oracleEvidenceId(provenance, record.text),
    contentHash: createHash("sha256").update(`oracle\u0000${provenance.sourceUrl ?? ""}\u0000${String(record.text ?? "")}`)
      .digest("hex").slice(0, 24),
    provenance: {
      sourceUrl: provenance.sourceUrl ?? null,
      method: provenance.method ?? null,
      license: provenance.license ?? null,
      retrievedAt: provenance.retrievedAt ?? null,
      matchedIdentity: provenance.matchedIdentity ?? null,
      pageIdentity: provenance.pageIdentity ?? null,
      checksum: provenance.checksum ?? null,
    },
  };
}

module.exports = {
  EVIDENCE_BOUNDS,
  buildEvidenceAddendum,
  selectBestTocLine,
  selectDescriptionWindow,
  citationLine,
  oracleEvidenceId,
  withOracleProvenance,
};
