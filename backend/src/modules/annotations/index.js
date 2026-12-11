const { programOfSyllabus, readProgramGenerationGrounding } = require("./settings");

module.exports = {
  ...require("./semantic-mapping"),
  ...require("./proposal-metadata"),
  // Temporary generation grounding (round 23): generation reads the flag and
  // effective dimensions through the same public API as the annotation pass.
  programOfSyllabus,
  readProgramGenerationGrounding,
};
