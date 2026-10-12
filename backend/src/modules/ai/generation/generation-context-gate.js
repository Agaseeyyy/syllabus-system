"use strict";

// Generation context: load course/template state and validate the request
// before any LLM work. Extracted from runSyllabusSuggestion (behavior-
// preserving): same checks, same error messages, same precedence.

const { AppError } = require("../../../shared/utils/AppError");
const { getCourseContext, getSyllabusContext } = require("./generation-context");

/**
 * Load the course/template context (by syllabusId or courseId) and enforce
 * the request preconditions.
 * @returns {object} context plus destructured fields used by later phases
 */
async function loadGenerationContext(params) {
  const {
    syllabusId,
    mode,
    targetSection,
    courseId,
    courseDescription,
    yearLevel,
    selectedPO,
  } = params;

  const context = syllabusId
    ? await getSyllabusContext(syllabusId, { contents: params.currentContents })
    : await getCourseContext({
        courseId,
        courseDescription,
        yearLevel,
        selectedPO,
      });
  if (params.standardsRevision && context.standardsRevision && params.standardsRevision !== context.standardsRevision) {
    throw new AppError("Program standards changed. Refresh before generating again.", 409);
  }
  const { course, template, effectiveCourseDescription, effectiveSelectedPO } =
    context;

  if (!course) {
    throw new AppError("Course not found.", 404);
  }

  const entriesForEdit = [...(template?.structure?.variables ?? []), ...(template?.structure?.loops ?? [])];
  const selected = mode === "section" ? [targetSection] : params.includeKeys?.length ? params.includeKeys : entriesForEdit.map(entry => entry.name);
  const isExistingContentEdit = params.instruction?.trim() && selected.length > 0 && selected.every(key => {
    const entry = entriesForEdit.find(entry => entry.name === key || entry.semantic?.id === key);
    const value = entry && context.contents?.[entry.name];
    return entry?.semantic?.confirmed && (Array.isArray(value) ? value.length > 0 : typeof value === "string" && value.trim());
  });
  if (!effectiveCourseDescription?.trim() && !isExistingContentEdit) {
    throw new AppError("Course description is required for AI generation.", 400);
  }

  if (!Array.isArray(effectiveSelectedPO) || effectiveSelectedPO.length === 0) {
    throw new AppError("Select at least one Program Outcome first.", 400);
  }

  const structure = template?.structure;
  if (!structure || typeof structure !== "object") {
    throw new AppError("Syllabus template structure is required for AI generation.", 400);
  }

  const entries = [...(structure.variables ?? []), ...(structure.loops ?? [])];
  const unmapped = entries.find(entry => !entry.semantic?.confirmed ||
    (entry.fields ?? []).some(field => !field.semantic?.confirmed));
  if (unmapped) {
    throw new AppError(`Analyze the template and save semantic mappings for '${unmapped.label || unmapped.name}' before generating a syllabus.`, 422);
  }

  if (mode === "section" && !targetSection?.trim()) {
    throw new AppError("Section target is required for section generation.", 400);
  }

  return { context, course, template, effectiveCourseDescription, effectiveSelectedPO, structure };
}

module.exports = {
  loadGenerationContext,
};
