const { prisma } = require("../../../shared/lib/db");
const { AppError } = require("../../../shared/utils/AppError");
const { getChoiceCatalogKey, COURSE_SDG_MAPPING } = require("@syllabus-system/shared");
const settings = require("../../settings");
const { normalizeValueSources } = require("../../templates");
const { resolveTopicSdgs, getCourseSdgIds } = require("../../sdg");
const { hasManagedFields, applySnapshot, resolveStandardFields, creationContext } = settings;

function isEditableStandards(syllabus) {
  return !syllabus.archived && ["DRAFT", "REVISION"].includes(syllabus.status);
}

async function resolveSyllabusStandards(syllabus, options = {}) {
  const client = options.client ?? prisma;
  const storedTemplate = syllabus.template ?? await client.template.findUnique({ where: { id: syllabus.templateId } });
  const template = isEditableStandards(syllabus) && storedTemplate?.structure
    ? { ...storedTemplate, structure: normalizeValueSources(storedTemplate.structure) }
    : storedTemplate;
  const contents = options.contents ?? syllabus.contents ?? {};
  if (!hasManagedFields(template?.structure)) {
    const resolved = resolveTopicSdgs(contents, template?.structure ?? {}, getCourseSdgIds(template?.structure ?? {}, options.choiceSelections ?? syllabus.choiceSelections, contents), syllabus.id,
      { strict: options.validateTopicSdgs !== false });
    return { contents: resolved.contents,
      snapshot: syllabus.standardsSnapshot ?? null, selectedProgramOutcomes: syllabus.selectedProgramOutcomes ?? [], context: null, readiness: resolved.issues };
  }
  if (!isEditableStandards(syllabus) && syllabus.standardsSnapshot) {
    const frozen = applySnapshot(contents, template.structure, syllabus.standardsSnapshot);
    const courseSdgIds = syllabus.standardsSnapshot.courseSdgIds ?? getCourseSdgIds(template.structure, syllabus.standardsSnapshot.choiceSelections, contents);
    const header = template.structure.variables?.find(field => field.binding === "sdg_focus");
    // Historical managed headers already have authoritative snapshot IDs.
    // Record that association without reinterpreting or editing frozen text.
    if (header && Object.hasOwn(syllabus.standardsSnapshot.managedValues ?? {}, header.name)) {
      frozen[COURSE_SDG_MAPPING] = JSON.stringify({ version: 1, status: courseSdgIds.length ? "mapped" : "none",
        content: String(frozen[header.name] ?? ""), ids: courseSdgIds });
    }
    return {
      contents: resolveTopicSdgs(frozen, template.structure, courseSdgIds, syllabus.id).contents,
      snapshot: syllabus.standardsSnapshot,
      selectedProgramOutcomes: syllabus.standardsSnapshot.selectedProgramOutcomes ?? [], context: null, readiness: [],
    };
  }
  if (!isEditableStandards(syllabus)) {
    // Historical managed data must be reviewed and frozen by migration, never reconstructed from today's settings.
    return { contents, snapshot: null, selectedProgramOutcomes: syllabus.selectedProgramOutcomes ?? [], context: null, readiness: [] };
  }
  const context = await creationContext({
    courseId: syllabus.courseId, curriculumId: syllabus.curriculumId, templateId: template.id,
    academicYear: syllabus.academicYear, semester: syllabus.semester,
  }, client);
  if (options.standardsRevision && options.standardsRevision !== context.revision) {
    throw new AppError("Program or course standards changed. Refresh the draft before accepting this result.", 409);
  }
  const selectedIds = options.selectedProgramOutcomeIds ?? syllabus.standardsSnapshot?.selectedProgramOutcomeIds ??
    (syllabus.selectedProgramOutcomes ?? []).map(outcome => outcome.catalogId ?? outcome.id);
  if (options.selectedProgramOutcomeIds?.some(id => !context.outcomes.some(outcome => outcome.id === id) && !syllabus.standardsSnapshot?.selectedProgramOutcomeIds?.includes(id))) {
    throw new AppError("Select outcomes from this program's current catalog.", 400);
  }
  for (const [fieldName, ids] of Object.entries(options.choiceSelections ?? {})) {
    const catalog = context.choiceCatalogs.find(entry => entry.fieldNames.includes(fieldName)) ?? context.choiceCatalogs.find(entry =>
      entry.key === getChoiceCatalogKey(template.structure.variables?.find(variable => variable.name === fieldName) ?? { name: "" }));
    const field = template.structure.variables?.find(variable => variable.name === fieldName);
    if (ids.some(id => !catalog?.options.some(option => option.id === id && !option.archived) && !syllabus.choiceSelections?.[fieldName]?.includes(id))) {
      throw new AppError(`Select current options for ${field?.label ?? fieldName}.`, 400);
    }
  }
  const course = await client.courses.findUnique({ where: { id: syllabus.courseId }, include: { classes: true } });
  const placement = await client.curriculumCourse.findUnique({
    where: { curriculumId_courseId: { curriculumId: syllabus.curriculumId, courseId: syllabus.courseId } },
    include: { instructors: true, curriculum: { include: { program: true } } },
  });
  const resolved = resolveStandardFields({
    contents, structure: template.structure, context, selectedIds, rowNamespace: syllabus.id, strictTopicSdgs: options.validateTopicSdgs !== false,
    choiceSelections: options.choiceSelections ?? syllabus.choiceSelections ?? {}, previousSnapshot: syllabus.standardsSnapshot,
    importedRowIdentities: options.importedRowIdentities,
    courseMetadata: {
      course, curriculum: { ...placement, program: placement.curriculum.program },
      academicYear: syllabus.academicYear, semester: syllabus.semester, yearLevel: syllabus.yearLevel,
    },
  });
  if (options.strict && resolved.snapshot.readiness.length) {
    const error = new AppError(resolved.snapshot.readiness.join(" "), 400);
    error.data = { readiness: resolved.snapshot.readiness };
    throw error;
  }
  return { ...resolved, context, readiness: resolved.snapshot.readiness };
}

async function persistResolvedStandards(id, options = {}) {
  const client = options.client ?? prisma;
  const syllabus = await client.syllabus.findUnique({ where: { id }, include: { template: true } });
  if (!syllabus) throw new AppError("Syllabus not found.", 404);
  const resolved = await resolveSyllabusStandards(syllabus, options);
  if (resolved.snapshot) {
    await client.syllabus.update({ where: { id }, data: {
      contents: resolved.contents, standardsSnapshot: resolved.snapshot,
      selectedProgramOutcomes: resolved.selectedProgramOutcomes,
      choiceSelections: resolved.snapshot.choiceSelections ?? syllabus.choiceSelections ?? {},
    } });
  }
  return resolved;
}

module.exports = { creationContext, isEditableStandards, resolveSyllabusStandards, persistResolvedStandards };
