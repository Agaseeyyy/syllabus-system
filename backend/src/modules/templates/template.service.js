const { prisma } = require("../../shared/lib/db");
const { Template } = require("@syllabus-system/shared");
const fs = require("fs");
const { AppError } = require("../../shared/utils/AppError");
const { ROLES } = require("../../shared/constants/roles");
const { generateTemplateDocument } = require("./template-export.service");
const {
  getTemplateActivePath,
  hasTemplateStructure,
  resolveTemplateFilePath,
} = require("./utils/template-paths");
const { getDocxDefaultFont } = require("../../shared/utils/docx-font");
const { buildSampleContents } = require("./utils/build-sample-contents");
const { buildPlaceholderContents } = require("./utils/build-placeholder-contents");
const { convertDocxBufferToPdf } = require("../../shared/lib/document-converter");
const { findProgramOutcomesInLockedFields } = require("./utils/parse-program-outcomes");
const { extractSemanticStructure } = require("./docx/semantic-extractor");
const { normalizeDocxFile } = require("./docx/docx-normalizer");
const { attachLockedFormatToStructure, hydrateVariableExampleContent, hydrateLoopDefaults } = require("./analysis/derive/sections");
const { writeTemplateRevision, deleteUnreferencedTemplateFiles } = require("./template-revisions");
const { normalizeValueSources, getTemplateReadiness, assertTemplateReady } = require("./structure/value-sources");
const { withSemanticMappings, confirmSemanticMappings } = require("./structure/semantic-mappings");
const { collapsePreparedSignatoryFields } = require("./structure/field-helpers");
const { structureFingerprint } = require("./structure/fingerprint");

async function listTemplates(filters = {}) {
  const callerRole = filters.user?.role;
  const where = {};

  // Template managers need to see draft revisions before publishing them.
  if (![ROLES.STAFF, ROLES.PC, ROLES.ADMIN].includes(callerRole)) {
    where.status = "active";
  }

  const templates = await prisma.template.findMany({
    where,
    select: {
      id: true,
      name: true,
      description: true,
      version: true,
      createdAt: true,
      updatedAt: true,
      status: true,
      lockedFields: true,
      structure: true,
    },
  });

  return templates.map((t) => ({
    ...t,
    programOutcomes: findProgramOutcomesInLockedFields(t.lockedFields),
    readiness: getTemplateReadiness(t.structure),
  }));
}

async function findTemplateById(id) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) {
    throw new AppError(`Template not found: ${id}`, 404);
  }
  // A source syllabus can be built on an inactive template revision, so
  // consumers resolving its POs (revision flow) cannot rely on the
  // active-only listTemplates output.
  return {
    ...template,
    programOutcomes: findProgramOutcomesInLockedFields(template.lockedFields),
    readiness: getTemplateReadiness(template.structure),
  };
}

/**
 * Normalizes an uploaded template file in place. Fixes table layout and moves overlapping tables.
 */
async function normalizeTemplateFileInPlace(filePath) {
  try {
    return (await normalizeDocxFile(filePath)).changed;
  } catch (err) {
    console.warn(`Template layout normalization skipped for ${filePath}: ${err.message}`);
    return false;
  }
}

async function createTemplate(data) {
  const result = Template.safeParse(data);
  if (!result.success) {
    throw result.error;
  }

  if (result.data.path) await normalizeTemplateFileInPlace(result.data.path);

  const template = await prisma.template.create({
    data: {
      ...result.data,
      originalPath: result.data.path,
      structure: null,
      version: 1,
    },
  });

  return template;
}

async function updateTemplate(id, data) {
  const existing = await prisma.template.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError("Existing template not found", 404);
  }

  const result = Template.partial().safeParse(data);
  if (!result.success) {
    throw result.error;
  }

  const payload = { ...result.data };
  if (payload.structure) payload.structure = withSemanticMappings(normalizeValueSources(payload.structure));
  if (payload.status === "active") {
    const structure = payload.structure ?? existing.structure;
    if (structure?.analysisPending) {
      throw new AppError("Re-analyze and review this template revision before publishing it.", 409);
    }
    assertTemplateReady(structure);
    if (getTemplateReadiness(structure).hasManagedFields && (!structure?.compiled || !structure?.compiledFrom)) {
      throw new AppError("Compile the managed template before activating it.", 409);
    }
    if (structure?.compiledFrom && structureFingerprint(structure) !== structure.compiledFrom) {
      throw new AppError("The field mapping changed. Recompile the template before activating it.", 409);
    }
  }
  const newPath = payload.path;
  if (newPath && newPath !== existing.path) {
    payload.originalPath = newPath;
    payload.status = "inactive";
    if (existing.structure && typeof existing.structure === "object") {
      payload.structure = { ...existing.structure, analysisPending: true };
      delete payload.structure.compiled;
      delete payload.structure.compiledFrom;
      delete payload.structure.slots;
    } else {
      payload.structure = { variables: [], loops: [], analysisPending: true };
    }
    await normalizeTemplateFileInPlace(newPath);
  }

  const template = await writeTemplateRevision(existing, payload);

  if (newPath && existing.path && existing.path !== newPath) {
    await deleteUnreferencedTemplateFiles([existing.path, existing.originalPath]);
  }

  return template;
}

