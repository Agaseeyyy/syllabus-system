const { AppError } = require("../../shared/utils/AppError");
// §54 read-time normalization: serve wrapper-less stored rubric contents as
// real tables (editor + export) without a data migration. Pure shared util.
const { ensureTableWrappers } = require("../../shared/utils/table-wrappers");
const { prisma } = require("../../shared/lib/db");
const { ROLES } = require("../../shared/constants/roles");
const settingsService = require("../settings");
const {
  initializeSyllabusContent,
  validateTemplateData,
  prefillSelectedProgramOutcomesInContents,
  applyCourseMetadataToContents,
  normalizeProgramPoCoContents,
  templateService,
  fillEmptyWithPlaceholders,
  normalizeValueSources,
  learningPlanColumnRoles,
  allowsIndependentWeeklySources,
  renderCache,
  structureFingerprint,
} = require("../templates");
const { convertDocxBufferToPdf } = require("../../shared/lib/document-converter");
const { getPlacementTermBlockMessage } = require("../../shared/utils/academic-term");
const { SyllabusStatus } = require("../../shared/lib/db/generated/prisma");
const { Syllabus, COURSE_DESCRIPTION_EVIDENCE } = require("@syllabus-system/shared");
const { applyStoredDefaultsToContents } = require("./import/mapper");
const { resolveSelectedProgramOutcomes, matchSourcePosToCatalog } = require("./utils/program-outcomes");
const programScopeService = require("../../shared/lib/program-scope");
const { hasManagedFields } = settingsService;
const { resolveSyllabusStandards } = require("./services/standards.service");
const {
  NOT_ARCHIVED,
  SYLLABUS_SELECT,
  buildSyllabusFilters,
  buildScopeFilter,
  clampPage,
  mapSyllabus,
  parseOrderBy,
  sortSemesters,
} = require("./syllabus.query");

// §54: normalize only rich-text leaves that actually carry orphan table
// sections. The cheap regex prefilter keeps this a no-op for the vast majority
// of cells; ensureTableWrappers is itself idempotent and byte-preserving for
// every other value. Applied on the GET path only (no stored-data migration).
function normalizeContentsTableWrappers(contents) {
  if (!contents || typeof contents !== "object") return contents;
  const visit = (value) => {
    if (typeof value === "string") {
      return /<(thead|tbody|tfoot|tr)\b/i.test(value) ? ensureTableWrappers(value) : value;
    }
    if (Array.isArray(value)) return value.map(visit);
    if (value && typeof value === "object") {
      const copy = { ...value };
      for (const key of Object.keys(copy)) copy[key] = visit(copy[key]);
      return copy;
    }
    return value;
  };
  return visit(contents);
}

async function listSyllabus({
  actor,
  courseId,
  programId,
  academicYear,
  includeArchived = false,
  q,
  scope,
  status,
  semester,
  sort,
  page,
  pageSize,
} = {}) {
  // Syllabi are readable across owners and academic terms for reference.
  const baseFilters = [];
  if (!includeArchived) baseFilters.push(NOT_ARCHIVED);
  baseFilters.push(
    ...buildSyllabusFilters({
      q,
      status,
      academicYear,
      semester,
      courseId,
      programId,
    }),
  );

  const scopeFilter = buildScopeFilter(actor, scope);
  const where = {
    AND: [...baseFilters, ...(scopeFilter ? [scopeFilter] : [])],
  };
  const orderBy = parseOrderBy(sort);

  // Draft pickers and detail pages omit paging and keep the bare-array shape.
  if (page === undefined && pageSize === undefined) {
    const rows = await prisma.syllabus.findMany({
      where,
      select: SYLLABUS_SELECT,
      orderBy,
    });
    return rows.map(mapSyllabus);
  }

  const pagination = clampPage({ page, pageSize });
  const mineFilter = buildScopeFilter(actor, "mine");
  const facetFilters = includeArchived ? [] : [NOT_ARCHIVED];
  if (scopeFilter) facetFilters.push(scopeFilter);

  const [rows, total, mineCount, allCount, academicYearRows, semesterRows] =
    await Promise.all([
      prisma.syllabus.findMany({
        where,
        select: SYLLABUS_SELECT,
        orderBy,
        skip: pagination.skip,
        take: pagination.pageSize,
      }),
      prisma.syllabus.count({ where }),
      // Scope tab counts use every active filter except the scope itself, so
      // switching tabs keeps the search and term context.
      mineFilter
        ? prisma.syllabus.count({ where: { AND: [...baseFilters, mineFilter] } })
        : Promise.resolve(0),
      prisma.syllabus.count({ where: { AND: baseFilters } }),
      prisma.syllabus.findMany({
        where: { AND: facetFilters },
        distinct: ["academicYear"],
        select: { academicYear: true },
        orderBy: { academicYear: "desc" },
      }),
      prisma.syllabus.findMany({
        where: { AND: facetFilters },
        distinct: ["semester"],
        select: { semester: true },
      }),
    ]);

  return {
    syllabi: rows.map(mapSyllabus),
    total,
    page: pagination.page,
    pageSize: pagination.pageSize,
    counts: { mine: mineCount, all: allCount },
    academicYears: academicYearRows
      .map((row) => row.academicYear)
      .filter(Boolean),
    semesters: sortSemesters(semesterRows.map((row) => row.semester)),
  };
}

