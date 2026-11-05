"use strict";

// Pure provenance classification for retrieval candidates — the ONE validator
// every consumer shares: candidate construction, duplicate-selection
// eligibility (rag.js dedup), and final source consumption in the citation
// planner. A classification answers "can this passage be traced to the book
// it claims" without touching the database, so it can run anywhere.
//
// Three provable states (plan §B):
//  - identified_page: a fetched page whose citation_isbn metadata matched this
//    book, whose source URL is bound to the book, and whose chunk hash equals
//    the stored content hash. Page identity does not establish book-text type.
//  - catalog_description: byte-containment of the passage inside the book's
//    stored catalog description/ToC text. Metadata support, not book text.
//  - unidentified: everything else (legacy scraped text, stale URLs, error
//    pages). Discovery candidate only — never relabeled as verified text.

const { createHash } = require("node:crypto");

const sha256 = value => createHash("sha256").update(String(value ?? "")).digest("hex");

function normalizeIsbn(value) {
  return String(value ?? "").replace(/[\s-]/g, "").toUpperCase();
}

// An "error page" fetched from a stale URL must never count as evidence even
// when other checks pass.
function isErrorPage(content) {
  return /^(?:\s|[#*.-])*?(?:(?:404|403)(?:\.|\s|[-:])*)?(?:page|resource)\s+not\s+found\b/i.test(String(content ?? "").slice(0, 400));
}

/**
 * Classify one retrieval candidate against its book record.
 * @param {object} candidate - { content, sourceUrl, pageIdentity }
 * @param {object} book - { isbn10, isbn13, sourceUrls, description, title }
 * @returns {{status: "identified_page"|"catalog_description"|"unidentified", reason?: string, fingerprint: string}}
 */
function classifyProvenance(candidate, book) {
  const content = String(candidate?.content ?? "");
  const fingerprintValue = sha256(JSON.stringify([
    candidate?.content ?? null,
    candidate?.sourceUrl ?? null,
    candidate?.pageIdentity ?? null,
    book?.isbn10 ?? null,
    book?.isbn13 ?? null,
  ]));
  if (!content.trim()) return { status: "unidentified", reason: "empty_content", fingerprint: fingerprintValue };
  if (isErrorPage(content)) return { status: "unidentified", reason: "error_page", fingerprint: fingerprintValue };

  const identity = candidate?.pageIdentity;
  const isbns = [book?.isbn10, book?.isbn13].filter(Boolean).map(normalizeIsbn);
  const identityIsbn = normalizeIsbn(identity?.value);
  const identityMatchesBook = identity?.version === 1 && identity?.type === "isbn" &&
    typeof identity.value === "string" && identity.value.length > 0 &&
    isbns.includes(identityIsbn);
  const urlBound = typeof candidate?.sourceUrl === "string" && candidate.sourceUrl.trim().length > 0 &&
    Array.isArray(book?.sourceUrls) && book.sourceUrls.includes(candidate.sourceUrl);
  const hashBound = /^[a-f0-9]{64}$/.test(identity?.pageHash ?? "") &&
    identity?.chunkHash === sha256(content);

  if (identityMatchesBook && urlBound && identity.sourceUrl === candidate.sourceUrl && hashBound) {
    return { status: "identified_page", fingerprint: fingerprintValue };
  }

  // Description containment: the passage must appear verbatim inside the
  // book's stored catalog description (already whitespace-normalized on both
  // sides). A URL attached to a chunk says where text was FETCHED, not that
  // the page described this book — containment is what makes it metadata.
  const description = String(book?.description ?? "");
  if (description) {
    const normalize = value => String(value).replace(/\s+/g, " ").trim();
    if (normalize(description).includes(normalize(content))) {
      return { status: "catalog_description", fingerprint: fingerprintValue };
    }
  }
  return {
    status: "unidentified",
    reason: urlBound ? undefined : "stale_source_url",
    fingerprint: fingerprintValue,
  };
}

module.exports = { classifyProvenance, sha256, isErrorPage, normalizeIsbn };
