const {
  initializeSyllabusContent,
} = require("./content-initializer");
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
  getEditableContentFields,
  initializeSyllabusContent,
  isTemplateControlField,
  prefillSelectedProgramOutcomesInContents,
  reconcileImportedProgramOutcomes,
  reconcileExtractedStructureWithLockedFields,
  validateTemplateData,
};
