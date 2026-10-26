"use strict";

// Reference-grounding domain for the ai module: catalog search tool,
// citation formatting, verification, and deterministic repair.

const { createLookupBookTool, isReferenceLikeEntry, MAX_BOOK_SEARCHES, anchoredTopicTexts, isFreeOfInstructionBleed } = require("./catalog-search-tool");
const { verifyReferencesCoverage, findOutOfWindowCitations } = require("./reference-verification");
const { repairReferencesFromCatalog } = require("./reference-repair");
const { parseCatalogEntries } = require("./citation-matching");

module.exports = {
  MAX_BOOK_SEARCHES,
  createLookupBookTool,
  isReferenceLikeEntry,
  anchoredTopicTexts,
  isFreeOfInstructionBleed,
  parseCatalogEntries,
  verifyReferencesCoverage,
  findOutOfWindowCitations,
  repairReferencesFromCatalog,
};