// The placement row decides semester, year level, description, prerequisites,
// and the assigned instructor list for a course placed in a program.
function getProgramCourse(programId, courseId) {
  return prisma.programCourse.findUnique({
    where: { programId_courseId: { programId, courseId } },
    select: {
      semester: true,
      yearLevel: true,
      programId: true,
      courseDescription: true,
      prerequisites: true,
      corequisites: true,
      instructors: {
        select: { id: true, name: true, email: true, title: true, credentials: true },
      },
      program: { select: { id: true, name: true } },
    },
  });
}

// A placement outside the active semester is either not started or already
// finished, so its syllabus would be worked on the wrong schedule. An unset
// academic year means the term was never configured, so nothing is blocked.
function assertPlacementTermIsActive(programCourse, settings) {
  if (!settings.academicYear) return;

  const message = getPlacementTermBlockMessage(
    programCourse?.semester,
    settings.semester,
  );
  if (message) throw new AppError(message, 400);
}

async function createDraft(data, options = {}) {
  await settingsService.assertSyllabusWindowOpen({
    allowAdmin: options.actor?.role === ROLES.ADMIN,
  });

  const parsedData = Syllabus.safeParse(data);
  if (!parsedData.success) {
    throw parsedData.error;
  }

  const creatorId = options.creatorId ?? parsedData.data.creatorId;
  const { courseId, programId } = parsedData.data;

  const settings = await settingsService.getSettings();
  if (settings.defaultTemplateId) parsedData.data.templateId = settings.defaultTemplateId;
  const academicYear = parsedData.data.academicYear || settings.academicYear;

  const template = await prisma.template.findFirst({
    where: { id: parsedData.data.templateId },
  });
  if (!template) throw new AppError("Template not found.", 404);
  if (!template.structure)
    throw new AppError("Template has no extracted structure.", 400);
  template.structure = normalizeValueSources(template.structure);

  const course = await prisma.courses.findUnique({
    where: { id: courseId },
    select: {
      courseCode: true,
      title: true,
      units: true,
      classes: { select: { type: true, hours: true } },
    },
  });
  if (!course) throw new AppError("Course not found.", 404);
  // A generic elective slot is a placeholder, not a course. The chair maps it
  // to a real catalog course first, so the syllabus is never authored against
  // a title like "ELECTIVE 2".
  if (/^(is\s+)?elective\b/i.test(course.title.trim())) {
    throw new AppError(
      "Map this elective slot to a course before creating its syllabus.",
      400,
    );
  }
  const programCourse = await getProgramCourse(programId, courseId);
  await programScopeService.assertCanCreateForPlacement({
    actor: options.actor,
    placement: programCourse,
  });
  assertPlacementTermIsActive(programCourse, settings);

  const semester = programCourse?.semester || parsedData.data.semester || "1st Semester";
  const existing = await prisma.syllabus.findFirst({
    where: { courseId, programId, academicYear, semester },
    select: { id: true },
  });

  if (existing) {
    const err = new AppError(
      "A syllabus already exists for this course, program, academic year, and semester.",
      409,
    );
    err.data = { existingSyllabusId: existing.id };
    throw err;
  }

  const assignedInstructorIds =
    programCourse?.instructors?.map((i) => i.id) ?? [];
  const instructorIds = assignedInstructorIds.length
    ? assignedInstructorIds
    : [creatorId];

  const yearLevel = programCourse?.yearLevel?.[0] || parsedData.data.yearLevel || 1;

  const buildContent = applyStoredDefaultsToContents(
    initializeSyllabusContent(template.structure),
    template.structure,
    template.lockedFields,
  );
  require("../sdg").assertCourseSdgSelection(template.structure, parsedData.data.choiceSelections, buildContent);

  const { findProgramOutcomesInLockedFields } = require("../templates");
  const availablePOs = findProgramOutcomesInLockedFields(template.lockedFields);
  const rawResolvedPOs = resolveSelectedProgramOutcomes(
    parsedData.data.selectedProgramOutcomes,
    undefined,
    availablePOs,
  );

  const resolvedPOs = rawResolvedPOs.map((po, index) => {
    const rawText =
      typeof po === "string" ? po : String(po?.text ?? po?.description ?? po?.label ?? "");
    const cleanText = rawText.replace(/^PO\s*\d+\s*:\s*/i, "").trim();
    return {
      id: `PO${index + 1}`,
      text: cleanText,
    };
  });

  const contentsWithPo = prefillSelectedProgramOutcomesInContents(
    buildContent,
    template.structure,
    resolvedPOs,
    template.lockedFields,
  );

  const { selectedProgramOutcomeIds, standardsRevision } = parsedData.data;
  const createData = {
      templateId: template.id,
      courseId,
      programId,
      status: SyllabusStatus.DRAFT,
      archived: false,
      selectedProgramOutcomes: resolvedPOs,
      ...(parsedData.data.choiceSelections ? { choiceSelections: parsedData.data.choiceSelections } : {}),
      academicYear,
      semester,
      yearLevel,
      creatorId,
      contents: applyCourseMetadataToContents(
        contentsWithPo,
        template.structure,
        {
          course: {
            courseCode: course.courseCode,
            title: course.title,
            units: course.units + ' units',
            classes: course.classes,
          },
          programCourse: programCourse
            ? {
                courseDescription: programCourse.courseDescription,
                prerequisites: programCourse.prerequisites,
                corequisites: programCourse.corequisites,
                instructors: programCourse.instructors,
                program: programCourse.program,
              }
            : null,
          academicYear,
          semester,
          yearLevel,
        },
        { boldCourseTitle: true, seedPreparedBy: true },
      ),
      instructors: {
        connect: instructorIds.map((id) => ({ id })),
      },
    };
  const standards = await resolveSyllabusStandards({ ...createData, template, status: "DRAFT" }, {
    selectedProgramOutcomeIds, standardsRevision, strict: true,
  });
  if (standards.snapshot) {
    createData.standardsSnapshot = standards.snapshot;
    createData.selectedProgramOutcomes = standards.selectedProgramOutcomes;
    createData.choiceSelections = standards.snapshot.choiceSelections;
  }
  createData.contents = standards.contents;
  if (parsedData.data.courseDescription !== undefined) {
    const description = template.structure.variables?.find(field => field.binding === "course_description");
    createData.contents[description?.name ?? COURSE_DESCRIPTION_EVIDENCE] = parsedData.data.courseDescription;
  }
  const syllabus = await prisma.syllabus.create({
    data: createData,
    include: {
      instructors: { select: { id: true, name: true } },
      program: { select: { id: true, name: true } },
      courses: { select: { courseCode: true, title: true } },
    },
  });

  return syllabus;
}

