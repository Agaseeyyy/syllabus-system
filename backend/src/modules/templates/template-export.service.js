const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const { prisma } = require("../../shared/lib/db");
const { AppError } = require("../../shared/utils/AppError");
const {
  normalizeProgramPoCoContents,
} = require("./structure/rendering");
const { structureFingerprint } = require("./structure/fingerprint");
const { validateTemplateData } = require("./structure/validator");
const {
  getTemplateActivePath,
  getTemplateSourcePath,
  hasTemplateStructure,
  resolveTemplateFilePath,
} = require("./utils/template-paths");
const { annotationsEnabled, buildDocumentWithDocbuilder } = require("./builder/docbuilder");
const { fillEmptyWithPlaceholders } = require("./utils/build-placeholder-contents");
const { neutralizeTableConditionalBold } = require("../../shared/utils/docx-table-plain");
const { normalizeDocxTableBorders } = require("../../shared/utils/docx-table-borders");
const { normalizeDocxSectionSpacing } = require("../../shared/utils/docx-section-spacing");
const { validateSdgContents } = require("../sdg");
const { getOrBuild, renderCacheKey, contentHash } = require("./render-cache");
const {
  clampAnnotationDimensions,
  mergeAnnotationDimensions,
} = require("@syllabus-system/shared");

/**
 * Configured highlight dimensions for a program, read from the settings row
 * so custom dimensions export in their palette colour. No program (or a read
 * failure) falls back to the built-in defaults in the fill plan — loudly, in
 * the log, never silently: a missing programId once shipped a review DOCX
 * with built-in highlights only while the PDF showed the custom colour.
 */
async function readConfiguredAnnotationDimensions(programId) {
  if (!programId) {
    console.warn("[template-export] no programId supplied; annotation highlights fall back to the built-in SDG/GAD/AI dimensions");
    return undefined;
  }
  try {
    const settings = await prisma.programSyllabusSettings.findUnique({ where: { programId } });
    return clampAnnotationDimensions(mergeAnnotationDimensions(settings?.annotations)).dimensions;
  } catch (error) {
    console.warn(`[template-export] could not read annotation dimensions for program ${programId}; falling back to built-ins:`, error?.message ?? error);
    return undefined;
  }
}

// Configure-UI previews compile a mapping that was never saved to disk. It is
// compiled to a temp file and filled there — nothing is persisted, and a
// rejected mapping fails loudly instead of silently falling back to stale
// artifacts. Returns { compiledPath, structure, cleanup }.
async function compileEphemeralStructure(template, clientStructure) {
  const { compileTemplateDocument } = require("./builder/template-compiler");
  const { generateTaggedStructure } = require("./template-compile.service");
  const sourceRef = getTemplateSourcePath(template);
  if (!sourceRef) {
    throw new AppError("Template has no source file to preview against.", 400);
  }
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "syllabus-ephemeral-"));
  try {
    const compiledPath = path.join(tempDir, "ephemeral.compiled.docx");
    const classification = generateTaggedStructure(clientStructure);
    const { manifest } = await compileTemplateDocument(
      resolveTemplateFilePath(sourceRef),
      compiledPath,
      classification,
    );
    return {
      compiledPath,
      structure: { ...classification, slots: manifest.slots, compiled: true },
      cleanup: () => fs.rm(tempDir, { recursive: true, force: true }),
    };
  } catch (err) {
    await fs.rm(tempDir, { recursive: true, force: true });
    throw err;
  }
}

async function generateTemplateDocument(id, data, options = {}) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) {
    throw new AppError(`Template not found: ${id}`, 404);
  }

  let cleanup = null;
  let effectiveStructure;
  let filePath;
  try {
    if (hasTemplateStructure(options.structure)) {
      const ephemeral = await compileEphemeralStructure(template, options.structure);
      cleanup = ephemeral.cleanup;
      effectiveStructure = ephemeral.structure;
      filePath = ephemeral.compiledPath;
    } else {
      effectiveStructure = template.structure;
      if (!effectiveStructure?.compiled) {
        throw new AppError(
          `Template "${template.name}" has not been compiled yet. Compile it from the configure screen before generating documents.`,
          409,
        );
      }
      if (
        effectiveStructure.compiledFrom &&
        structureFingerprint(effectiveStructure) !== effectiveStructure.compiledFrom
      ) {
        throw new AppError(
          `Template "${template.name}" mapping changed after it was compiled. Recompile before generating documents.`,
          409,
        );
      }
      filePath = getTemplateActivePath(template);
      if (!filePath) {
        throw new AppError("Template has no associated file path", 400);
      }
      filePath = resolveTemplateFilePath(filePath);
    }

    const effectiveData = options.usePlaceholders
      ? fillEmptyWithPlaceholders(data, effectiveStructure)
      : data;
    const normalizedData = validateSdgContents(normalizeProgramPoCoContents(
      effectiveData,
      effectiveStructure,
    ), effectiveStructure);

    validateTemplateData(effectiveStructure, normalizedData);

    // Manual SDG/GAD/AI marks are on by default for staff-facing output.
    // Only a real boolean true keeps them: callers that must never render them
    // (public share) pass false, and the parser then drops the layer instead of
    // stripping spans afterwards.
    const annotationsFlag = annotationsEnabled(options.annotations);
    const annotationDimensions = annotationsFlag
      ? (options.annotationDimensions ?? await readConfiguredAnnotationDimensions(options.programId))
      : undefined;
    // Disk-cached by everything that affects the bytes (template + version/
    // updatedAt + structure fingerprint + rendered content + render mode):
    // unchanged content is served without a docbuilder run (~11–15 s per hit).
    const cacheKey = renderCacheKey([
      "docx", id, structureFingerprint(effectiveStructure),
      template.version, template.updatedAt?.toISOString?.() ?? template.updatedAt ?? "",
      contentHash(normalizedData), annotationsFlag ? "annotations" : "clean",
      options.usePlaceholders ? "placeholders" : "data",
      annotationsFlag ? contentHash(annotationDimensions ?? null) : "clean",
    ]);
    const buffer = await getOrBuild(cacheKey, async () => {
      const built = await buildDocumentWithDocbuilder(
        filePath,
        effectiveStructure,
        normalizedData,
        { annotations: annotationsFlag, annotationDimensions },
      );
      return normalizeDocxSectionSpacing(
        normalizeDocxTableBorders(neutralizeTableConditionalBold(built.buffer)),
      );
    }, { background: Boolean(options.background) });

    return { buffer, template };
  } finally {
    if (cleanup) await cleanup();
  }
}

module.exports = {
  generateTemplateDocument,
};
