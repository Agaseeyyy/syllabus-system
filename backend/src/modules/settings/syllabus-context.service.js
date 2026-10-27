const { createHash } = require("node:crypto");
const { prisma } = require("../../shared/lib/db");
const { AppError } = require("../../shared/utils/AppError");
const { assertCanCreateForPlacement } = require("../../shared/lib/program-scope");
const settings = require("./standards.service");
const { hasManagedFields } = require("./standard-fields");
const { getChoiceCatalogKey, COURSE_SDG_SELECTION } = require("@syllabus-system/shared");

async function creationContext(
  { courseId, curriculumId, actor, templateId, academicYear, semester },
  client = prisma,
) {
  if (!courseId || !curriculumId)
    throw new AppError("Select a course and curriculum placement.", 400);
  const placement = await client.curriculumCourse.findUnique({
    where: { curriculumId_courseId: { curriculumId, courseId } },
    include: {
      course: { include: { classes: true } },
      instructors: true,
      curriculum: { include: { program: true } },
    },
  });
  if (!placement) throw new AppError("This course is not placed in the selected curriculum.", 400);
  if (actor) await assertCanCreateForPlacement({ actor, placement });
  const programId = placement.curriculum.programId;
  const [shared, programSettings, catalogs, courseOutcomeCatalog] = await Promise.all([
    client.systemSettings.findUnique({ where: { id: "default" } }),
    settings.getProgramSettings(programId, client),
    settings.getChoiceCatalogs(programId, client),
    client.courseOutcomeCatalog.findUnique({
      where: { programId_courseId: { programId, courseId } },
    }),
  ]);
  const effectiveTemplateId = templateId ?? shared?.defaultTemplateId ?? null;
  const template = effectiveTemplateId
    ? await client.template.findUnique({ where: { id: effectiveTemplateId } })
    : null;
  const choiceFields = (template?.structure?.variables ?? []).filter(
    (field) => field.valueSource === "choice",
  );
  const choiceCatalogs = catalogs.map((catalog) => ({
    ...catalog,
    fieldNames: catalog.key === "sdg" ? [COURSE_SDG_SELECTION] : choiceFields
      .filter((field) => getChoiceCatalogKey(field) === catalog.key)
      .map((field) => field.name),
    requiredFields: catalog.key === "sdg" ? [COURSE_SDG_SELECTION] : choiceFields
      .filter((field) => field.required && getChoiceCatalogKey(field) === catalog.key)
      .map((field) => field.name),
  }));
  const readiness = [];
  const scheduleYear = academicYear ?? shared?.academicYear;
  const scheduleSemester = semester ?? shared?.semester;
  const semesterSchedules = (shared?.requirementSchedules ?? []).filter(
    (schedule) => schedule.semester === scheduleSemester,
  );
  const requirementSchedule =
    semesterSchedules.find((schedule) => !schedule.academicYear) ??
    semesterSchedules.find((schedule) => schedule.academicYear === scheduleYear) ??
    semesterSchedules.sort((a, b) =>
      (b.academicYear ?? "").localeCompare(a.academicYear ?? ""),
    )[0] ??
    null;
  if (effectiveTemplateId && !template)
    readiness.push("The configured shared template is unavailable.");
  if (hasManagedFields(template?.structure)) {
    if (!programSettings.outcomes.length)
      readiness.push("The program chair must configure this program's PO/PI catalog.");
    const fields = template.structure.variables ?? [];
    if (
      fields.some(
        (field) => field.valueSource === "program" && field.binding === "program_chair_name",
      ) &&
      !programSettings.chair?.name
    ) {
      readiness.push("The program chair must configure the program signatory.");
    }
    if (
      fields.some((field) => field.binding === "dean_name" && field.valueSource === "program") &&
      !shared?.sharedSignatories?.dean?.name
    ) {
      readiness.push("Dean staff must configure the shared dean signatory.");
    }
    for (const field of choiceFields) {
      const catalog = choiceCatalogs.find((entry) => entry.key === getChoiceCatalogKey(field));
      const hasOptions = catalog?.options.some((option) => !option.archived);
      const hasTemplateFallback =
        field.choiceFallbackSource === "template" ||
        (field.choiceFallbackSource == null && field.locked === true);
      if (!hasOptions && !hasTemplateFallback) {
        readiness.push(`Configure a selection list for ${field.label ?? field.name}.`);
      }
    }
  }
  const revision = createHash("sha256")
    .update(
      JSON.stringify([
        programId,
        programSettings.revision,
        shared?.standardsRevision ?? 1,
        template?.id,
        template?.version,
        placement.course.updatedAt,
        placement.courseDescription,
        placement.prerequisites,
        placement.corequisites,
        placement.curriculum.program.name,
        placement.instructors.map((instructor) => [instructor.id, instructor.name]).sort(),
        placement.course.classes.map((component) => [component.type, component.hours]).sort(),
        catalogs.map((catalog) => [catalog.id, catalog.revision]).sort(),
        [courseOutcomeCatalog?.id ?? null, courseOutcomeCatalog?.revision ?? null],
        scheduleYear,
        scheduleSemester,
        shared?.gradingProfiles,
        requirementSchedule,
      ]),
    )
    .digest("hex");
  return {
    programId,
    templateId: effectiveTemplateId,
    courseDescription: placement.courseDescription ?? "",
    programSettings,
    outcomes: programSettings.outcomes,
    courseOutcomes: Array.isArray(courseOutcomeCatalog?.items) ? courseOutcomeCatalog.items : [],
    choiceCatalogs,
    grading: settings.courseGrading(placement.course.classes, shared?.gradingProfiles ?? undefined),
    requirementSchedule,
    academicYear: scheduleYear,
    semester: scheduleSemester,
    signatories: {
      programChair: programSettings.chair,
      dean: shared?.sharedSignatories?.dean ?? { name: "", designation: "Dean" },
    },
    revision,
    readiness,
  };
}

module.exports = { creationContext };