/**
 * Server-owned citation binding hygiene on every contents save (plan §G):
 *  - `_referenceMapping` is server-owned. Client-supplied copies are never
 *    minted or upgraded: they are stripped, then the stored binding is
 *    restored only for rows that still carry the exact planned topic and
 *    citation cell.
 *  - A save that changes a row's topic or its references cell invalidates
 *    that row's binding. The user's manual text is preserved — invalidating
 *    a coverage claim never erases citations or touches neighboring cells.
 *  - A changed complete bibliography invalidates its dependent bindings.
 *    Explicit weekly registries are independent of additional-reference views.
 */
function reconcileReferenceMappings(incomingContents, existingContents, structure) {
  if (!incomingContents || typeof incomingContents !== "object") return;
  const planLoops = (structure?.loops ?? []).filter(
    (loop) => loop?.semantic?.confirmed === true && loop.semantic.role === "learning_plan" &&
      Boolean(learningPlanColumnRoles(loop).topicField) && Boolean(learningPlanColumnRoles(loop).referencesField),
  );
  const columnsByName = new Map(planLoops.map((loop) => [loop.name, learningPlanColumnRoles(loop)]));
  // Legacy bibliography membership remains exhaustive. Only versioned weekly
  // bindings under confirmed additional-reference templates are independent.
  const bibliographyKeys = new Set(
    [...(structure?.variables ?? []), ...(structure?.loops ?? [])]
      .filter((entry) => entry.resourceContent !== "tools" && (entry.semantic?.role === "references" || ["references", "mixed"].includes(entry.resourceContent)))
      .map((entry) => entry.name),
  );
  const bibliographyChanged = [...bibliographyKeys].some(
    (key) => JSON.stringify(incomingContents[key] ?? null) !== JSON.stringify(existingContents?.[key] ?? null),
  );
  const contextChanged = (structure?.variables ?? []).filter(entry => entry.binding === "course_description" || entry.semantic?.role === "course_description")
    .some(entry => JSON.stringify(incomingContents[entry.name] ?? null) !== JSON.stringify(existingContents?.[entry.name] ?? null));
  for (const [sectionKey, columns] of columnsByName) {
    const incomingRows = Array.isArray(incomingContents[sectionKey]) ? incomingContents[sectionKey] : null;
    if (!incomingRows) continue;
    const existingRows = Array.isArray(existingContents?.[sectionKey]) ? existingContents[sectionKey] : [];
    for (const row of incomingRows) {
      if (!row || typeof row !== "object") continue;
      // 1. Never accept a client-minted binding.
      delete row._referenceMapping;
      if (contextChanged) continue;
      const stored = existingRows.find(
        (candidate) => candidate?._rowId && candidate._rowId === row._rowId,
      );
      const storedBinding = stored?._referenceMapping;
      if (!storedBinding) continue;
      const independentWeeklySources = storedBinding.contractVersion >= 3 && storedBinding.sourceMembership === "weekly";
      if ((independentWeeklySources && !allowsIndependentWeeklySources(structure)) ||
        (bibliographyChanged && !independentWeeklySources)) continue;
      const assessmentScopeChanged = storedBinding.assessmentScope?.some(scope => {
        const scopedRow = incomingRows.find(candidate => candidate._rowId === scope.rowId);
        const previousScope = existingRows.find(candidate => candidate._rowId === scope.rowId);
        return !scopedRow || incomingRows.indexOf(scopedRow) >= incomingRows.indexOf(row) ||
          String(scopedRow[scope.weekField] ?? "") !== scope.weekText ||
          String(scopedRow[scope.topicField] ?? "") !== String(previousScope?.[scope.topicField] ?? "");
      });
      if (assessmentScopeChanged) continue;
      // 2. Restore the stored binding only when this row's citation-relevant
      // cells are byte-identical to the saved state it was planned against.
      const topicUnchanged = String(row[columns.topicField] ?? "") === String(stored[columns.topicField] ?? "");
      const cellUnchanged = String(row[columns.referencesField] ?? "") === String(stored[columns.referencesField] ?? "");
      if (topicUnchanged && cellUnchanged) row._referenceMapping = storedBinding;
    }
  }
}

