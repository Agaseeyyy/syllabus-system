"use strict";

// Public interface of the book-lookup module.
//
// Other modules (book-sync) must import through this barrel — never reach
// into infrastructure/integrations/utils directly — so book-lookup internals
// can move without breaking consumers (see backend/eslint.config.mjs).

const { searchBooks, getBookById, formatBookForSearch } = require("./book-lookup.service");
const { ingestBookContent, ingestIdentifiedPage, searchChunks, getChunksByIds } = require("./lib/rag");
const { discoverCandidates } = require("./lib/catalog-evidence");
const { classifyProvenance } = require("./utils/evidence-provenance");
const { embedTexts, embedOne } = require("./lib/embedding.model");
const {
  findBooksMissingEmbeddings,
  updateBookEmbedding,
  findBooksByVectorSimilarity,
} = require("./embedding.repository");
const {
  extractTextFromHtml,
  extractDescriptionFromHtml,
  isBotChallenge,
  isWalledHost,
  fetchWithTimeout,
} = require("./lib/content-scraper");
const { chunkText } = require("./utils/text-chunker");
const {
  DEFAULT_EMBEDDING_MODEL,
  DEFAULT_MAX_RESULTS,
  MAX_MAX_RESULTS,
  CHUNK_SIZE,
  CHUNK_OVERLAP,
  DESCRIPTION_FIRST_MIN_CHARS,
} = require("./utils/constants");

module.exports = {
  searchBooks,
  getBookById,
  formatBookForSearch,
  ingestBookContent,
  ingestIdentifiedPage,
  searchChunks,
  getChunksByIds,
  discoverCandidates,
  resolveCatalogCandidates: require("./lib/catalog-identity").resolveCatalogCandidates,
  classifyProvenance,
  embedTexts,
  embedOne,
  findBooksMissingEmbeddings,
  updateBookEmbedding,
  findBooksByVectorSimilarity,
  extractTextFromHtml,
  extractDescriptionFromHtml,
  isBotChallenge,
  isWalledHost,
  fetchWithTimeout,
  chunkText,
  DEFAULT_EMBEDDING_MODEL,
  DEFAULT_MAX_RESULTS,
  MAX_MAX_RESULTS,
  CHUNK_SIZE,
  CHUNK_OVERLAP,
  DESCRIPTION_FIRST_MIN_CHARS,
};
