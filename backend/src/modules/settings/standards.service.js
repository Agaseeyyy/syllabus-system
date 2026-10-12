const { prisma } = require("../../shared/lib/db");
const { AppError } = require("../../shared/utils/AppError");
const { ROLES } = require("../../shared/constants/roles");
const {
  ProgramSyllabusSettingsInputSchema,
  ChoiceCatalogInputSchema,
  SignatorySchema,
  COURSE_GRADING_RULES,
  GradingProfilesSchema,
  SharedSyllabusPoliciesSchema,
} = require("@syllabus-system/shared");

const SDG_LABELS = [
  "No Poverty", "Zero Hunger", "Good Health and Well-being", "Quality Education",
  "Gender Equality", "Clean Water and Sanitation", "Affordable and Clean Energy",
  "Decent Work and Economic Growth", "Industry, Innovation and Infrastructure",
  "Reduced Inequalities", "Sustainable Cities and Communities", "Responsible Consumption and Production",
  "Climate Action", "Life Below Water", "Life on Land", "Peace, Justice and Strong Institutions",
  "Partnerships for the Goals",
];

const SDG_CATALOG = {
  id: "builtin-sdg", key: "sdg", scopeKey: "shared", programId: null,
  label: "Sustainable Development Goals", selectionMode: "multiple", revision: 1,
  archived: false, readOnly: true,
  options: SDG_LABELS.map((label, index) => ({ id: `SDG${index + 1}`, label: `SDG ${index + 1}: ${label}` })),
};

async function listPrograms(actor) {
  if (!actor?.id) throw new AppError("Sign in to read program settings.", 401);
  let where = {};
  if (actor.role === ROLES.PC) {
    const user = await prisma.user.findUnique({ where: { id: actor.id }, select: { programId: true } });
    where = { id: user?.programId ?? "" };
  } else if (actor.role === ROLES.INSTRUCTOR) {
    where = { curricula: { some: { courses: { some: { instructors: { some: { id: actor.id } } } } } } };
  } else if (![ROLES.ADMIN, ROLES.STAFF].includes(actor.role)) {
    throw new AppError("Your role cannot read program settings.", 403);
  }
  return prisma.program.findMany({ where, select: { id: true, name: true }, orderBy: { name: "asc" } });
}

async function assertProgramAccess(programId, actor) {
  const programs = await listPrograms(actor);
  if (!programs.some(program => program.id === programId)) {
    throw new AppError("You cannot access settings for this program.", 403);
  }
}

async function assertProgramListAccess(programId, actor) {
  if (![ROLES.PC, ROLES.STAFF, ROLES.ADMIN].includes(actor?.role)) {
    throw new AppError("Your role cannot change program selection lists.", 403);
  }
  const programs = await listPrograms(actor);
  if (!programs.some(program => program.id === programId)) {
    throw new AppError("You cannot manage selection lists for this program.", 403);
  }
}

async function readProgramSettings(programId, actor) {
  await assertProgramAccess(programId, actor);
  return getProgramSettings(programId);
}

async function getProgramSettings(programId, client = prisma) {
  const settings = await client.programSyllabusSettings.findUnique({ where: { programId } });
  return settings ?? { programId, revision: 0, outcomes: [], chair: { name: "", designation: "Program Chair" } };
}

async function updateProgramSettings(programId, input, actor) {
  const canEditOutcomes = [ROLES.PC, ROLES.ADMIN].includes(actor?.role);
  if (!canEditOutcomes && actor?.role !== ROLES.STAFF) {
    throw new AppError("Only dean staff, the program chair, or an administrator can update this program's settings.", 403);
  }
  await assertProgramAccess(programId, actor);
  const data = ProgramSyllabusSettingsInputSchema.parse(input);
  return prisma.$transaction(async tx => {
    const existing = await tx.programSyllabusSettings.findUnique({ where: { programId } });
    if ((existing?.revision ?? 0) !== data.revision) {
      throw new AppError("Program settings changed. Reload before saving.", 409);
    }
    const outcomes = canEditOutcomes ? data.outcomes : existing?.outcomes ?? [];
    if (!existing) {
      return tx.programSyllabusSettings.create({ data: {
        programId, outcomes, chair: data.chair, updatedById: actor.id,
      } });
    }
    const result = await tx.programSyllabusSettings.updateMany({
      where: { programId, revision: data.revision },
      data: { outcomes, chair: data.chair, revision: { increment: 1 }, updatedById: actor.id },
    });
    if (result.count !== 1) throw new AppError("Program settings changed. Reload before saving.", 409);
    return tx.programSyllabusSettings.findUnique({ where: { programId } });
  });
}

async function getChoiceCatalogs(programId, client = prisma) {
  const catalogs = await client.choiceCatalog.findMany({
    where: { archived: false, OR: [{ programId: null }, ...(programId ? [{ programId }] : [])] },
    orderBy: { label: "asc" },
  });
  const byKey = new Map(catalogs.filter(catalog => !catalog.programId).map(catalog => [catalog.key, catalog]));
  for (const catalog of catalogs.filter(catalog => catalog.programId)) byKey.set(catalog.key, catalog);
  byKey.set("sdg", SDG_CATALOG);
  return [...byKey.values()];
}