async function updateDraft(id, data, options = {}) {
  const parsedData = Syllabus.partial().safeParse(data);
  if (!parsedData.success) {
    throw parsedData.error;
  }

  const userId = options.userId ?? data.userId;
  const client = options.client ?? prisma;

  const existing = await client.syllabus.findUnique({
    where: { id },
    include: {
      template: true,
      instructors: { select: { id: true } },
    },
  });

  if (!existing) throw new AppError("Syllabus not found.", 404);
  // Dean Staff has a separate approved-syllabus print-finalization workflow.
  const isStaffFinalizer = options.user?.role === ROLES.STAFF &&
    existing.status === SyllabusStatus.APPROVED && existing.archived !== true;
  if (isStaffFinalizer) {
    if (!canViewSyllabus(existing, options.user)) {
      throw new AppError("Not authorized to edit this syllabus.", 403);
    }
  } else {
    await assertSyllabusEditor(existing, options.user ?? userId, client);
  }

  if (!isStaffFinalizer && existing.status !== SyllabusStatus.DRAFT &&
      existing.status !== SyllabusStatus.REVISION) {
    throw new AppError("Only drafts or revisions can be edited.", 400);
  }

  const expectedVersion = data.expectedUpdatedAt || data.baseUpdatedAt || parsedData.data.expectedUpdatedAt || parsedData.data.baseUpdatedAt;
  if (expectedVersion) {
    const expectedTime = new Date(expectedVersion).getTime();
    const existingTime = new Date(existing.updatedAt).getTime();
    if (!Number.isNaN(expectedTime) && expectedTime !== existingTime) {
      throw new AppError("This syllabus changed while saving. Refresh the draft before saving again.", 409);
    }
  }

  // Pending revision requests are created by the repository workflow. Once
  // consumed, stale form snapshots must not recreate them on a later save.
  if (parsedData.data.contents && !existing.contents?._revisionMeta) {
    delete parsedData.data.contents._revisionMeta;
  }

  // Citation bindings are server-owned: strip client copies, restore stored
  // bindings for untouched rows, invalidate bindings whose topic, citations
  // cell or bibliography moved (before validation so unknown keys never leak
  // into template checks).
  if (parsedData.data.contents) {
    reconcileReferenceMappings(parsedData.data.contents, existing.contents, existing.template?.structure);
  }

  if (parsedData.data.contents && !hasManagedFields(existing.template.structure)) {
    // A patch that also changes the PO selection must re-prefill the contents
    // PO section from the incoming selection, not the stored one.
    const effectivePos =
      parsedData.data.selectedProgramOutcomes ?? existing.selectedProgramOutcomes;
    if (effectivePos) {
      parsedData.data.contents = prefillSelectedProgramOutcomesInContents(
        parsedData.data.contents,
        existing.template.structure,
        effectivePos,
        existing.template.lockedFields,
      );
    }
    parsedData.data.contents = normalizeProgramPoCoContents(
      parsedData.data.contents,
      existing.template.structure,
    );
    validateTemplateData(existing.template.structure, parsedData.data.contents);
  }

  const providedKeys = new Set(Object.keys(data));
  const allowedKeys = new Set(["contents", "selectedProgramOutcomes", "choiceSelections"]);
  const updateData = Object.fromEntries(Object.entries(parsedData.data).filter(([key]) => providedKeys.has(key) && allowedKeys.has(key)));
  if (!hasManagedFields(existing.template.structure) && parsedData.data.selectedProgramOutcomeIds !== undefined) {
    throw new AppError("This legacy template does not use a program settings catalog.", 400);
  }
  const standards = await resolveSyllabusStandards(existing, {
    contents: parsedData.data.contents,
    selectedProgramOutcomeIds: parsedData.data.selectedProgramOutcomeIds,
    choiceSelections: parsedData.data.choiceSelections,
    standardsRevision: parsedData.data.standardsRevision,
    client,
  });
  if (providedKeys.has("contents")) updateData.contents = standards.contents;
  if (standards.snapshot) {
    updateData.contents = standards.contents;
    updateData.standardsSnapshot = standards.snapshot;
    updateData.selectedProgramOutcomes = standards.selectedProgramOutcomes;
    updateData.choiceSelections = standards.snapshot.choiceSelections;
  }
  if (updateData.contents) {
    reconcileReferenceMappings(updateData.contents, existing.contents, existing.template?.structure);
    validateTemplateData(existing.template.structure, updateData.contents);
  }

  try {
    return await client.syllabus.update({
      // A submission or another save must not be overwritten by an in-flight draft save.
      where: { id, status: existing.status, archived: existing.archived, updatedAt: existing.updatedAt },
      data: updateData,
      include: {
        template: true,
        courses: true,
        instructors: { select: { id: true, name: true } },
        program: { select: { id: true, name: true } },
      },
    });
  } catch (error) {
    if (error.code === "P2025") {
      throw new AppError("This syllabus changed while saving. Refresh the draft before saving again.", 409);
    }
    throw error;
  }
}

