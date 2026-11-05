"use strict";

// Public interface of the ai module. Other modules and scripts must import
// through this barrel — never from ai.service / utils/* / references/*
// directly — so ai internals can move without breaking consumers.
// Route mounting (ai.routes.js) is wired by src/routes, not here.

const { generateSyllabusSuggestion } = require("./ai.service");
const proposalService = require("./generation/proposal-service");
const deltaValidator = require("./generation/delta-validator");
const intentResolver = require("./generation/intent-resolver");
const deltaMerger = require("./generation/delta-merger");
const { contentNodes } = require("./generation/content-edit");
// Public citation-binding contract validators (plan §3 ownership: syllabus
// consumes exported AI validators, never deep AI internals).
const topicCitationBindings = require("./references/topic-citation-bindings");
const { topicSnapshotHash } = require("./references/plan-topics");

module.exports = {
  generateSyllabusSuggestion,
  proposalService,
  deltaValidator,
  intentResolver,
  deltaMerger,
  contentNodes,
  topicCitationBindings,
  topicSnapshotHash,
  ...require("./references/topic-citation-state"),
  validateBibliographyPolicy: require("./references/citation-policy").validateBibliographyPolicy,
  reviewDocumentOperations: require("./generation/operation-review").reviewDocumentOperations,
  operationReviewMetadata: require("./generation/operation-executor").operationReviewMetadata,
};
