"use strict";

// Reference-grounding domain for the ai module: catalog search tool,
// citation formatting, verification, and deterministic repair.

const { createLookupBookTool, isReferenceLikeEntry, MAX_BOOK_SEARCHES, anchoredTopicTexts, isFreeOfInstructionBleed } = require("./catalog-search-tool");
const { formatCatalogBooks } = require("./catalog-format");
const { verifyReferencesCoverage } = require("./reference-verification");
const { repairReferencesFromCatalog } = require("./reference-repair");
const { parseCatalogEntries } = require("./citation-matching");

module.exports = {
  MAX_BOOK_SEARCHES,
  createLookupBookTool,
  isReferenceLikeEntry,
  anchoredTopicTexts,
  isFreeOfInstructionBleed,
  formatCatalogBooks,
  parseCatalogEntries,
  verifyReferencesCoverage,
  repairReferencesFromCatalog,
};