async function updateDraftField(id, { fieldKey, value, standardsRevision }, options = {}) {
  return prisma.$transaction(async (tx) => {
    // Serialize section patches, then merge against the latest row so saves to
    // different sections cannot overwrite each other's contents snapshots.
    await tx.$queryRaw`SELECT "id" FROM "syllabus" WHERE "id" = ${id} FOR UPDATE`;

    const current = await tx.syllabus.findUnique({
      where: { id },
      select: { contents: true, updatedAt: true },
    });
    if (!current) throw new AppError("Syllabus not found.", 404);

    return updateDraft(id, {
      contents: { ...(current.contents ?? {}), [fieldKey]: value },
      expectedUpdatedAt: current.updatedAt.toISOString(),
      standardsRevision,
      userId: options.userId ?? options.user?.id,
    }, { ...options, client: tx });
  });
}

/**
 * The live program placement is authoritative. Fall back to the syllabus
 * roster only when a legacy syllabus no longer has a placement row.
 */
async function isAssignedToSyllabus(syllabus, userId, client = prisma) {
  if (syllabus.courseId && syllabus.programId) {
    const placement = await client.programCourse.findFirst({
      where: { courseId: syllabus.courseId, programId: syllabus.programId },
      select: { instructors: { select: { id: true } } },
    });
    if (placement) return placement.instructors.some((instructor) => instructor.id === userId);
  }
  return Boolean(syllabus.instructors?.some((instructor) => instructor.id === userId));
}

function canViewSyllabus(_syllabus, user) {
  // Callers already require an authenticated application role. All roles can
  // read syllabi for cross-semester reference; edit handlers check ownership or assignment.
  return Boolean(user?.id);
}

function isSyllabusOwner(syllabus, user) {
  return Boolean(user?.id && syllabus?.creatorId === user.id);
}

async function isSyllabusEditor(syllabus, user, client = prisma) {
  const actor = typeof user === "string" ? { id: user } : user;
  if (!actor?.id) return false;
  if (isSyllabusOwner(syllabus, actor)) return true;
  return isAssignedToSyllabus(syllabus, actor.id, client);
}

async function assertSyllabusEditor(syllabus, user, client = prisma) {
  if (!(await isSyllabusEditor(syllabus, user, client))) {
    throw new AppError(
      "Only the syllabus owner or an assigned instructor can make changes.",
      403,
    );
  }
}

function assertSyllabusOwner(syllabus, user) {
  if (!isSyllabusOwner(syllabus, typeof user === "string" ? { id: user } : user)) {
    throw new AppError("Only the syllabus owner can make changes.", 403);
  }
}

