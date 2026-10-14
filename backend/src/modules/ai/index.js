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

module.exports = {
  generateSyllabusSuggestion,
  proposalService,
  deltaValidator,
  intentResolver,
  deltaMerger,
  contentNodes,
  reviewDocumentOperations: require("./generation/operation-review").reviewDocumentOperations,
  operationReviewMetadata: require("./generation/operation-executor").operationReviewMetadata,
};
