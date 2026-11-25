const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { AppError } = require("../../../shared/utils/AppError");
const { prisma } = require("../../../shared/lib/db");
const { ROLES } = require("../../../shared/constants/roles");
const { getPlacementTermBlockMessage } = require("../../../shared/utils/academic-term");
const { resolveTermAssignment } = require("../../sias");
const { Syllabus } = require("@syllabus-system/shared");
const { templateService } = require("../../templates");
const {
  normalizeCurriculumPoCoContents,
  normalizeValueSources,
} = require("../../templates");
const { convertDocxBufferToPdf } = require("../../../shared/lib/document-converter");
const {
  initializeSyllabusContent,
  reconcileImportedProgramOutcomes,
  applyCourseMetadataToContents,
} = require("../../templates");
const {
  extractImportedSections,
  serializeSectionsForLlm,
  buildImportSourceBlocks,
} = require("../import/extractor");
const {
  mapImportedTextToContents,
  computeImportStats,
  applyStoredDefaultsToContents,
  sanitizeMapped,
  collectDocLoopRows,
  stripDocLoopRows,
} = require("../import/mapper");
const {
  fillEmptyWithPlaceholders,
} = require("../../templates");
const { assertCanCreateForPlacement } = require("../../../shared/lib/program-scope");
const {
  resolveLatestCourseMetadata,
  detectCourseAndCurriculum,
} = require("../import/course-resolver");
const { collectImportedSelectionEvidence, resolveImportedSelections } = require("../import/selections");

// Temp-file helpers: multer may deliver memory buffers or disk paths depending
// on upload size; both cases must land in tmpdir so extraction tools get a real
// file path, and both must be cleaned up on every exit path.