async function deleteTemplate(id) {
  const existing = await prisma.template.findFirst({ where: { id } });
  if (!existing) {
    throw new AppError("Template not found.", 404);
  }

  const settings = await prisma.systemSettings.findUnique({ where: { id: "default" }, select: { defaultTemplateId: true } });
  if (settings?.defaultTemplateId === id) {
    throw new AppError("Select another shared default template in settings before deleting this template.", 409);
  }

  // Guard against deleting a template referenced by existing syllabi.
  const usageCount = await prisma.syllabus.count({
    where: { templateId: id },
  });
  if (usageCount > 0) {
    throw new AppError(
      `Cannot delete template: ${usageCount} syllabus(es) still use it. Remove or reassign those syllabi first.`,
      409,
    );
  }

  const template = await prisma.template.delete({
    where: { id },
  });

  await deleteUnreferencedTemplateFiles([template.path, template.originalPath]);

  return template;
}

async function findLockedFields(id) {
  const template = await prisma.template.findUnique({
    where: { id },
    select: { lockedFields: true },
  });
  if (!template) throw new AppError(`Template not found: ${id}`, 404);

  return template;
}

async function findStructureAndLockedFields(id) {
  const template = await prisma.template.findUnique({
    where: { id },
    select: { structure: true, lockedFields: true, path: true, originalPath: true },
  });
  if (!template) throw new AppError(`Template not found: ${id}`, 404);

  const normalized = collapsePreparedSignatoryFields({
    ...(template.structure ?? { variables: [], loops: [] }),
    lockedFields: template.lockedFields,
  });
  const structure = template.structure
    ? withSemanticMappings(normalizeValueSources({ ...template.structure, variables: normalized.variables }))
    : template.structure;
  const lockedFields = normalized.lockedFields ?? template.lockedFields;

  return {
    structure,
    lockedFields,
    // The configure UI's Fixed toggle seeds from defaultFields. A saved
    // structure has none (lockedFields holds only the locked keys), so an
    // unlocked field flipped to Fixed would render empty. Re-derive the seeds
    // from the template's own DOCX here — same path analyze uses.
    defaultFields: await buildDefaultFields(template, structure, lockedFields),
    fileHasStructure: hasTemplateStructure(structure),
    readiness: getTemplateReadiness(structure),
  };
}

// Per-field format HTML for every variable and loop column, locked or not. Best
// effort: a missing or unreadable source file yields an empty map, and the UI
// falls back to its existing placeholder text.
async function buildDefaultFields(template, structure = template.structure, lockedFields = template.lockedFields) {
  if (!hasTemplateStructure(structure)) return {};
  const sourcePath = template.originalPath || getTemplateActivePath(template);
  if (!sourcePath) return {};
  try {
    const semantic = await extractSemanticStructure(sourcePath, { includeFullText: false });
    const probe = structuredClone({
      variables: (structure.variables ?? []).filter((v) => v?.name),
      loops: structure.loops ?? [],
      lockedFields: [],
    });
    hydrateVariableExampleContent(probe, semantic);
    hydrateLoopDefaults(probe, semantic);
    const defaults = { ...lockedFields };
    for (const field of probe.lockedFields ?? []) {
      if (field?.name && field.value !== undefined && !(field.name in defaults)) {
        defaults[field.name] = field.value;
      }
    }
    return defaults;
  } catch (e) {
    console.warn("[findStructureAndLockedFields] default seeding failed:", e?.message);
    return {};
  }
}

