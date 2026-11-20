"use strict";

// Reference-grounding domain for the ai module: catalog search tool,
// citation formatting, verification, and deterministic repair.

const { createLookupBookTool, isReferenceLikeEntry, MAX_BOOK_SEARCHES, anchoredTopicTexts, isFreeOfInstructionBleed } = require("./catalog-search-tool");
const { verifyReferencesCoverage, findOutOfWindowCitations } = require("./reference-verification");
const { repairReferencesFromCatalog, findSubjectAnchoredEntries } = require("./reference-repair");
const { parseCatalogEntries, citationLinesFromReferenceText, joinReferenceLines, REFERENCE_CELL_SEPARATOR } = require("./citation-matching");
const { planWeeklyCitations } = require("./topic-citation-planner");

module.exports = {
  planWeeklyCitations,
  MAX_BOOK_SEARCHES,
  createLookupBookTool,
  isReferenceLikeEntry,
  anchoredTopicTexts,
  isFreeOfInstructionBleed,
  parseCatalogEntries,
  verifyReferencesCoverage,
  findOutOfWindowCitations,
  repairReferencesFromCatalog,
  findSubjectAnchoredEntries,
  citationLinesFromReferenceText,
  joinReferenceLines,
  REFERENCE_CELL_SEPARATOR,
};