async function writeUploadToTempFile(file, ext) {
  const tmpPath = path.join(os.tmpdir(), `syllabus-import-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  await fsp.writeFile(tmpPath, file.buffer);
  return tmpPath;
}

async function cleanupUploadTempFiles(tmpPath, file) {
  try {
    if (tmpPath && fs.existsSync(tmpPath) && tmpPath.includes(os.tmpdir())) await fsp.unlink(tmpPath);
  } catch (_) {}
  try {
    if (file && file.path && file.path !== tmpPath && fs.existsSync(file.path) && file.path.includes(os.tmpdir()))
      await fsp.unlink(file.path);
  } catch (_) {}
}

/**
 * Phase 1 of import: extract text, auto-detect course/curriculum, LLM-map onto
 * the template structure, and overlay authoritative metadata.
 *
 * Performs NO database writes — the client reviews the returned analysis
 * before committing via createImportedDraftFromContents (phase 2).
 *
 * @returns {Promise<{templateId, courseId, curriculumId, contents, unmapped, stats}>}
 * @throws {AppError} 400 on bad file/template, 404 on missing template,
 *   502 on LLM mapping failure
 */
async function analyzeImportedFile({ file, body, user }) {
  if (!file) throw new AppError("A file upload is required.", 400);
  const originalname = file.originalname || "upload";
  const ext = path.extname(originalname).toLowerCase();
  const isPdf = file.mimetype === "application/pdf" ||
    (Buffer.isBuffer(file.buffer) && file.buffer.subarray(0, 5).toString("ascii") === "%PDF-");
  if (ext !== ".docx" || isPdf) throw new AppError("Only .docx files are permitted.", 400);
  let courseId = (body.courseId || "").toString().trim() || null;
  let curriculumId = (body.curriculumId || "").toString().trim() || null;
  const sharedSettings = await require("../../settings").getSettings();
  const templateId = sharedSettings.defaultTemplateId;

  if (!templateId) throw new AppError("Ask Dean Staff to select the shared syllabus template in Settings before importing.", 400);

  const template = await prisma.template.findFirst({ where: { id: templateId } });
  if (!template) throw new AppError("Template not found.", 404);
  if (!template.structure) throw new AppError("Template has no extracted structure.", 400);
  const structure = normalizeValueSources(template.structure);

  // --- temp file handling ---
  let tmpPath = null;
  try {
    if (file.buffer) {
      tmpPath = await writeUploadToTempFile(file, ext);
    } else if (file.path) {
      tmpPath = file.path;
    } else {
      throw new AppError("Invalid file upload.", 400);
    }

    const sections = await extractImportedSections(tmpPath);
    const extracted = serializeSectionsForLlm(sections);
    if (!extracted) throw new AppError("Failed to extract text from file.", 400);
    const mappingText = serializeSectionsForLlm(sections, { includeBlockIds: true });
    const sourceBlocks = buildImportSourceBlocks(sections);
    const warnings = [];

    // Detection needs contiguous labels and values; rich HTML can split a
    // course code across styled runs and leave only prerequisites readable.
    const detectionText = sections.map((section) => section.type === "table"
      ? (section.fullRows || []).map((row) => row.join("\t")).join("\n")
      : section.fullText || "").join("\n");
    const detected = await detectCourseAndCurriculum({ extractedText: detectionText, courseId, curriculumId, user });
    courseId = detected.courseId;
    curriculumId = detected.curriculumId;

    if (courseId && curriculumId && user.role === ROLES.INSTRUCTOR) {
      const termDecision = await resolveTermAssignment({
        courseId,
        instructorId: user.id,
        curriculumId,
        academicYear: sharedSettings.academicYear,
        semester: sharedSettings.semester,
      });
      if (termDecision === false) {
        throw new AppError("You are not assigned to this course in the selected curriculum. Ask your Program Chair to update your teaching assignment before importing.", 403);
      }
      if (termDecision === null) {
        const assignedPlacement = await prisma.curriculumCourse.findFirst({
          where: { courseId, curriculumId, instructors: { some: { id: user.id } } },
          select: { courseId: true },
        });
        if (!assignedPlacement) {
          throw new AppError("You are not assigned to this course in the selected curriculum. Ask your Program Chair to update your teaching assignment before importing.", 403);
        }
      }
    }

    let { contents: sanitized, unmapped } = await mapImportedTextToContents({
      rawText: mappingText,
      structure,
      sourceBlocks,
      stream: true,
    });
    const sdgMapping = await require("../../sdg").mapDocumentSdgs(sanitized, structure);
    sanitized = sdgMapping.contents;
    warnings.push(...sdgMapping.issues);
    // The file's PO matrix rows survive only in this sidecar; sanitizeMapped drops
    // them from contents because the loop is fully locked.
    const docPOs = collectDocLoopRows(sanitized);
    const selectionEvidence = await collectImportedSelectionEvidence(sanitized, structure);

    // no DB writes yet — metadata sync happens against latest records
    let base = initializeSyllabusContent(structure);
    for (const [k, v] of Object.entries(sanitized)) base[k] = v;
    delete base._unmapped;
    base = stripDocLoopRows(base);
    base = applyStoredDefaultsToContents(base, structure, template.lockedFields || {});
    const { parseFragment } = await import("parse5");
    const textContent = (node) => node.nodeName === "#text" ? node.value
      : (node.childNodes || []).map(textContent).join("");
    const importedHours = {};
    for (const field of structure.variables ?? []) {
      if (!["contact_hours_lec", "contact_hours_lab"].includes(field.binding)) continue;
      const text = textContent(parseFragment(String(sanitized[field.name] ?? ""))).trim();
      const hours = Number(text);
      if (text && Number.isFinite(hours) && hours >= 0) importedHours[field.binding] = hours;
    }
    for (const loop of structure.loops || []) {
      for (const field of (loop.fields || []).filter((entry) => entry.locked && (!entry.valueSource || entry.valueSource === "template"))) {
        const changedRows = (sanitized[loop.name] || []).flatMap((row, index) => {
          const imported = textContent(parseFragment(String(row[field.name] || ""))).replace(/\s+/g, " ").trim();
          const retained = textContent(parseFragment(String(base[loop.name]?.[index]?.[field.name] || ""))).replace(/\s+/g, " ").trim();
          return imported && imported !== retained ? [index + 1] : [];
        });
        if (changedRows.length) warnings.push(`${loop.label || loop.name}: imported ${field.label || field.name} differs in row${changedRows.length === 1 ? "" : "s"} ${changedRows.join(", ")}. The template's locked values were retained.`);
      }
    }

    // Managed templates use the current program catalog at commit time.
    // Legacy template choices must not filter those imported rows first.
    if (!require("../../settings").hasManagedFields(structure)) {
      const reconciled = reconcileImportedProgramOutcomes({
        contents: base, templateLockedFields: template.lockedFields,
        templateStructure: structure, docPOs,
      });
      base = reconciled.contents;
    }

    if (courseId) {
      const latestMeta = await resolveLatestCourseMetadata({ courseId, curriculumId, user });
      if (latestMeta) {
        base = applyCourseMetadataToContents(base, structure, latestMeta, {
          overwriteMetadata: true,
          preserveDocumentContent: true,
        });
      }
    }

    const stats = computeImportStats(structure, base);

    // Carry the document's PO rows into the returned contents so the two-phase
    // client round-trips them back on commit; phase 2 reads them from _importMeta.
    const returnContents = { ...base, _importMeta: {
      documentProgramOutcomes: docPOs, selectionEvidence,
      unmapped, stats, warnings, filename: originalname, importedAt: new Date().toISOString(),
    } };

    const availablePlacements = detected.courseNotFound ? await prisma.curriculumCourse.findMany({
      where: { instructors: { some: { id: user.id } } },
      select: { courseId: true, curriculumId: true, semester: true,
        course: { select: { courseCode: true, title: true } }, curriculum: { select: { name: true } } },
      orderBy: { course: { title: "asc" } },
    }) : [];
    return {
      templateId,
      courseId: courseId || null,
      curriculumId: curriculumId || null,
      courseNotFound: Boolean(detected.courseNotFound),
      detectedCourse: detected.detectedCourse ? { ...detected.detectedCourse,
        lectureHours: importedHours.contact_hours_lec, labHours: importedHours.contact_hours_lab,
      } : null,
      suggestedCurriculumId: detected.suggestedCurriculumId || null,
      availableCourses: availablePlacements.map(placement => ({ courseId: placement.courseId, curriculumId: placement.curriculumId,
        code: placement.course.courseCode, title: placement.course.title, curriculumName: placement.curriculum.name,
        unavailableReason: getPlacementTermBlockMessage(placement.semester, sharedSettings.semester) })),
      contents: returnContents,
      unmapped,
      stats,
      warnings,
      docPOs,
    };
  } finally {
    await cleanupUploadTempFiles(tmpPath, file);
  }
}

