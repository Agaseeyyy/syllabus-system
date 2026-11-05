"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { verifyLegacyDocument } = require("../src/modules/book-lookup/utils/legacy-document-verification");

test("legacy verification requires independent identity and a full passage match", () => {
  const passage = "A sufficiently distinctive passage about the analysis of problem solving and the investigation of cognitive processes. ".repeat(2);
  const input = { book: { title: "Problem Solving and Intelligence", sourceUrls: ["https://publisher.test/book.pdf", "https://doi.org/10.4324/9781032636696"] }, chunk: { sourceUrl: "https://publisher.test/book.pdf", content: passage }, documentBytes: Buffer.from("%PDF-example"), documentText: `Problem Solving and Intelligence 9781032636696\f${passage}\f`, authority: { title: "Problem Solving and Intelligence", doi: "10.4324/9781032636696", isbns: ["9781032636696"] } };
  assert.equal(verifyLegacyDocument(input).verified, true);
  assert.equal(verifyLegacyDocument({ ...input, authority: { ...input.authority, doi: "10.1234/wrong" } }).reason, "identifier_mismatch");
  assert.equal(verifyLegacyDocument({ ...input, authority: { ...input.authority, title: "Another book" } }).reason, "title_mismatch");
  assert.equal(verifyLegacyDocument({ ...input, documentText: `Problem Solving and Intelligence 9781032636696\f${passage} changed\f`, chunk: { ...input.chunk, content: `${passage}extra` } }).reason, "passage_not_found");
  assert.equal(verifyLegacyDocument({ ...input, documentBytes: Buffer.from("<html>listing</html>") }).reason, "invalid_document");
  assert.equal(verifyLegacyDocument({ ...input, chunk: { ...input.chunk, sourceUrl: "https://other.test/book.pdf" } }).reason, "source_mismatch");
  assert.equal(verifyLegacyDocument({ ...input, documentText: `Unrelated document\f${passage}\f` }).reason, "document_title_missing");
  assert.equal(verifyLegacyDocument({ ...input, documentText: `Problem Solving and Intelligence\f${passage}\f` }).reason, "document_identifier_missing");
  assert.equal(verifyLegacyDocument({ ...input, chunk: { ...input.chunk, content: "Short passage" } }).reason, "passage_not_found");
  const conflicting = { ...input, book: { ...input.book, sourceUrls: [input.chunk.sourceUrl, "https://doi.org/10.1234/wrong"] } };
  assert.equal(verifyLegacyDocument(conflicting).reason, "identifier_mismatch");
});
