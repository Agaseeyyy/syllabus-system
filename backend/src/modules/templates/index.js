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
  isAiEnabledVariable,
  isAiEnabledLoop,
  editableLoopFields,
  isLoopFullyLocked,
  isOutcomeBearingLoop,
  isAlignmentStructuralLoop,
  isLearningPlanLoop,
  learningPlanColumnRoles,
  fieldByMeaning,
} = require("./utils/ai-template-schema");
const { poAnchorText } = require("./structure/program-outcomes");
const {
  isAnchorBasedLoop,
  findAnchorField,
} = require("./structure/anchor-detection");
const {
  TERM_WEEKS,
  ROW_TYPE_FIELD,
  NORMAL_WEEK_ROW_TYPE,
  CARE_WEEK_ROW_TYPE,
} = require("./utils/constants");
const { fillEmptyWithPlaceholders, stripUnresolvedPlaceholders } = require("./utils/build-placeholder-contents");
const { normalizeProgramPoCoContents } = require("./structure/rendering");
const templateCrudService = require("./template.service");
const templateAnalysisService = require("./template-analysis.service");
const templateCompileService = require("./template-compile.service");
const { generateTemplateDocument } = require("./template-export.service");
const renderCache = require("./render-cache");
const { structureFingerprint } = require("./structure/fingerprint");

// Public template-management facade: CRUD + previews (template.service),
// analysis (template-analysis.service), compile (template-compile.service),
// and document export (template-export.service). Consumers use the named
// templateService object; each function stays in its owning service.
const {
  initializeSyllabusContent,
  prefillSelectedProgramOutcomesInContents,
  reconcileImportedProgramOutcomes,
  applyCourseMetadataToContents,
  validateTemplateData,
} = require("./structure");
const {
  findProgramOutcomesInLockedFields,
  startsWithOutcomeLabel,
  DOC_LOOP_ROWS_PREFIX,
} = require("./utils/parse-program-outcomes");
const { extractSemanticStructure } = require("./docx/semantic-extractor");
const { isManagedField, normalizeValueSources, getTemplateReadiness } = require("./structure/value-sources");
const { allowsIndependentWeeklySources } = require("./structure/semantic-mappings");

module.exports = {
  allowsIndependentWeeklySources,
  isManagedField,
  normalizeValueSources,
  getTemplateReadiness,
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
  isAiEnabledVariable,
  isAiEnabledLoop,
  editableLoopFields,
  isLoopFullyLocked,
  isOutcomeBearingLoop,
  isAlignmentStructuralLoop,
  isLearningPlanLoop,
  // Learning-plan column roles, resolved from actual template fields
  learningPlanColumnRoles,
  fieldByMeaning,
  // Outcome anchoring
  poAnchorText,
  isAnchorBasedLoop,
  findAnchorField,
  // Term settings
  TERM_WEEKS,
  // Care-week row vocabulary consumed by AI update validation
  ROW_TYPE_FIELD,
  NORMAL_WEEK_ROW_TYPE,
  CARE_WEEK_ROW_TYPE,
  // Content initialization, rendering, and placeholder filling
  fillEmptyWithPlaceholders,
  stripUnresolvedPlaceholders,
  normalizeProgramPoCoContents,
  initializeSyllabusContent,
  prefillSelectedProgramOutcomesInContents,
  reconcileImportedProgramOutcomes,
  applyCourseMetadataToContents,
  validateTemplateData,
  findProgramOutcomesInLockedFields,
  startsWithOutcomeLabel,
  DOC_LOOP_ROWS_PREFIX,
  // ONLYOFFICE native document extraction, adapted for template analysis/import
  extractSemanticStructure,
  // Rendered-document disk cache (syllabus PDF preview layer) + fingerprint
  renderCache,
  structureFingerprint,
};

// Assemble the template-management facade at the public boundary. Each
// member stays defined in its owning service file.
const templateService = {
  ...templateCrudService,
  analyzeTemplate: templateAnalysisService.analyzeTemplate,
  analyzeTemplateById: templateAnalysisService.analyzeTemplateById,
  spotClassifyTemplateBlock: templateAnalysisService.spotClassifyTemplateBlock,
  compileTemplate: templateCompileService.compileTemplate,
  applyClassificationToTemplate: templateCompileService.applyClassificationToTemplate,
  generateTemplateDocument,
};

module.exports.templateService = templateService;
