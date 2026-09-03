"use strict";

// Public interface of the book-lookup module.
//
// Other modules (book-sync) must import through this barrel — never reach
// into infrastructure/integrations/utils directly — so book-lookup internals
// can move without breaking consumers (see backend/eslint.config.mjs).

const { searchBooks, getBookById } = require("./book-lookup.service");
const {
  ingestBookContent,
  searchChunks,
  getBookChunks,
  deleteBookChunks,
} = require("./lib/rag");
const { embedTexts, embedOne } = require("./lib/embedding.model");
const {
  findBooksMissingEmbeddings,
  updateBookEmbedding,
  updateAuthorEmbedding,
  findBooksByVectorSimilarity,
  vectorToString,
} = require("./embedding.repository");
const {
  downloadPdf,
  extractTextFromPdf,
  extractTextFromHtml,
  extractTextFromUrl,
  extractDescriptionFromHtml,
  isBotChallenge,
  isWalledHost,
  fetchWithTimeout,
} = require("./lib/content-scraper");
const { chunkText, splitIntoChunks } = require("./utils/text-chunker");
const {
  DEFAULT_EMBEDDING_MODEL,
  EMBEDDING_DIMENSIONS,
  DEFAULT_MAX_RESULTS,
  MAX_MAX_RESULTS,
  CHUNK_SIZE,
  CHUNK_OVERLAP,
  DESCRIPTION_FIRST_MIN_CHARS,
} = require("./utils/constants");

module.exports = {
  searchBooks,
  getBookById,
  ingestBookContent,
  searchChunks,
  getBookChunks,
  deleteBookChunks,
  embedTexts,
  embedOne,
  findBooksMissingEmbeddings,
  updateBookEmbedding,
  updateAuthorEmbedding,
  findBooksByVectorSimilarity,
  vectorToString,
  downloadPdf,
  extractTextFromPdf,
  extractTextFromHtml,
  extractTextFromUrl,
  extractDescriptionFromHtml,
  isBotChallenge,
  isWalledHost,
  fetchWithTimeout,
  chunkText,
  splitIntoChunks,
  DEFAULT_EMBEDDING_MODEL,
  EMBEDDING_DIMENSIONS,
  DEFAULT_MAX_RESULTS,
  MAX_MAX_RESULTS,
  CHUNK_SIZE,
  CHUNK_OVERLAP,
  DESCRIPTION_FIRST_MIN_CHARS,
};