async function findSyllabusById(id, user) {
  const syllabus = await prisma.syllabus.findUnique({
    where: { id },
    select: {
      id: true,
      updatedAt: true,
      status: true,
      checkedAt: true,
      isPublic: true,
      publicShareToken: true,
      academicYear: true,
      semester: true,
      yearLevel: true,
      selectedProgramOutcomes: true,
      standardsSnapshot: true,
      choiceSelections: true,
      archived: true,
      contents: true,
      creatorId: true,
      courseId: true,
      programId: true,
      courses: {
        select: {
          courseCode: true,
          title: true,
          units: true,
        },
      },
      program: { select: { id: true, name: true } },
      template: {
        select: {
          id: true,
          structure: true,
          lockedFields: true,
        },
      },
      creator: {
        select: {
          id: true,
          name: true,
        },
      },
      instructors: {
        select: {
          id: true,
          name: true,
          image: true,
        },
      },
    },
  });

  if (!syllabus) throw new AppError("Syllabus not found.", 404);
  if (!(await canViewSyllabus(syllabus, user))) {
    throw new AppError("Not authorized to view this syllabus.", 403);
  }

  const standards = await resolveSyllabusStandards(syllabus, { validateTopicSdgs: false });
  return {
    id: syllabus.id,
    updatedAt: syllabus.updatedAt,
    courseId: syllabus.courseId,
    programId: syllabus.programId,
    choiceSelections: standards.snapshot?.choiceSelections ?? syllabus.choiceSelections ?? {},
    selectedProgramOutcomeIds: standards.snapshot?.selectedProgramOutcomeIds ?? [],
    standardsSnapshot: standards.snapshot,
    standardsRevision: standards.snapshot?.revision ?? null,
    standardsReadiness: standards.readiness,
    standardsContext: standards.context,
    status: syllabus.status,
    checkedAt: syllabus.checkedAt,
    isPublic: Boolean(syllabus.isPublic),
    publicShareToken: syllabus.publicShareToken,
    academicYear: syllabus.academicYear,
    semester: syllabus.semester,
    yearLevel: syllabus.yearLevel,
    selectedProgramOutcomes: standards.selectedProgramOutcomes,
    courses: syllabus.courses,
    program: syllabus.program,
    template: {
      id: syllabus.template.id,
      structure: !syllabus.archived && ["DRAFT", "REVISION"].includes(syllabus.status)
        ? normalizeValueSources(syllabus.template.structure)
        : syllabus.template.structure,
    },
    creator: syllabus.creator,
    instructors: syllabus.instructors,
    contents: normalizeContentsTableWrappers(standards.contents),
    programs: syllabus.program ? [syllabus.program] : [],
  };
}

async function generateSyllabusPdfPreview(id, contents, user, { annotations, background } = {}) {
  if (!contents || typeof contents !== "object") {
    throw new AppError("Invalid syllabus contents.", 400);
  }

  const syllabus = await prisma.syllabus.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      archived: true,
      academicYear: true,
      semester: true,
      yearLevel: true,
      standardsSnapshot: true,
      choiceSelections: true,
      creatorId: true,
      courseId: true,
      programId: true,
      instructors: { select: { id: true } },
      templateId: true,
      selectedProgramOutcomes: true,
      template: {
        select: {
          structure: true,
          lockedFields: true,
          version: true,
          updatedAt: true,
        },
      },
      courses: {
        select: {
          courseCode: true,
        },
      },
    },
  });

  if (!syllabus) throw new AppError("Syllabus not found.", 404);
  if (!(await canViewSyllabus(syllabus, user))) {
    throw new AppError("Not authorized to view this syllabus.", 403);
  }

  let effectiveContents = contents;
  if (syllabus.selectedProgramOutcomes && !hasManagedFields(syllabus.template.structure)) {
    effectiveContents = prefillSelectedProgramOutcomesInContents(
      effectiveContents,
      syllabus.template.structure,
      syllabus.selectedProgramOutcomes,
      syllabus.template.lockedFields,
    );
  }

  const standards = await resolveSyllabusStandards(syllabus, { contents: effectiveContents });
  effectiveContents = standards.contents;
  effectiveContents = fillEmptyWithPlaceholders(
    effectiveContents,
    syllabus.template.structure,
  );

  const { buffer } = await templateService.generateTemplateDocument(
    syllabus.templateId,
    normalizeProgramPoCoContents(effectiveContents, syllabus.template.structure),
    // Staff-facing preview: annotations stay on unless the caller says no.
    { annotations, background: Boolean(background), programId: syllabus.programId },
  );

  // PDF conversion (~13 s) is cached by everything that affects the bytes:
  // syllabus id, rendered-content hash, template id + version/updatedAt +
  // structure fingerprint, standards revision, and render mode. The DOCX layer caches upstream in
  // generateTemplateDocument; this layer skips conversion on a hit.
  const pdfCacheKey = renderCache.renderCacheKey([
    "pdf-preview", id, syllabus.templateId,
    syllabus.template.version,
    syllabus.template.updatedAt?.toISOString?.() ?? syllabus.template.updatedAt ?? "",
    structureFingerprint(syllabus.template.structure),
    standards.snapshot?.revision ?? syllabus.standardsSnapshot?.revision ?? "",
    renderCache.contentHash(buffer),
    annotations ? "annotations" : "clean",
  ]);
  const pdfBuffer = await renderCache.getOrBuild(pdfCacheKey, () => convertDocxBufferToPdf(buffer), { background: Boolean(background) });

  return {
    buffer: pdfBuffer,
    filename: `${syllabus.courses.courseCode || "syllabus"}-preview.pdf`,
  };
}

/**
 * Background warm-up: render the staff PDF preview into the render cache
 * under the exact key generateSyllabusPdfPreview computes, so a reviewer
 * opening the syllabus later hits disk instead of waiting ~25 s of builds.
 * No-op (returns false) when already cached is handled by the cache itself
 * (disk hit returns immediately); RENDER_WARMUP_DISABLED=true skips all
 * work. Callers fire-and-forget: this must never throw into a transition.
 */
