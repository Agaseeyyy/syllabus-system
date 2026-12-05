"use strict";

// Public interface of the syllabus module. Other modules and scripts must
// import through this barrel — never from syllabus.service / services/* /
// import/* directly — so syllabus internals can move without breaking
// consumers. Intra-module files may require sibling files directly.
// Route mounting (syllabus.routes.js) is wired by src/routes.

const syllabusService = require("./syllabus.service");
const { extractImportedSections, serializeSectionsForLlm } = require("./import/extractor");
const { freezeCourseMetadata } = require("./services/course-metadata-freeze");

module.exports = {
  ...syllabusService,
  extractImportedSections,
  serializeSectionsForLlm,
  freezeCourseMetadata,
};

Object.assign(module.exports, require("./services/standards.service"));
