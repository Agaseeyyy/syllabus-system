const {
  initializeSyllabusContent,
} = require("./content-initializer");
const {
  applyCourseMetadataToContents,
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
} = require("./program-outcomes");
const {
  validateTemplateData,
} = require("./validator");

module.exports = {
  applyCourseMetadataToContents,
  getEditableContentFields,
  initializeSyllabusContent,
  isTemplateControlField,
  prefillSelectedProgramOutcomesInContents,
  reconcileExtractedStructureWithLockedFields,
  validateTemplateData,
};