async function warmSyllabusPreviewCache(syllabusId) {
  if (process.env.RENDER_WARMUP_DISABLED === "true") return false;
  const syllabus = await prisma.syllabus.findUnique({
    where: { id: syllabusId },
    select: { contents: true, creatorId: true },
  });
  if (!syllabus) return false;
  const creator = syllabus.creatorId
    ? await prisma.user.findUnique({ where: { id: syllabus.creatorId } })
    : null;
  if (!creator) return false;
  await generateSyllabusPdfPreview(syllabusId, syllabus.contents, creator, {
    annotations: true,
    background: true,
  });
  return true;
}

async function deleteSyllabus({ ids, userId, actor, allowArchived = false }) {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new AppError("Syllabus IDs must be a non-empty array.", 400);
  }
  const actorId = actor?.id ?? userId;
  if (!actorId) throw new AppError("Authentication required.", 401);

  const canDeleteAnySyllabus = [ROLES.ADMIN, ROLES.STAFF].includes(actor?.role);
  if (allowArchived && !canDeleteAnySyllabus) {
    throw new AppError("Only an administrator or dean staff can delete repository syllabi.", 403);
  }

  const syllabi = await prisma.syllabus.findMany({
    where: { id: { in: ids } },
    select: { creatorId: true, archived: true },
  });
  if (!canDeleteAnySyllabus && syllabi.some((syllabus) => !isSyllabusOwner(syllabus, { id: actorId }))) {
    throw new AppError("Only the syllabus owner can delete this syllabus.", 403);
  }
  if (!allowArchived && syllabi.some((syllabus) => syllabus.archived === true)) {
    throw new AppError("Archived syllabi cannot be deleted from My Syllabi. Manage them in Repository.", 409);
  }

  // Activity logs cascade-delete via the FK's ON DELETE CASCADE, so a single
  // deleteMany is enough. Rows whose syllabus is missing are simply skipped.
  const deleted = await prisma.syllabus.deleteMany({
    where: {
      id: {
        in: ids,
      },
      ...(!canDeleteAnySyllabus ? { creatorId: actorId } : {}),
      ...(!allowArchived ? { OR: [{ archived: null }, { archived: false }] } : {}),
    },
  });

  return deleted;
}


