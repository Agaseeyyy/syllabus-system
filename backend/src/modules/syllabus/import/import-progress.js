"use strict";

// Ordered stages the import actually enters. The client renders exactly these
// labels; it never invents or auto-advances a step.
const IMPORT_STEPS = [
  "Validating document",
  "Extracting sections and tables",
  "Checking course details",
  "Mapping content to template",
  "Synchronizing course metadata",
  "Resolving standards and SDGs",
  "Creating draft syllabus",
];

function importProgressAt(current, detail = null) {
  const index = IMPORT_STEPS.indexOf(current);
  return {
    steps: [...IMPORT_STEPS],
    done: index > 0 ? IMPORT_STEPS.slice(0, index) : [],
    current: index >= 0 ? current : null,
    total: IMPORT_STEPS.length,
    ...(detail ? { detail } : {}),
  };
}

function initialImportProgress() {
  return importProgressAt(IMPORT_STEPS[0]);
}

module.exports = { IMPORT_STEPS, importProgressAt, initialImportProgress };