/**
 * Phase 2 of import: commit the user-reviewed contents into a new DRAFT
 * syllabus row. Canonical identity fields (code, title, units, hours) are
 * re-applied from the current DB records rather than trusting stale text from
 * the document. Only the description prefers imported text and takes the
 * curriculum-course value when the import leaves it empty.
 *
 * @param {Object} payload
 * @param {string} payload.templateId
 * @param {string} [payload.courseId]
 * @param {string} [payload.curriculumId]
 * @param {Object} payload.contents - reviewed contents from phase 1
 * @param {Object} payload.user - req.user (actor)
 * @returns {Promise<Syllabus>} created DRAFT syllabus
 */
async function createImportedDraftFromContents(payload) {
  let { templateId, courseId, curriculumId, contents, user, newCourse } = payload;
  const selections = Syllabus.pick({ selectedProgramOutcomeIds: true, choiceSelections: true, standardsRevision: true }).parse(payload);
  if (newCourse) {
    throw new AppError("Course creation is not available during import. Select an assigned course or ask your Program Chair to update the catalog.", 403);
  }

  // Import writes its draft directly (not through syllabus.createDraft), so the
  // semester window must be asserted here or imports would bypass the deadline.
  const settingsService = require("../../settings");
  await settingsService.assertSyllabusWindowOpen({
    allowAdmin: user?.role === ROLES.ADMIN,
  });
  const sharedSettings = await settingsService.getSettings();
  templateId = sharedSettings.defaultTemplateId || templateId;


  if (!templateId || !courseId) throw new AppError("templateId and courseId are required.", 400);

  templateId = (templateId || "").toString().trim() || null;
  courseId = (courseId || "").toString().trim() || null;
  curriculumId = (curriculumId || "").toString().trim() || null;

  if (courseId && !curriculumId) {
    const cc = await prisma.curriculumCourse.findFirst({
      where: { courseId },
      select: { curriculumId: true },
    });
    if (!cc) {
      // The draft needs a placement to hang off, and the only candidates left
      // are curricula this request never named. Picking one — newest first, as
      // this used to — files the course inside an arbitrary program's
      // structure, so ask for the decision instead of inventing it.
      throw new AppError(
        "This course is not placed in a curriculum yet. Select the curriculum it belongs to.",
        400,
      );
    }
    curriculumId = cc.curriculumId;
  }

  // The import can file a draft for any course it detected, so the same
  // authoring scope that drives the lists is enforced here.
  const placement = curriculumId
    ? await prisma.curriculumCourse.findUnique({
        where: { curriculumId_courseId: { curriculumId, courseId } },
        select: {
          semester: true,
          instructors: { select: { id: true } },
          curriculum: { select: { programId: true } },
        },
      })
    : null;
  await assertCanCreateForPlacement({ actor: user, placement });
  const termBlockMessage = getPlacementTermBlockMessage(placement?.semester, sharedSettings.semester);
  if (termBlockMessage) throw new AppError(termBlockMessage, 400);

  if (!contents || typeof contents !== "object" || Array.isArray(contents)) throw new AppError("A contents object is required.", 400);

  const template = await prisma.template.findFirst({ where: { id: templateId } });
  if (!template) throw new AppError("Template not found.", 404);
  if (!template.structure) throw new AppError("Template has no extracted structure.", 400);
  const structure = normalizeValueSources(template.structure);

  const incoming = { ...contents };
  delete incoming._unmapped;

  // The document's PO rows ride in via the sidecar keys (one-shot) or
  // _importMeta.documentProgramOutcomes (two-phase client round-trip). Grab them
  // before sanitizeMapped clamps contents back to structure keys and drops both.
  const docPOs = collectDocLoopRows(incoming) || incoming._importMeta?.documentProgramOutcomes || null;

  const sanitized = await sanitizeMapped(incoming, structure);

  let base = initializeSyllabusContent(structure);
  for (const [k, v] of Object.entries(sanitized)) base[k] = v;
  base = applyStoredDefaultsToContents(base, structure, template.lockedFields || {});

  const latestMeta = await resolveLatestCourseMetadata({ courseId, curriculumId, user });
  if (!latestMeta) throw new AppError("Course not found.", 404);

  const academicYear = latestMeta.academicYear;
  const semester = latestMeta.semester;
  const yearLevel = latestMeta.yearLevel;

  let existing;
  if (curriculumId) {
    existing = await prisma.syllabus.findFirst({
      where: { courseId, curriculumId, academicYear, semester, OR: [{ archived: null }, { archived: false }] },
    });
  } else {
    existing = await prisma.syllabus.findFirst({
      where: { courseId, academicYear, semester, OR: [{ archived: null }, { archived: false }] },
    });
  }
  if (existing) {
    throw new AppError("A syllabus already exists for this course, curriculum, academic year, and semester.", 409);
  }

  // Program outcomes reconciliation:
  // Strips unmatched POs not in the template's choices, preserves matched ones,
  // renumbers them sequentially (PO1, PO2...) matching wizard behavior, and aligns matrix loops.
  let resolvedPOs = [];
  let contentsWithPo = base;
  if (!settingsService.hasManagedFields(structure)) {
    const reconciled = reconcileImportedProgramOutcomes({
      contents: base,
      templateLockedFields: template.lockedFields,
      templateStructure: structure,
      docPOs,
    });
    resolvedPOs = reconciled.resolvedPOs;
    contentsWithPo = reconciled.contents;
  }

  const finalContents = applyCourseMetadataToContents(
    contentsWithPo, structure, latestMeta,
    { overwriteMetadata: true, preserveDocumentContent: true, boldCourseTitle: true }
  );

  const assignedInstructorIds = latestMeta.curriculum?.instructors?.map((i) => i.id) ?? [];
  const instructorIds = assignedInstructorIds.length ? assignedInstructorIds : (user?.id ? [user.id] : []);

  let importMeta = contents._importMeta || null;
  let storedContents = importMeta ? { ...finalContents, _importMeta: importMeta } : finalContents;
  const sdgMapping = await require("../../sdg").mapDocumentSdgs(storedContents, structure);
  storedContents = sdgMapping.contents;

  const { resolveSyllabusStandards } = require("./standards.service");
  let importedSelections = { selectedProgramOutcomeIds: [], choiceSelections: {} };
  if (settingsService.hasManagedFields(structure)) {
    const context = await settingsService.creationContext({ courseId, curriculumId, templateId, actor: user });
    let evidence = importMeta?.selectionEvidence ?? await collectImportedSelectionEvidence(incoming, structure);
    if (evidence.version !== 2 || !evidence.outcomeRows) {
      const rowEvidence = await collectImportedSelectionEvidence(incoming, structure);
      evidence = { ...rowEvidence, choices: evidence.choices };
    }
    importedSelections = await resolveImportedSelections({ evidence, context });
    importMeta = { ...importMeta, warnings: [...(importMeta?.warnings ?? []), ...(importedSelections.warnings ?? [])] };
    storedContents = { ...storedContents, _importMeta: importMeta };
  }
  const standards = await resolveSyllabusStandards({
    template, templateId, courseId, curriculumId, academicYear, semester, yearLevel,
    status: "DRAFT", contents: storedContents, selectedProgramOutcomes: [],
    choiceSelections: { ...importedSelections.choiceSelections,
      ...(sdgMapping.courseIds.length ? { [require("@syllabus-system/shared").COURSE_SDG_SELECTION]: sdgMapping.courseIds } : {}),
      ...selections.choiceSelections },
  }, { selectedProgramOutcomeIds: selections.selectedProgramOutcomeIds ?? importedSelections.selectedProgramOutcomeIds,
    importedRowIdentities: importedSelections.importedRowIdentities, standardsRevision: selections.standardsRevision });
  if (standards.snapshot) storedContents = standards.contents;

  const syllabus = await prisma.syllabus.create({
    data: {
      courseId,
      curriculumId,
      templateId,
      academicYear,
      semester,
      yearLevel,
      creatorId: user.id,
      contents: storedContents,
      selectedProgramOutcomes: standards.snapshot ? standards.selectedProgramOutcomes : resolvedPOs,
      choiceSelections: { ...importedSelections.choiceSelections,
        ...(sdgMapping.courseIds.length ? { [require("@syllabus-system/shared").COURSE_SDG_SELECTION]: sdgMapping.courseIds } : {}),
        ...selections.choiceSelections },
      ...(standards.snapshot ? { standardsSnapshot: standards.snapshot, choiceSelections: standards.snapshot.choiceSelections } : {}),
      instructors: { connect: instructorIds.map((id) => ({ id })) },
    },
    include: {
      instructors: { select: { id: true, name: true } },
      curriculum: { select: { id: true, name: true } },
      courses: { select: { courseCode: true, title: true } },
    },
  });

  return syllabus;
}

