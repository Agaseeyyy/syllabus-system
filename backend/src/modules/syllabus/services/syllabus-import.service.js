const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { AppError } = require("../../../shared/utils/AppError");
const { prisma } = require("../../../shared/lib/db");
const { ROLES } = require("../../../shared/constants/roles");
const { getPlacementTermBlockMessage } = require("../../../shared/utils/academic-term");
const { Syllabus } = require("@syllabus-system/shared");
const { templateService } = require("../../templates");
const {
  normalizeProgramPoCoContents,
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
  detectCourseAndProgram,
  extractDocumentCourseIdentity,
  parseCourseOverrideFlag,
  evaluateImportCourseDecision,
} = require("../import/course-resolver");
const { collectImportedSelectionEvidence, resolveImportedSelections } = require("../import/selections");
const { importProgressAt } = require("../import/import-progress");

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
 * Phase 1 of import: extract text, auto-detect course/program, LLM-map onto
 * the template structure, and overlay authoritative metadata.
 *
 * Performs NO database writes — the client reviews the returned analysis
 * before committing via createImportedDraftFromContents (phase 2).
 *
 * @returns {Promise<{templateId, courseId, programId, contents, unmapped, stats}>}
 * @throws {AppError} 400 on bad file/template, 404 on missing template,
 *   502 on LLM mapping failure
 */
