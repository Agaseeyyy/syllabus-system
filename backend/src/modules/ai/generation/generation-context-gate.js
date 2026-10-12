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

  const selectedSection = mode === "section" ? targetSection : mode === "segment" && params.includeKeys?.length === 1 ? params.includeKeys[0] : null;
  const selectedVariable = selectedSection && template?.structure?.variables?.find(entry => entry.name === selectedSection || entry.semantic?.id === selectedSection);
  const savedRubric = selectedVariable && context.contents?.[selectedVariable.name];
  // An imported rubric supplies context for its own scoped revision. Missing
  // catalogue metadata must not turn a local wording edit into a fresh fill.
  const isExistingRubricEdit = selectedSection && params.instruction?.trim() &&
    selectedVariable?.semantic?.confirmed && selectedVariable.semantic.role === "rubric" &&
    typeof savedRubric === "string" && savedRubric.trim();
  if (!effectiveCourseDescription?.trim() && !isExistingRubricEdit) {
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
