"use strict";

// Generation plan: everything derivable before any LLM call — creation
// anchors, schema options, formula host, zod/schema artifacts, academic
// settings, mock curriculum. Extracted verbatim from runSyllabusSuggestion.

const { AppError } = require("../../../shared/utils/AppError");
const {
  isAiEnabledVariable,
  isAiEnabledLoop,
  TERM_WEEKS,
  buildZodSchema,
  buildJsonShapeGuide,
  buildGeminiResponseSchema,
  assertSchemaNotEmpty,
} = require("../../templates");
const { pickFormulaHostKey, hasFormulaSignalKeys } = require("../llm/prompts");
const { deriveCreationAnchors } = require("./creation-anchors");
const { isReferenceLikeEntry } = require("../references");
const { normalizeSectionTarget } = require("./intent-resolver");

/**
 * Derive the generation plan for one request.
 * @returns {object} plan pieces consumed by the call paths
 */
async function buildGenerationPlan(params) {
  const {
    context,
    course,
    structure,
    effectiveSelectedPO,
    mode,
    targetSection,
    includeKeys,
    currentContents,
    oldSyllabusContents,
    requestedTermWeeks,
  } = params;

  const lockedFieldsForRun = context.template?.lockedFields ?? {};
  const creationAnchors = deriveCreationAnchors(
    structure,
    lockedFieldsForRun,
    context.contents ?? currentContents ?? oldSyllabusContents ?? null,
    effectiveSelectedPO,
  );
  if (Number.isInteger(requestedTermWeeks) && creationAnchors?.expectedLoopRowCounts) {
    for (const loop of structure?.loops ?? []) {
      if (loop.semantic?.confirmed && loop.semantic.role === "learning_plan") {
        delete creationAnchors.expectedLoopRowCounts[loop.name];
      }
    }
  }
  const resolvedLockedFields =
    creationAnchors?.resolvedLockedFields ?? lockedFieldsForRun;
  const schemaOptions = {
    mode,
    targetSection: mode === "section" ? normalizeSectionTarget(targetSection.trim(), structure) : undefined,
    includeKeys,
    lockedFields: resolvedLockedFields,
    ...(creationAnchors
      ? { expectedLoopRowCounts: creationAnchors.expectedLoopRowCounts }
      : {}),
  };

  // FIX formula-host: pick the one unlocked section (in scope for this call)
  // that will carry the final-grade formula sentence.
  const formulaScopeKeys =
    mode === "section"
      ? [schemaOptions.targetSection]
      : mode === "segment"
        ? includeKeys
        : Array.isArray(structure.sectionOrder) && structure.sectionOrder.length > 0
          ? structure.sectionOrder
          : null;
  const formulaHostKey = pickFormulaHostKey({
    structure,
    includeKeys: formulaScopeKeys,
    lockedFields: lockedFieldsForRun,
  });
  if (!formulaHostKey && hasFormulaSignalKeys(structure)) {
    console.warn("[ai.service] grade formula: no unlocked host key in scope — skipping formula placement");
  }

  const responseSchema = buildGeminiResponseSchema(structure, schemaOptions);
  try {
    assertSchemaNotEmpty(responseSchema, mode, schemaOptions.targetSection);
  } catch (error) {
    throw new AppError(error.message ?? "Invalid AI template schema.", 400);
  }

  const zodSchema = buildZodSchema(structure, schemaOptions);
  // Full schemaOptions (lockedFields + expectedLoopRowCounts) so the shape
  // guide matches the enforced zod schema: locked loops excluded, pinned
  // loops shown with their exact row count.
  const jsonShapeGuide = buildJsonShapeGuide(structure, schemaOptions);
  const selectedSectionHint =
    mode === "segment" && Array.isArray(includeKeys) && includeKeys.length > 0
      ? `\n\nSELECTED SECTIONS MODE: emit only these template sections (schema is restricted to them):\n${includeKeys.join("\n")}`
      : "";

  const programs = context.programs ?? [];
  const onsitePct = Number(process.env.SYLLABUS_ONSITE_PCT) || 70;
  const offsitePct = 100 - onsitePct;

  // Dean-configurable academic settings (semester + term length drive week
  // ranges, care weeks, and the semester/AY header field)
  let systemSettings = null;
  try {
    systemSettings = await require("../../settings").getSettings();
  } catch (_) {}
  const configuredTermWeeks = Number(systemSettings && systemSettings.termWeeks) || TERM_WEEKS;
  // The term is institutional: a syllabus follows the configured length, so a
  // request naming any other term is refused rather than planned around.
  if (Number.isInteger(requestedTermWeeks) && requestedTermWeeks !== configuredTermWeeks) {
    const error = new AppError(`The term is ${configuredTermWeeks} weeks, set in Settings. A syllabus follows the configured term; change it in Settings before asking for ${requestedTermWeeks} weeks.`, 422);
    error.reasonCode = "CONSTRAINT_VIOLATION";
    error.requiresClarification = true;
    throw error;
  }
  const termWeeks = configuredTermWeeks;
  const semesterLabel = (systemSettings && systemSettings.semester) || "1st Semester";
  const academicYearLabel = (systemSettings && systemSettings.academicYear) || "";
  let semesterContext = semesterLabel;
  if (academicYearLabel) semesterContext = semesterContext + ", AY " + academicYearLabel;

  const { COURSE_SDG_IDS, readSdgIds } = require("@syllabus-system/shared");
  const curriculumContext = {
    courseSdgIds: readSdgIds(context.contents?.[COURSE_SDG_IDS]),
    weeks: termWeeks,
    semester: semesterContext,
    programs: programs.map((program) => ({
      name: program.name,
    })),
    yearLevel: context.yearLevel,
    onsitePct,
    offsitePct,
    courseCode: course?.courseCode ?? null,
  };

  // Register the book-lookup tool when any AI-enabled template entry (loop
  // or variable) looks reference-like, or the client explicitly requested it.
  const includesReferences =
    params.withBookLookup === true ||
    (structure.loops ?? []).some((l) => isAiEnabledLoop(l) && isReferenceLikeEntry(l)) ||
    (structure.variables ?? []).some((v) => isAiEnabledVariable(v) && isReferenceLikeEntry(v));

  return {
    lockedFieldsForRun,
    resolvedLockedFields,
    schemaOptions,
    formulaHostKey,
    zodSchema,
    jsonShapeGuide,
    selectedSectionHint,
    semesterContext,
    curriculumContext,
    includesReferences,
  };
}

module.exports = {
  buildGenerationPlan,
};