async function analyzeImportedFile({ file, body, user, onProgress = null }) {
  onProgress?.(importProgressAt("Validating document"));
  if (!file) throw new AppError("A file upload is required.", 400);
  const originalname = file.originalname || "upload";
  const ext = path.extname(originalname).toLowerCase();
  const isPdf = file.mimetype === "application/pdf" ||
    (Buffer.isBuffer(file.buffer) && file.buffer.subarray(0, 5).toString("ascii") === "%PDF-");
  if (ext !== ".docx" || isPdf) throw new AppError("Only .docx files are permitted.", 400);
  let courseId = (body.courseId || "").toString().trim() || null;
  let programId = (body.programId || "").toString().trim() || null;
  const requestedCourseId = courseId;
  const requestedProgramId = programId;
  // Explicit user opt-in only: the client sends this solely after the user
  // confirms a course decision. It skips the decision gate below, never the
  // course/program existence or instructor-assignment validation.
  const allowCourseOverride = parseCourseOverrideFlag(body.allowCourseOverride);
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

    onProgress?.(importProgressAt(
      "Extracting sections and tables",
      "Parsing the DOCX sections and tables.",
    ));
    const annotationDimensions = programId
      ? await require("../../annotations/settings").readProgramAnnotationDimensions(programId).catch(() => undefined)
      : undefined;
    const sections = await extractImportedSections(tmpPath, { annotationDimensions });
    const extracted = serializeSectionsForLlm(sections);
    if (!extracted) throw new AppError("Failed to extract text from file.", 400);
    const mappingText = serializeSectionsForLlm(sections, { includeBlockIds: true });
    const sourceBlocks = buildImportSourceBlocks(sections);
    const warnings = [];

    onProgress?.(importProgressAt(
      "Checking course details",
      "Comparing the document course code with the selected course.",
    ));
    // Detection needs contiguous labels and values; rich HTML can split a
    // course code across styled runs and leave only prerequisites readable.
    const detectionText = sections.map((section) => section.type === "table"
      ? (section.fullRows || []).map((row) => row.join("\t")).join("\n")
      : section.fullText || "").join("\n");
    const detected = await detectCourseAndProgram({ extractedText: detectionText, courseId, programId, user });
    courseId = detected.courseId;
    programId = detected.programId;

    if (courseId && programId && user.role === ROLES.INSTRUCTOR) {
      const assignedPlacement = await prisma.programCourse.findFirst({
        where: { courseId, programId, instructors: { some: { id: user.id } } },
        select: { courseId: true },
      });
      if (!assignedPlacement) {
        throw new AppError("You are not assigned to this course in the selected program. Ask your Program Chair to update your teaching assignment before importing.", 403);
      }
    }

    // --- early course decision, before any AI mapping -----------------------
    // The document identity is read even when the caller supplied explicit
    // course/program ids (detectCourseAndProgram short-circuits those), so a
    // selected-course mismatch or a missing document code asks first instead
    // of being mapped silently. Existence checks above the gate run on every
    // pass, override included.
    let selectedCourse = null;
    if (requestedCourseId) {
      selectedCourse = await prisma.courses.findUnique({
        where: { id: requestedCourseId },
        select: { courseCode: true, title: true },
      });
      if (!selectedCourse) throw new AppError("Course not found.", 404);
    }
    if (requestedProgramId) {
      const selectedProgram = await prisma.program.findUnique({
        where: { id: requestedProgramId },
        select: { id: true },
      });
      if (!selectedProgram) throw new AppError("Program not found.", 404);
    }

    const documentCourse = extractDocumentCourseIdentity(detectionText);
    const courseDecision = evaluateImportCourseDecision({
      documentCourseCode: documentCourse.courseCode,
      selectedCourseCode: selectedCourse?.courseCode || null,
      hasSelectedCourse: Boolean(requestedCourseId),
      resolvedCourseId: courseId,
      resolvedProgramId: programId,
      courseNotFound: Boolean(detected.courseNotFound),
      allowCourseOverride,
    });

    if (courseDecision.requiresCourseDecision) {
      const availablePlacements = await prisma.programCourse.findMany({
        where: { instructors: { some: { id: user.id } } },
        select: { courseId: true, programId: true, semester: true,
          course: { select: { courseCode: true, title: true } }, program: { select: { name: true } } },
        orderBy: { course: { title: "asc" } },
      });
      return {
        templateId,
        courseId: courseId || null,
        programId: programId || null,
        courseNotFound: courseDecision.courseNotFound,
        courseCodeMissing: courseDecision.courseCodeMissing,
        courseMismatch: courseDecision.courseMismatch,
        requiresCourseDecision: true,
        detectedCourse: detected.detectedCourse ? { ...detected.detectedCourse } : { ...documentCourse },
        selectedCourse: selectedCourse ? {
          courseId: requestedCourseId,
          programId: programId || requestedProgramId || null,
          courseCode: selectedCourse.courseCode,
          title: selectedCourse.title,
        } : null,
        suggestedProgramId: detected.suggestedProgramId || null,
        availableCourses: availablePlacements.map(placement => ({ courseId: placement.courseId, programId: placement.programId,
          code: placement.course.courseCode, title: placement.course.title, programName: placement.program.name,
          unavailableReason: getPlacementTermBlockMessage(placement.semester, sharedSettings.semester) })),
        contents: null,
        unmapped: [],
        stats: null,
        warnings: [],
        docPOs: null,
      };
    }

    onProgress?.(importProgressAt(
      "Mapping content to template",
      "Mapping extracted content to template variables and loops.",
    ));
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

    onProgress?.(importProgressAt(
      "Synchronizing course metadata",
      "Applying the current course record to the imported content.",
    ));
    if (courseId) {
      const latestMeta = await resolveLatestCourseMetadata({ courseId, programId, user });
      if (latestMeta) {
        base = applyCourseMetadataToContents(base, structure, latestMeta, {
          overwriteMetadata: true,
          preserveDocumentContent: true,
          reuseLatestContents: false,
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

    return {
      templateId,
      courseId: courseId || null,
      programId: programId || null,
      courseNotFound: courseDecision.courseNotFound,
      courseCodeMissing: false,
      courseMismatch: false,
      requiresCourseDecision: false,
      detectedCourse: detected.detectedCourse ? { ...detected.detectedCourse,
        lectureHours: importedHours.contact_hours_lec, labHours: importedHours.contact_hours_lab,
      } : null,
      suggestedProgramId: detected.suggestedProgramId || null,
      availableCourses: [],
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
 * program-course value when the import leaves it empty.
 *
 * @param {Object} payload
 * @param {string} payload.templateId
 * @param {string} [payload.courseId]
 * @param {string} [payload.programId]
 * @param {Object} payload.contents - reviewed contents from phase 1
 * @param {Object} payload.user - req.user (actor)
 * @returns {Promise<Syllabus>} created DRAFT syllabus
 */
async function createImportedDraftFromContents(payload) {
  let { templateId, courseId, programId, contents, user, newCourse, onProgress = null } = payload;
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
  programId = (programId || "").toString().trim() || null;

  if (courseId && !programId) {
    const cc = await prisma.programCourse.findFirst({
      where: { courseId },
      select: { programId: true },
    });
    if (!cc) {
      // The draft needs a placement to hang off, and the only candidates left
      // are programs this request never named. Picking one — first, as
      // this used to — files the course inside an arbitrary program's
      // plan, so ask for the decision instead of inventing it.
      throw new AppError(
        "This course is not placed in a program yet. Select the program it belongs to.",
        400,
      );
    }
    programId = cc.programId;
  }

  // The import can file a draft for any course it detected, so the same
  // authoring scope that drives the lists is enforced here.
  const placement = programId
    ? await prisma.programCourse.findUnique({
        where: { programId_courseId: { programId, courseId } },
        select: {
          semester: true,
          instructors: { select: { id: true } },
          programId: true,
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

  const latestMeta = await resolveLatestCourseMetadata({ courseId, programId, user });
  if (!latestMeta) throw new AppError("Course not found.", 404);

  const academicYear = latestMeta.academicYear;
  const semester = latestMeta.semester;
  const yearLevel = latestMeta.yearLevel;

  let existing;
  if (programId) {
    existing = await prisma.syllabus.findFirst({
      where: { courseId, programId, academicYear, semester, OR: [{ archived: null }, { archived: false }] },
    });
  } else {
    existing = await prisma.syllabus.findFirst({
      where: { courseId, academicYear, semester, OR: [{ archived: null }, { archived: false }] },
    });
  }
  if (existing) {
    throw new AppError("A syllabus already exists for this course, program, academic year, and semester.", 409);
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
    { overwriteMetadata: true, preserveDocumentContent: true, boldCourseTitle: true, reuseLatestContents: false }
  );

  const assignedInstructorIds = latestMeta.programCourse?.instructors?.map((i) => i.id) ?? [];
  const instructorIds = assignedInstructorIds.length ? assignedInstructorIds : (user?.id ? [user.id] : []);

  onProgress?.(importProgressAt(
    "Resolving standards and SDGs",
    "Resolving SDG mappings and program standards.",
  ));
  let importMeta = contents._importMeta || null;
  let storedContents = importMeta ? { ...finalContents, _importMeta: importMeta } : finalContents;
  const sdgMapping = await require("../../sdg").mapDocumentSdgs(storedContents, structure);
  storedContents = sdgMapping.contents;

  const { resolveSyllabusStandards } = require("./standards.service");
  let importedSelections = { selectedProgramOutcomeIds: [], choiceSelections: {} };
  if (settingsService.hasManagedFields(structure)) {
    const context = await settingsService.creationContext({ courseId, programId, templateId, actor: user });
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
    template, templateId, courseId, programId, academicYear, semester, yearLevel,
    status: "DRAFT", contents: storedContents, selectedProgramOutcomes: [],
    choiceSelections: { ...importedSelections.choiceSelections,
      ...(sdgMapping.courseIds.length ? { [require("@syllabus-system/shared").COURSE_SDG_SELECTION]: sdgMapping.courseIds } : {}),
      ...selections.choiceSelections },
  }, { selectedProgramOutcomeIds: selections.selectedProgramOutcomeIds ?? importedSelections.selectedProgramOutcomeIds,
    importedRowIdentities: importedSelections.importedRowIdentities, standardsRevision: selections.standardsRevision });
  if (standards.snapshot) storedContents = standards.contents;

  onProgress?.(importProgressAt(
    "Creating draft syllabus",
    "Saving the imported draft syllabus.",
  ));
  const syllabus = await prisma.syllabus.create({
    data: {
      courseId,
      programId,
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
      program: { select: { id: true, name: true } },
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
async function importAndCreateDraft({ file, body, user, onProgress = null }) {
  const analysis = await analyzeImportedFile({ file, body, user, onProgress });

  if (analysis.requiresCourseDecision || analysis.courseNotFound) {
    return analysis;
  }

  const syllabus = await createImportedDraftFromContents({
    templateId: analysis.templateId,
    courseId: analysis.courseId,
    programId: analysis.programId,
    selectedProgramOutcomeIds: typeof body.selectedProgramOutcomeIds === "string" ? JSON.parse(body.selectedProgramOutcomeIds) : body.selectedProgramOutcomeIds,
    choiceSelections: typeof body.choiceSelections === "string" ? JSON.parse(body.choiceSelections) : body.choiceSelections,
    standardsRevision: body.standardsRevision,
    onProgress,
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
async function previewImportedContentsPdf({ templateId, contents, courseId, programId, selectedProgramOutcomeIds, choiceSelections, standardsRevision, user }) {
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
    const context = await require("../../settings").creationContext({ courseId, programId, actor: user, templateId });
    const importedSelections = await resolveImportedSelections({
      evidence: await collectImportedSelectionEvidence(contents, template.structure), context,
    });
    const settings = await require("../../settings").getSettings();
    const resolved = await require("./standards.service").resolveSyllabusStandards({
      template, templateId, courseId, programId, contents, status: "DRAFT",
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
    normalizeProgramPoCoContents(effectiveContents, template.structure),
    { programId },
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