async function configureStructure(id, { structure, lockedFields }) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) throw new AppError(`Template not found: ${id}`, 404);
  if (!structure || typeof structure !== "object") throw new AppError("Provide a template field mapping.", 400);
  if (template.structure?.analysisPending && structure.analysisPending !== false) {
    throw new AppError("Re-analyze this template revision before saving its field mapping.", 409);
  }
  delete structure.analysisPending;
  const normalized = collapsePreparedSignatoryFields({
    ...structure,
    lockedFields: lockedFields ?? {},
  });
  const { lockedFields: normalizedLockedFields, ...normalizedStructure } = normalized;
  structure = normalizeValueSources(confirmSemanticMappings(normalizedStructure));

  // Preserve wizard-managed locked keys (e.g. program_outcomes) that the
  // configure UI does not manage — incoming keys still win.
  const mergedLockedFields = {
    ...(collapsePreparedSignatoryFields({
      ...(template.structure ?? { variables: [], loops: [] }),
      lockedFields: template.lockedFields ?? {},
    }).lockedFields ?? template.lockedFields ?? {}),
    ...(normalizedLockedFields ?? lockedFields ?? {}),
  };

  // The configure UI has no DOCX, so a first-time lock or a plain value saved
  // before rich-text inheritance reaches the editor without formatting. The
  // template's own DOCX is still on disk; re-attach its runs and alignment.
  const sourcePath = getTemplateActivePath(template);
  if (sourcePath) {
    try {
      const semantic = await extractSemanticStructure(sourcePath, { includeFullText: false });
      attachLockedFormatToStructure(structure, mergedLockedFields, semantic);
    } catch (e) {
      console.warn("[configureStructure] format re-attach failed:", e?.message);
    }
  }

  return writeTemplateRevision(template, {
    structure,
    lockedFields: mergedLockedFields,
    ...(getTemplateReadiness(structure).hasManagedFields ? { status: "inactive" } : {}),
  });
}
// Client-supplied structure wins; otherwise fall back to the compiled one.
function resolvePreviewStructure(template, clientStructure) {
  return hasTemplateStructure(clientStructure)
    ? clientStructure
    : hasTemplateStructure(template.structure)
      ? template.structure
      : null;
}

// No compiled structure: render the uploaded DOCX directly. Returns null when
// the source file is gone so callers raise their own error.
async function renderRawTemplatePdf(template, suffix) {
  const rawPath = template.originalPath || template.path;
  if (!rawPath) return null;
  const sourcePath = resolveTemplateFilePath(rawPath);
  if (!fs.existsSync(sourcePath)) return null;
  const rawBuffer = fs.readFileSync(sourcePath);
  return {
    buffer: await convertDocxBufferToPdf(rawBuffer),
    filename: `${template.name.replace(/\s+/g, "_")}-${suffix}.pdf`,
  };
}

// Placeholder preview: "[LABEL]" markers for editable fields, fixed text for locked ones.
async function previewPlaceholderTemplate(
  id,
  { structure: clientStructure, lockedFields, defaultFields } = {},
) {
  const template = await findTemplateById(id);
  const structure = resolvePreviewStructure(template, clientStructure);

  if (!hasTemplateStructure(structure)) {
    const raw = await renderRawTemplatePdf(template, "template");
    if (raw) return raw;
    throw new AppError("Template has no structure to preview", 400);
  }

  const { buffer } = await generateTemplateDocument(
    id,
    buildPlaceholderContents(
      structure,
      lockedFields ?? template.lockedFields ?? {},
      defaultFields ?? {},
    ),
    {
      structure: hasTemplateStructure(clientStructure) ? clientStructure : undefined,
    },
  );

  return {
    buffer: await convertDocxBufferToPdf(buffer),
    filename: `${template.name.replace(/\s+/g, "_")}-template.pdf`,
  };
}

async function previewCompiledTemplate(
  id,
  { structure: clientStructure } = {},
) {
  const template = await findTemplateById(id);
  const structure = resolvePreviewStructure(template, clientStructure);

  if (structure) {
    const { buffer } = await generateTemplateDocument(
      id,
      buildSampleContents(structure, template.lockedFields ?? {}),
      { structure },
    );
    return {
      buffer: await convertDocxBufferToPdf(buffer),
      filename: `${template.name.replace(/\s+/g, "_")}-preview.pdf`,
    };
  }

  const filePath = template.originalPath || getTemplateActivePath(template);
  if (!filePath) {
    throw new AppError("Template has no associated file path", 404);
  }

  const sourcePath = resolveTemplateFilePath(filePath);
  const rawBuffer = fs.readFileSync(sourcePath);
  const pdfBuffer = await convertDocxBufferToPdf(rawBuffer);

  return {
    buffer: pdfBuffer,
    filename: `${template.name.replace(/\s+/g, "_")}-preview.pdf`,
  };
}

async function updateLockedFields(id, lockedFields) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) throw new AppError(`Template not found: ${id}`, 404);

  return writeTemplateRevision(template, { lockedFields });
}

module.exports = {
  listTemplates,
  findTemplateById,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  findLockedFields,
  findStructureAndLockedFields,
  configureStructure,
  updateLockedFields,
  previewPlaceholderTemplate,
  previewCompiledTemplate,
  getTemplateDefaultFont,
};

async function getTemplateDefaultFont(id) {
  const template = await prisma.template.findUnique({
    where: { id },
    select: { path: true, originalPath: true },
  });
  if (!template) return null;
  const docxPath = getTemplateActivePath(template);
  if (!docxPath) return null;
  return getDocxDefaultFont(docxPath);
}
