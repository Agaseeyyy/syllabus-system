"use strict";

const { createHash } = require("node:crypto");

// Formats catalog search results for the lookupBook tool output. The format
// is a contract: the AI prompt orders the model to copy the pre-composed
// "Citation:" line verbatim into the reference list, and the grounding
// checks (citation-matching.js) parse these exact field markers back out.
// Selection beats generation for flash-class models — a pre-composed
// bibliographic line is transcribed faithfully where a model-composed one
// gets paraphrased or invented.

// Catalog records can carry several provenance URLs for the same item: an
// ingestion-time localhost Koha link plus the public OPAC link, or a DOI-only
// record. A syllabus citation must never point at a machine-local host, so the
// choice is made here once: public CSPC OPAC first, another public
// biblionumber link second, then the caller's DOI fallback. No URL is invented
// and no database row is rewritten.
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
function publicHttpUrl(value) {
  try {
    const parsed = new URL(String(value));
    return /^https?:$/.test(parsed.protocol) && !isPrivateHostname(parsed.hostname) ? parsed : null;
  } catch {
    return null;
  }
}
function sourceUrlForCitation(value) {
  if (!Array.isArray(value)) return undefined;
  const candidates = value.flatMap(raw => {
    const parsed = publicHttpUrl(raw);
    return parsed ? [{ raw: String(raw), parsed }] : [];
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
  const rawDataDoi = (value) => {
    if (!value || typeof value !== "object") return undefined;
    return value.doi ?? value.DOI ?? value.Doi;
  };
  const authors = authorNames(book.authors);
  const year = book.publishYear ?? book.year;
  const url = sourceUrlForCitation(book.sourceUrls);
  const doi = rawDataDoi(book.rawData);
  const link = url || (doi ? `https://doi.org/${doi}` : null);
  return [
    authors || book.publisher || "(no author)",
    year || "(unknown year)",
    book.title || "(untitled)",
    book.publisher || "",
    link || "",
  ]
    // Catalog fields can carry their own trailing separator ("Willford Press,"):
    // stripping it here keeps the canonical line free of ",." mid-line, which
    // otherwise reads as an unverifiable malformed citation on re-edit. Kept in
    // sync with book-lookup/utils/citation-format.js (a test pins them equal).
    .map((part) => String(part).replace(/[.,;:]+\s*$/u, ""))
    .filter((s) => s !== "")
    .join(". ")
    .replace(/\.\./g, ".")
    .replace(/[.,;:]+$/, "")
    .concat(".");
}

/**
 * The RefId a lookupBook result showed for this record. Derived, not stored, so
 * a model-authored source binding can be resolved back to the exact retained
 * record using the same function that produced the handle the model copied.
 * @param {object} book - catalog record (with id, sourceUrls, rawData, authors)
 * @returns {string} RefId shown in tool output
 */
function catalogRefId(book) {
  const authorNames = (value) =>
    Array.isArray(value)
      ? value.map((a) => (typeof a === "string" ? a : a?.name)).filter(Boolean).join(", ")
      : typeof value === "string"
        ? value
        : "";
  const firstSourceUrl = (value) => (Array.isArray(value) ? value.find(url => /biblionumber=\d+/.test(String(url))) ?? value.find(Boolean) : undefined);
  const rawDataDoi = (value) => {
    if (!value || typeof value !== "object") return undefined;
    return value.doi ?? value.DOI ?? value.Doi;
  };
  const url = firstSourceUrl(book.sourceUrls);
  const linkId = url ? String(url).match(/biblionumber=(\d+)/i)?.[1] ?? null : null;
  const identity = book.id || rawDataDoi(book.rawData) || url ||
    JSON.stringify([book.title, authorNames(book.authors), book.publishYear ?? book.year, book.publisher]);
  return !book.id && linkId ? `K${linkId}` : `B${createHash("sha256").update(String(identity)).digest("hex")}`;
}

/**
 * Render catalog books as lookupBook tool output: one "SOURCE: … | 1. Title: …"
 * line per book, each carrying a ready-to-copy Citation line.
 * @param {Array<object>} books - prisma book rows (with authors, sourceTags, sourceUrls)
 * @returns {string} newline-joined lines, "" for an empty pool
 */
// One record's tool-output block for the given 1-based position. Rendered
// independently of the list so the evidence projection can attach to real
// per-record boundaries even when a bibliographic field contains a newline
// (a record may span several physical lines; all of them belong to it).
function catalogBookLine(book, index) {
  // Book table exposes the true publication year as publishYear (no
  // "year" column); sourceUrls is a JSON array; doi lives in rawData.
  const authorNames = (value) =>
    Array.isArray(value)
      ? value.map((a) => (typeof a === "string" ? a : a?.name)).filter(Boolean).join(", ")
      : typeof value === "string"
        ? value
        : "";
  const rawDataDoi = (value) => {
    if (!value || typeof value !== "object") return undefined;
    return value.doi ?? value.DOI ?? value.Doi;
  };
  const authors = authorNames(book.authors);
  const year = book.publishYear ?? book.year;
  const url = sourceUrlForCitation(book.sourceUrls);
  const doi = rawDataDoi(book.rawData);
  const tags = Array.isArray(book.sourceTags) ? book.sourceTags : [];
  const parts = [
    `SOURCE: ${tags.length > 0 ? tags.join("+") : "UNKNOWN"}`,
    `${index + 1}. Title: ${book.title || "(untitled)"}`,
  ];
  // Supplementary IDs must survive reordering and multiple tool calls.
  // Per-call B1/B2 IDs resolved to whichever search happened last.
  // Koha links can be shared by imported rows with conflicting ISBNs.
  // Selection identifies the database record, never an arbitrary link alias.
  const refId = catalogRefId(book);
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
}

function formatCatalogBooks(books) {
  if (!Array.isArray(books) || books.length === 0) return "";
  return books.map((book, index) => catalogBookLine(book, index)).join("\n");
}

// ---------------------------------------------------------------------------
// Evidence preview (catalog-assisted block drafting only).
//
// The binding mismatch measured in the 2026-11-06 live run: the drafting model
// saw titles and bibliographic fields only, while the assessor later judged
// the same records' description/TOC text — so bindings were proposed from
// titles alone. These helpers project each record's own retained metadata
// into the tool result. They change ONLY the model-facing display: candidate
// identity, ordering, limits and the server-owned records are untouched, and
// nothing here performs a search, fetch or model call.

// Documented display bounds, chosen from the retained fixture sizes (the live
// run's three searches returned 14/12/8 record lines of ~530 chars each):
// 400 chars per record keeps a record's evidence near its own line size, and
// 4800 chars per tool result bounds the worst (14-record) result near +65%.
const CATALOG_EVIDENCE_LIMITS = Object.freeze({
  perRecord: 400,
  totalPerResult: 4800,
  // Below this the excerpt would be a misleading stub; the record is reported
  // as budget-omitted instead.
  minimumShow: 80,
});

// Function words never make a contents entry "relevant to the query": "Back
// matter and index" must not outrank a silent entry because of its "and".
const EVIDENCE_QUERY_STOPWORDS = new Set(["and", "or", "the", "of", "to", "in", "for", "with", "from", "into", "a", "an", "on", "at", "by"]);

// Evidence text is untrusted record data rendered on its own line. Collapse it
// to one line and neutralize the one pattern that could make a parser read it
// as a new catalog entry (`N. Title:` is the entry anchor in
// citation-matching.parseCatalogEntry), so evidence can never inject a record
// or a citation.
function sanitizeEvidenceText(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\d+\.\s*Title\s*:/gi, "Title:");
}

// Which record-owned text to show, deterministic and query-preferential:
// contents entries mentioning the query, else the description window
// mentioning it most, else the description head, else the contents head.
// Scoring only chooses WHICH owned text is displayed — it never affects
// candidate identity, ordering or selection. Both sides tokenize
// identically (lowercased, split on non-alphanumerics, whole-token match),
// so a query term delimited by punctuation ("(sorting)", "Number-Base")
// matches, and a query word never earns credit inside an unrelated longer
// word ("sort" does not match "sorting" or "resorting").
function evidenceTextForBook(book, queryWords) {
  const toc = Array.isArray(book?.rawData?.tableOfContents)
    ? book.rawData.tableOfContents.map((entry) => String(entry ?? "").trim()).filter((entry) => entry.length >= 6)
    : [];
  const description = String(book?.description ?? "").trim();
  if (!toc.length && !description) return null;
  const score = (text) => {
    const tokens = new Set(String(text ?? "").toLowerCase().split(/[^a-z0-9']+/u));
    return queryWords.reduce((total, word) => total + (tokens.has(word) ? 1 : 0), 0);
  };
  if (toc.length) {
    const ranked = toc.map((entry, index) => ({ entry, index, score: score(entry) }))
      .sort((left, right) => right.score - left.score || left.index - right.index);
    if (ranked[0].score > 0) return { basis: "catalog contents", text: ranked.map((item) => item.entry).join(" -- ") };
  }
  if (description) {
    // Prefer the window that mentions the query most; ties keep the earliest.
    const windows = [];
    for (let start = 0; start < description.length; start += CATALOG_EVIDENCE_LIMITS.perRecord) {
      windows.push(description.slice(start, start + CATALOG_EVIDENCE_LIMITS.perRecord));
    }
    const ranked = windows.map((text, index) => ({ text, index, score: score(text) }))
      .sort((left, right) => right.score - left.score || left.index - right.index);
    return { basis: "catalog description", text: ranked[0].text };
  }
  if (toc.length) return { basis: "catalog contents", text: toc.join(" -- ") };
  return { basis: "catalog description", text: description };
}

/**
 * One "Evidence (…)" segment per record, composed from real per-record
 * boundaries: each record's complete block (which may span several physical
 * lines when a bibliographic field contains a newline) keeps all of its
 * lines together, keeps its 1-based numbering, and owns the evidence line
 * that follows it. Missing evidence is explicit ("none available"), and a
 * record skipped because this result's budget ran out says so — an omitted
 * excerpt is never described as nonexistent. Only the model-facing
 * projection is shortened; the server-owned record is unchanged, and the
 * legacy formatter's bytes and contract are untouched.
 * @param {Array<object>} books - same prisma rows formatCatalogBooks takes
 * @param {{query?: string, perRecordLimit?: number, totalLimit?: number}} [options]
 * @returns {string} record blocks each followed by their evidence segment
 */
function formatCatalogBooksWithEvidence(books, options = {}) {
  if (!Array.isArray(books) || books.length === 0) return "";
  const perRecordLimit = options.perRecordLimit ?? CATALOG_EVIDENCE_LIMITS.perRecord;
  const totalLimit = options.totalLimit ?? CATALOG_EVIDENCE_LIMITS.totalPerResult;
  const queryWords = [...new Set(String(options.query ?? "").toLowerCase()
    .split(/[^a-z0-9']+/u).filter((word) => word.length >= 3 && !EVIDENCE_QUERY_STOPWORDS.has(word)))];
  const out = [];
  let remaining = totalLimit;
  books.forEach((book, index) => {
    // The record's own render, not a line split of the combined output: a
    // multiline field stays inside its owning record's block.
    out.push(catalogBookLine(book, index));
    const found = evidenceTextForBook(book, queryWords);
    if (!found) {
      out.push("Evidence: none available in this request's retained records.");
      return;
    }
    if (remaining < CATALOG_EVIDENCE_LIMITS.minimumShow) {
      out.push("Evidence: omitted — this result's evidence budget is exhausted; the record keeps its full server-side metadata.");
      return;
    }
    const text = sanitizeEvidenceText(found.text);
    const cap = Math.min(perRecordLimit, remaining);
    const truncated = text.length > cap;
    const suffix = truncated ? "…" : "";
    const shown = truncated ? text.slice(0, Math.max(0, cap - suffix.length)) : text;
    remaining -= shown.length + suffix.length;
    out.push(`Evidence (${found.basis}): ${shown}${suffix}`);
  });
  return out.join("\n");
}

module.exports = {
  catalogRefId,
  formatCatalogBooks,
  composeCatalogCitation,
  formatCatalogBooksWithEvidence,
  sanitizeEvidenceText,
  CATALOG_EVIDENCE_LIMITS,
};