/**
 * One-shot import: run phase 1 analysis and immediately create the DRAFT
 * syllabus, persisting analysis provenance (_importMeta) with the row for
 * later review of what the LLM skipped.
 */
async function importAndCreateDraft({ file, body, user }) {
  const analysis = await analyzeImportedFile({ file, body, user });

  if (analysis.courseNotFound) {
    return {
      courseNotFound: true,
      ...analysis,
    };
  }

  const syllabus = await createImportedDraftFromContents({
    templateId: analysis.templateId,
    courseId: analysis.courseId,
    curriculumId: analysis.curriculumId,
    selectedProgramOutcomeIds: typeof body.selectedProgramOutcomeIds === "string" ? JSON.parse(body.selectedProgramOutcomeIds) : body.selectedProgramOutcomeIds,
    choiceSelections: typeof body.choiceSelections === "string" ? JSON.parse(body.choiceSelections) : body.choiceSelections,
    standardsRevision: body.standardsRevision,
    contents: {
      ...analysis.contents,
      _importMeta: {
        ...analysis.contents._importMeta,
        unmapped: analysis.unmapped || [],
        stats: analysis.stats || null,
        warnings: analysis.warnings || [],
        filename: file?.originalname || "imported-syllabus",
        importedAt: new Date().toISOString(),
        documentProgramOutcomes: analysis.docPOs || null,
      },
    },
    user,
  });

  return syllabus;
}

