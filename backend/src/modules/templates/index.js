"use strict";

// Public interface of the templates module. Other modules must import
// through this barrel — never from template.service / structure/* / utils/*
// directly — so templates internals can move without breaking consumers.
// Route mounting (template.routes.js) is wired by src/routes, not here.

const {
  lockedFieldNames,
  editableVariableNames,
  editableLoops,
  buildGeminiResponseSchema,
  buildJsonShapeGuide,
  buildZodSchema,
  assertSchemaNotEmpty,
  coerceAiStringsFromStructure,
  getLoopArrayBounds,
  richTextVariableNames,
  isAiEnabledVariable,
  isAiEnabledLoop,
  editableLoopFields,
  isLoopFullyLocked,
  isOutcomeBearingLoop,
  isAlignmentStructuralLoop,
  isLearningPlanStructuralLoop,
} = require("./utils/ai-template-schema");
const { poAnchorText } = require("./structure/program-outcomes");
const {
  isAnchorBasedLoop,
  findAnchorField,
} = require("./structure/anchor-detection");
const { TERM_WEEKS } = require("./utils/constants");

module.exports = {
  // Template schema knowledge consumed by the ai module
  lockedFieldNames,
  editableVariableNames,
  editableLoops,
  buildGeminiResponseSchema,
  buildJsonShapeGuide,
  buildZodSchema,
  assertSchemaNotEmpty,
  coerceAiStringsFromStructure,
  getLoopArrayBounds,
  richTextVariableNames,
  isAiEnabledVariable,
  isAiEnabledLoop,
  editableLoopFields,
  isLoopFullyLocked,
  isOutcomeBearingLoop,
  isAlignmentStructuralLoop,
  isLearningPlanStructuralLoop,
  // Outcome anchoring
  poAnchorText,
  isAnchorBasedLoop,
  findAnchorField,
  // Term settings
  TERM_WEEKS,
};
