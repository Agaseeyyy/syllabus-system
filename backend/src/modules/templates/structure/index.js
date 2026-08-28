const {
  initializeSyllabusContent,
} = require("./content-initializer");
const {
  applyCourseMetadataToContents,
  buildExactCourseMetadataValues,
  inferCourseMetadataByVariableName,
  isCourseMetadataVariable,
} = require("./course-metadata");
const {
  getEditableContentFields,
  isTemplateControlField,
} = require("./field-helpers");
const {
  reconcileExtractedStructureWithLockedFields,
} = require("./locked-fields");
const {
  prefillSelectedProgramOutcomesInContents,
  reconcileImportedProgramOutcomes,
} = require("./program-outcomes");
const {
  validateTemplateData,
} = require("./validator");

module.exports = {
  applyCourseMetadataToContents,
  buildExactCourseMetadataValues,
  getEditableContentFields,
  inferCourseMetadataByVariableName,
  initializeSyllabusContent,
  isCourseMetadataVariable,
  isTemplateControlField,
  prefillSelectedProgramOutcomesInContents,
  reconcileImportedProgramOutcomes,
  reconcileExtractedStructureWithLockedFields,
  validateTemplateData,
};