/**
 * Pre-commit PDF preview for the import review screen. Renders from the
 * template + client-provided contents because no syllabus row exists yet.
 */
async function previewImportedContentsPdf({ templateId, contents, courseId, curriculumId, selectedProgramOutcomeIds, choiceSelections, standardsRevision, user }) {
  if (!templateId || typeof templateId !== "string") throw new AppError("templateId is required.", 400);
  if (!contents || typeof contents !== "object" || Array.isArray(contents)) {
    throw new AppError("A contents object is required.", 400);
  }
  const template = await prisma.template.findFirst({ where: { id: templateId }, select: { id: true, structure: true, name: true } });
  if (!template) throw new AppError("Template not found.", 404);
  const sdgMapping = await require("../../sdg").mapDocumentSdgs(contents, template.structure);
  contents = sdgMapping.contents;
  choiceSelections = { ...(sdgMapping.courseIds.length ? {
    [require("@syllabus-system/shared").COURSE_SDG_SELECTION]: sdgMapping.courseIds,
  } : {}), ...choiceSelections };

  if (require("../../settings").hasManagedFields(template.structure)) {
    const context = await require("../../settings").creationContext({ courseId, curriculumId, actor: user, templateId });
    const importedSelections = await resolveImportedSelections({
      evidence: await collectImportedSelectionEvidence(contents, template.structure), context,
    });
    const settings = await require("../../settings").getSettings();
    const resolved = await require("./standards.service").resolveSyllabusStandards({
      template, templateId, courseId, curriculumId, contents, status: "DRAFT",
      academicYear: settings.academicYear, semester: settings.semester,
      selectedProgramOutcomes: [], choiceSelections: choiceSelections ?? {},
    }, { selectedProgramOutcomeIds: selectedProgramOutcomeIds ?? importedSelections.selectedProgramOutcomeIds,
      importedRowIdentities: importedSelections.importedRowIdentities, standardsRevision });
    contents = resolved.contents;
  }

  const effectiveContents = fillEmptyWithPlaceholders(
    contents,
    template.structure,
  );

  const { buffer } = await templateService.generateTemplateDocument(
    templateId,
    normalizeCurriculumPoCoContents(effectiveContents, template.structure),
  );
  return {
    buffer: await convertDocxBufferToPdf(buffer),
    filename: `${template.name.replace(/\s+/g, "_")}-import-preview.pdf`,
  };
}

module.exports = {
  analyzeImportedFile,
  createImportedDraftFromContents,
  importAndCreateDraft,
  previewImportedContentsPdf,
};