async function createDraftFromRepository({ sourceRepositoryId, ...data }, options = {}) {
  await settingsService.assertSyllabusWindowOpen({
    allowAdmin: options.actor?.role === ROLES.ADMIN,
  });

  if (!sourceRepositoryId) {
    throw new AppError("sourceRepositoryId is required.", 400);
  }

  const source = await prisma.syllabus.findUnique({
    where: { id: sourceRepositoryId },
    include: {
      courses: { select: { courseCode: true, title: true, units: true } },
      program: { select: { id: true, name: true } },
      template: { select: { id: true, structure: true, lockedFields: true } },
      instructors: { select: { id: true } },
    },
  });

  if (!source) {
    throw new AppError("Source repository syllabus not found.", 404);
  }

  const isApproved = source.archived === true || source.status === SyllabusStatus.APPROVED;
  if (!isApproved) {
    throw new AppError("Source syllabus is not an approved repository entry.", 400);
  }

  const courseId = data.courseId || source.courseId;
  const programId = data.programId || source.programId;
  const settings = await settingsService.getSettings();
  const academicYear = data.academicYear || settings.academicYear || `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`;
  const templateId = settings.defaultTemplateId;
  if (!templateId) throw new AppError("Ask Dean Staff to select the shared syllabus template in Settings before revising.", 400);

  if (!courseId || !programId) {
    throw new AppError("courseId and programId are required.", 400);
  }

  const programCourse = await getProgramCourse(programId, courseId);
  await programScopeService.assertCanCreateForPlacement({
    actor: options.actor,
    placement: programCourse,
  });
  assertPlacementTermIsActive(programCourse, settings);
  const semester = programCourse?.semester || data.semester || source.semester || "1st Semester";

  const existing = await prisma.syllabus.findFirst({
    where: {
      courseId,
      programId,
      academicYear,
      semester,
      OR: [{ archived: null }, { archived: false }],
    },
  });
  if (existing) {
    throw new AppError("A syllabus already exists for this course, program, academic year, and semester.", 409);
  }

  const creatorId = options.creatorId ?? data.creatorId;
  if (!creatorId) {
    throw new AppError("creatorId is required.", 400);
  }

  const template = await prisma.template.findFirst({
    where: { id: templateId },
  });
  if (!template) throw new AppError("Template not found.", 404);
  if (!template.structure) throw new AppError("Template has no extracted structure.", 400);

  const course = await prisma.courses.findUnique({
    where: { id: courseId },
    select: {
      courseCode: true,
      title: true,
      units: true,
      classes: { select: { type: true, hours: true } },
    },
  });
  if (!course) throw new AppError("Course not found", 404);

  const assignedInstructorIds = programCourse?.instructors?.map((i) => i.id) ?? [];
  const instructorIds = assignedInstructorIds.length ? assignedInstructorIds : [creatorId];
  const yearLevel = programCourse?.yearLevel?.[0] || data.yearLevel || source.yearLevel || 1;

  const context = hasManagedFields(template.structure)
    ? await settingsService.creationContext({ courseId, programId, templateId, academicYear, semester })
    : { outcomes: [], choiceCatalogs: [] };
  const { prepareRepositoryStandards } = require("./utils/repository-standards");
  const repositoryStandards = await prepareRepositoryStandards(source, template.structure, context);
  const baseContents = repositoryStandards.contents;

  const templateDefaults = applyStoredDefaultsToContents(
    initializeSyllabusContent(template.structure),
    template.structure,
    template.lockedFields
  );
  const prefilledContents = { ...templateDefaults, ...baseContents };

  const { findProgramOutcomesInLockedFields } = require("../templates");
  const availablePOs = findProgramOutcomesInLockedFields(template.lockedFields);
  // The revision may target a different template than the source used, so
  // source POs are matched onto the selected template's catalog by id first,
  // then by outcome text. Unmatched POs stay unselected — the PO review panel
  // lets the instructor adjust before the AI pass runs.
  const resolvedPOs =
    resolveSelectedProgramOutcomes(
      data.selectedProgramOutcomes,
      undefined,
      availablePOs,
    ).length > 0
      ? resolveSelectedProgramOutcomes(data.selectedProgramOutcomes, undefined, availablePOs)
      : matchSourcePosToCatalog(source.selectedProgramOutcomes, availablePOs);

  const contentsWithPo = hasManagedFields(template.structure) ? prefilledContents : prefillSelectedProgramOutcomesInContents(
    prefilledContents,
    template.structure,
    resolvedPOs,
    template.lockedFields,
  );

  const finalContents = applyCourseMetadataToContents(
    contentsWithPo,
    template.structure,
    {
      course: {
        courseCode: course.courseCode,
        title: course.title,
        units: course.units + " units",
        classes: course.classes,
      },
      programCourse: programCourse
        ? {
            courseDescription: programCourse.courseDescription,
            prerequisites: programCourse.prerequisites,
            corequisites: programCourse.corequisites,
            program: programCourse.program,
            instructors: programCourse.instructors,
          }
        : undefined,
      academicYear,
      semester,
      yearLevel,
    },
    { boldCourseTitle: true }
  );

  let revisedContents = finalContents;
  if (data.instruction) {
    // The AI pass no longer runs here. The instruction travels on the draft
    // as pending-revision meta; the edit workspace consumes it (seeds the
    // copilot and runs the generation) after the instructor confirms the
    // program outcomes in the review panel.
    revisedContents = {
      ...finalContents,
      _revisionMeta: {
        instruction: data.instruction,
        sourceRepositoryId: source.id,
        requestedAt: new Date().toISOString(),
      },
    };
  }

  const standards = await resolveSyllabusStandards({
    template, templateId, courseId, programId, academicYear, semester, yearLevel,
    contents: revisedContents, status: "DRAFT", selectedProgramOutcomes: source.selectedProgramOutcomes,
    standardsSnapshot: null,
    choiceSelections: data.choiceSelections ?? repositoryStandards.choiceSelections,
  }, { selectedProgramOutcomeIds: data.selectedProgramOutcomeIds ?? repositoryStandards.selectedProgramOutcomeIds,
    importedRowIdentities: repositoryStandards.importedRowIdentities });
  if (standards.snapshot) revisedContents = standards.contents;

  const syllabus = await prisma.syllabus.create({
    data: {
      ...parsedDataSafe(data, { courseId, programId, academicYear, templateId }),
      academicYear,
      semester,
      yearLevel,
      creatorId,
      contents: revisedContents,
      selectedProgramOutcomes: standards.snapshot ? standards.selectedProgramOutcomes : resolvedPOs,
      ...(standards.snapshot ? { standardsSnapshot: standards.snapshot, choiceSelections: standards.snapshot.choiceSelections } : {}),
      status: SyllabusStatus.DRAFT,
      templateId,
      courseId,
      programId,
      instructors: { connect: instructorIds.map((id) => ({ id })) },
    },
    include: {
      instructors: { select: { id: true, name: true } },
      program: { select: { id: true, name: true } },
      courses: { select: { courseCode: true, title: true } },
    },
  });

  return {
    ...syllabus,
    sourceRepositoryId: source.id,
    isRevision: true,
    revisionBaseIncluded: true,
  };
}

function parsedDataSafe(data, overrides) {
  const allowed = [
    "templateId",
    "courseId",
    "programId",
    "academicYear",
    "semester",
    "yearLevel",
    "selectedProgramOutcomes",
  ];
  const result = {};
  for (const key of allowed) {
    if (data[key] !== undefined) result[key] = data[key];
  }
  return { ...result, ...overrides };
}


module.exports = {
  reconcileReferenceMappings,
  listSyllabus,
  createDraft,
  createDraftFromRepository,
  updateDraft,
  updateDraftField,
  findSyllabusById,
  generateSyllabusPdfPreview,
  warmSyllabusPreviewCache,
  deleteSyllabus,
  canViewSyllabus,
  isSyllabusEditor,
  assertSyllabusEditor,
  isSyllabusOwner,
  assertSyllabusOwner,
  isAssignedToSyllabus,
};
