"use strict";

// Explicit author action ("Annotate draft"): run the same AI pass generation
// uses over the current contents. Opt-in only — nothing calls this on a timer,
// on save or on load — and non-blocking by contract: a model failure returns
// the posted contents untouched with a short issue list.

const { AppError } = require("../../../shared/utils/AppError");
const { AI_ANNOTATION_ENABLED, mapDocumentAnnotations } = require("../../annotations");

async function annotateSyllabusContents(id, user, suppliedContents) {
  const syllabus = await require("../syllabus.service").findSyllabusById(id, user);
  if (!["DRAFT", "REVISION"].includes(syllabus.status)) {
    throw new AppError("Automatic annotation is available for editable drafts.", 400);
  }

  const contents = suppliedContents ?? syllabus.contents;
  const result = await mapDocumentAnnotations(contents, syllabus.template?.structure, {
    programId: syllabus.programId ?? syllabus.template?.programId,
    syllabusId: id,
  });

  const applied = { sdg: 0, gad: 0, ai: 0 };
  for (const mapping of result.mappings) {
    for (const annotation of mapping.annotations ?? []) {
      if (applied[annotation.key] !== undefined) applied[annotation.key] += 1;
    }
  }

  // The kill switch is a state, not a silent no-op: the caller greys the action
  // out instead of reporting "0 marks applied" as a success.
  return {
    contents: result.contents,
    applied,
    issues: result.issues,
    mappingCount: result.mappings.length,
    disabled: !AI_ANNOTATION_ENABLED,
  };
}

module.exports = { annotateSyllabusContents };
