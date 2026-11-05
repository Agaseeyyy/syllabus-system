"use strict";

const { createHash } = require("node:crypto");

// Offline trial only. The caller must obtain DOI metadata independently from
// the document and extract text from the exact bytes supplied here.
function verifyLegacyDocument({ book, chunk, documentBytes, documentText, authority }) {
  const normalize = value => String(value ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const doi = value => String(value ?? "").toLowerCase().replace(/^https?:\/\/(?:dx\.)?doi\.org\//, "").replace(/[.\s]+$/, "");
  const fail = reason => ({ verified: false, reason });
  if (!Buffer.isBuffer(documentBytes) || documentBytes.length < 5 || documentBytes.length > 30_000_000 || documentBytes.subarray(0, 5).toString() !== "%PDF-") return fail("invalid_document");
  if (!book?.title || !Array.isArray(book.sourceUrls) || !chunk?.sourceUrl || !book.sourceUrls.includes(chunk.sourceUrl)) return fail("source_mismatch");
  const identifiers = book.sourceUrls.map(doi).filter(value => /^10\.\d{4,9}\//.test(value));
  if (!authority?.doi || !identifiers.includes(doi(authority.doi))) return fail("identifier_mismatch");
  const title = normalize(book.title);
  if (title.length < 15 || title !== normalize(authority.title)) return fail("title_mismatch");
  const pages = String(documentText ?? "").split("\f");
  const opening = normalize(pages.slice(0, 5).join(" "));
  if (pages.length < 2 || !opening.includes(title)) return fail("document_title_missing");
  const authorityIsbns = (authority.isbns ?? []).map(normalize).filter(value => /^(?:\d{13}|\d{9}[\dx])$/.test(value));
  if (!authorityIsbns.length || !authorityIsbns.some(value => opening.includes(value))) return fail("document_identifier_missing");
  const passage = normalize(chunk.content);
  if (passage.length < 100 || !normalize(documentText).includes(passage)) return fail("passage_not_found");
  return { verified: true, doi: doi(authority.doi), documentHash: createHash("sha256").update(documentBytes).digest("hex"), chunkHash: createHash("sha256").update(chunk.content).digest("hex"), sourceUrl: chunk.sourceUrl };
}

module.exports = { verifyLegacyDocument };