async function listChoiceCatalogs(actor, programId) {
  if (programId) {
    await assertProgramAccess(programId, actor);
    return getChoiceCatalogs(programId);
  }
  const programs = await listPrograms(actor);
  const catalogs = await prisma.choiceCatalog.findMany({
    where: { OR: [{ programId: null }, { programId: { in: programs.map(program => program.id) } }] },
    orderBy: { label: "asc" },
  });
  return [SDG_CATALOG, ...catalogs];
}

async function saveChoiceCatalog(id, input, actor) {
  const data = ChoiceCatalogInputSchema.parse(input);
  if (data.key === "sdg" || id === SDG_CATALOG.id) {
    throw new AppError("The official SDG catalog cannot be changed.", 400);
  }
  const programId = data.programId ?? null;
  if (programId) await assertProgramListAccess(programId, actor);
  else if (![ROLES.ADMIN, ROLES.STAFF].includes(actor?.role)) {
    throw new AppError("Only dean staff or administrators can change shared lists.", 403);
  }
  const scopeKey = programId ? `program:${programId}` : "shared";
  return prisma.$transaction(async tx => {
    const existing = id ? await tx.choiceCatalog.findUnique({ where: { id } }) : null;
    if (id && !existing) throw new AppError("Selection list not found.", 404);
    if (existing && (existing.scopeKey !== scopeKey || existing.key !== data.key)) {
      throw new AppError("A selection list's program and key cannot be changed. Create another list instead.", 400);
    }
    if ((existing?.revision ?? 0) !== data.revision) {
      throw new AppError("Selection list changed. Reload before saving.", 409);
    }
    if (!existing) {
      const duplicate = await tx.choiceCatalog.findUnique({
        where: { key_scopeKey: { key: data.key, scopeKey } },
        select: { id: true },
      });
      if (duplicate) throw new AppError("A selection list with this name already exists for this owner.", 409);
    }
    const options = [...data.options];
    for (const old of existing?.options ?? []) {
      if (!options.some(option => option.id === old.id)) options.push({ ...old, archived: true });
    }
    const values = {
      key: data.key, scopeKey, programId, label: data.label, selectionMode: data.selectionMode,
      options, archived: Boolean(data.archived), updatedById: actor.id,
    };
    if (!existing) return tx.choiceCatalog.create({ data: values });
    const updated = await tx.choiceCatalog.updateMany({
      where: { id, revision: data.revision }, data: { ...values, revision: { increment: 1 } },
    });
    if (updated.count !== 1) throw new AppError("Selection list changed. Reload before saving.", 409);
    return tx.choiceCatalog.findUnique({ where: { id } });
  });
}

function courseGrading(classes = [], profiles = COURSE_GRADING_RULES) {
  const isLab = classes.some(component => component.type === "LAB" && Number(component.hours) > 0);
  const type = isLab ? "LAB" : "NON_LAB";
  return { type, ...GradingProfilesSchema.parse(profiles)[type] };
}

async function buildSharedStandardsUpdate({ defaultTemplateId, sharedSignatories, gradingProfiles, requirementSchedules, standardsRevision }) {
  if (defaultTemplateId === undefined && sharedSignatories === undefined && gradingProfiles === undefined && requirementSchedules === undefined) return {};
  const policies = SharedSyllabusPoliciesSchema.parse({ gradingProfiles, requirementSchedules, standardsRevision });
  const existing = await prisma.systemSettings.findUnique({ where: { id: "default" } });
  if (standardsRevision !== (existing?.standardsRevision ?? 1)) {
    throw new AppError("Shared standards changed. Reload settings before saving.", 409);
  }
  const data = { standardsRevision: (existing?.standardsRevision ?? 1) + 1 };
  if (policies.gradingProfiles !== undefined) data.gradingProfiles = policies.gradingProfiles;
  if (policies.requirementSchedules !== undefined) data.requirementSchedules = policies.requirementSchedules;
  if (defaultTemplateId !== undefined) {
    if (defaultTemplateId !== null && typeof defaultTemplateId !== "string") {
      throw new AppError("Select a published default template.", 400);
    }
    if (defaultTemplateId) {
      const template = await prisma.template.findUnique({ where: { id: defaultTemplateId } });
      if (!template || template.status !== "active") throw new AppError("Select an active published template.", 400);
      const { getTemplateReadiness } = require("../templates");
      const readiness = getTemplateReadiness(template.structure);
      if (!readiness.ready || !readiness.hasManagedFields) {
        throw new AppError("The shared template must have managed grading table and computation fields before activation.", 400);
      }
    }
    data.defaultTemplateId = defaultTemplateId || null;
  }
  if (sharedSignatories !== undefined) {
    if (!sharedSignatories || typeof sharedSignatories !== "object") {
      throw new AppError("Shared signatories must contain dean details.", 400);
    }
    data.sharedSignatories = { dean: SignatorySchema.parse(sharedSignatories.dean) };
  }
  return data;
}

module.exports = {
  listPrograms, readProgramSettings, getProgramSettings, updateProgramSettings,
  getChoiceCatalogs, listChoiceCatalogs, saveChoiceCatalog, courseGrading, buildSharedStandardsUpdate,
};
