const {
  initializeSyllabusContent,
} = require("./content-initializer");
const {
  applyCourseMetadataToContents,
} = require("./course-metadata");
const {
  prefillSelectedProgramOutcomesInContents,
  reconcileImportedProgramOutcomes,
} = require("./program-outcomes");
const {
  validateTemplateData,
} = require("./validator");

// Public structure-layer surface consumed through the templates module
// barrel. Symbols used only inside structure/ (field-helpers, locked-fields,
// course-metadata helpers) are intentionally not re-exported here.
module.exports = {
  applyCourseMetadataToContents,
  initializeSyllabusContent,
  prefillSelectedProgramOutcomesInContents,
  reconcileImportedProgramOutcomes,
  validateTemplateData,
};
