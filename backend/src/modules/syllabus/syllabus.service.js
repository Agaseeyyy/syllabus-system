const { AppError } = require("../../shared/utils/AppError");
const { prisma } = require("../../shared/lib/db");
const settingsService = require("../settings");
const {
  initializeSyllabusContent,
  validateTemplateData,
  prefillSelectedProgramOutcomesInContents,
  applyCourseMetadataToContents,
  normalizeCurriculumPoCoContents,
  templateService,
  fillEmptyWithPlaceholders,
} = require("../templates");
const { convertDocxBufferToPdf } = require("../../shared/lib/document-converter");
const { getPlacementTermBlockMessage } = require("../../shared/utils/academic-term");
const { SyllabusStatus } = require("../../shared/lib/db/generated/prisma");
const { Syllabus } = require("@syllabus-system/shared");
const { applyStoredDefaultsToContents } = require("./import/mapper");
const { resolveSelectedProgramOutcomes } = require("./utils/program-outcomes");
const programScopeService = require("../../shared/lib/program-scope");

async function listSyllabus({
  userId,
  courseId,
  curriculumId,
  academicYear,
  includeArchived = false,
}) {
  // This endpoint backs "My Syllabi", so it always shows only the viewer's own
  // syllabi: created by them, co-assigned as an instructor, or tied to one of
  // their curriculum placements. Program-wide oversight is the review queue
  // (`/queue`), which PC, STAFF and ADMIN can all reach, so no role needs its
  // own rows mixed in here.

  // Placement assignments are the source of truth for access, so the list
  // mirrors canViewSyllabus.
  let placementFilter = [];
  if (userId) {
    const placements = await prisma.curriculumCourse.findMany({
      where: { instructors: { some: { id: userId } } },
      select: { courseId: true, curriculumId: true },
    });
    placementFilter = placements.map((p) => ({
      courseId: p.courseId,
      curriculumId: p.curriculumId,
    }));
  }

  const syllabus = await prisma.syllabus.findMany({
    select: {
      id: true,
      status: true,
      updatedAt: true,
      archived: true,
      academicYear: true,
      semester: true,
      yearLevel: true,
      selectedProgramOutcomes: true,
      courses: {
        select: {
          id: true,
          courseCode: true,
          title: true,
          units: true,
        },
      },
      curriculum: {
        select: {
          id: true,
          name: true,
          program: {
            select: {
              id: true,
              name: true,
            },
          },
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
    where: {
      AND: [
        {
          OR: [
            { creatorId: userId },
            { instructors: { some: { id: userId } } },
            ...placementFilter,
          ],
        },
        ...(includeArchived ? [] : [{ OR: [{ archived: null }, { archived: false }] }]),
        ...(courseId ? [{ courseId }] : []),
        ...(curriculumId ? [{ curriculumId }] : []),
        ...(academicYear ? [{ academicYear }] : []),
      ],
    },
  });

  return syllabus.map((item) => ({
    id: item.id,
    status: item.status,
    updatedAt: item.updatedAt,
    archived: item.archived,
    academicYear: item.academicYear,
    semester: item.semester,
    yearLevel: item.yearLevel,
    courses: {
      id: item.courses.id,
      courseCode: item.courses.courseCode,
      title: item.courses.title,
      units: item.courses.units,
    },
    programs: item.curriculum?.program ? [item.curriculum.program] : [],
    curriculum: item.curriculum,
    instructors: item.instructors,
  }));
}

// The curriculum row decides semester, year level, description, prerequisites,
// and the assigned instructor list for a course placed in a program curriculum.
function getCurriculumCourse(curriculumId, courseId) {
  return prisma.curriculumCourse.findUnique({
    where: { curriculumId_courseId: { curriculumId, courseId } },
    select: {
      semester: true,
      yearLevel: true,
      courseDescription: true,
      prerequisites: true,
      corequisites: true,
      instructors: { select: { id: true, name: true, email: true, title: true } },
      curriculum: {
        select: {
          id: true,
          name: true,
          program: { select: { id: true, name: true } },
        },
      },
    },
  });
}

// A placement outside the active semester is either not started or already
// finished, so its syllabus would be worked on the wrong schedule. An unset
// academic year means the term was never configured, so nothing is blocked.
function assertPlacementTermIsActive(curriculumCourse, settings) {
  if (!settings.academicYear) return;

  const message = getPlacementTermBlockMessage(
    curriculumCourse?.semester,
    settings.semester,
  );
  if (message) throw new AppError(message, 400);
}

async function createDraft(data, options = {}) {
  const parsedData = Syllabus.safeParse(data);
  if (!parsedData.success) {
    throw parsedData.error;
  }

  const creatorId = options.creatorId ?? parsedData.data.creatorId;
  const { courseId, curriculumId } = parsedData.data;

  const settings = await settingsService.getSettings();
  const academicYear = parsedData.data.academicYear || settings.academicYear;

  // An archived row is either a closed term or a repository copy, and both mean
  // this academic year already has a syllabus. A new version goes through the
  // repository clone route, which keeps its own relaxed check.
  const existing = await prisma.syllabus.findFirst({
    where: {
      courseId,
      curriculumId,
      academicYear,
    },
    select: { id: true },
  });

  if (existing) {
    // WHY: returning the existing draft made the client show "created
    // successfully" while silently redirecting. Block instead; the id rides
    // along so the UI can offer an explicit "open existing" action.
    const err = new AppError(
      "A syllabus already exists for this course, curriculum, and academic year.",
      409,
    );
    err.data = { existingSyllabusId: existing.id };
    throw err;
  }

  const template = await prisma.template.findFirst({
    where: { id: parsedData.data.templateId },
  });
  if (!template) throw new AppError("Template not found.", 404);
  if (!template.structure)
    throw new AppError("Template has no extracted structure.", 400);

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

  const curriculumCourse = await getCurriculumCourse(curriculumId, courseId);
  await programScopeService.assertCanCreateForPlacement({
    actor: options.actor,
    placement: curriculumCourse,
  });
  assertPlacementTermIsActive(curriculumCourse, settings);

  const assignedInstructorIds =
    curriculumCourse?.instructors?.map((i) => i.id) ?? [];
  const instructorIds = assignedInstructorIds.length
    ? assignedInstructorIds
    : [creatorId];

  const semester = curriculumCourse?.semester || parsedData.data.semester || "1st Semester";
  const yearLevel = curriculumCourse?.yearLevel?.[0] || parsedData.data.yearLevel || 1;

  const buildContent = applyStoredDefaultsToContents(
    initializeSyllabusContent(template.structure),
    template.structure,
    template.lockedFields,
  );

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

  const syllabus = await prisma.syllabus.create({
    data: {
      ...parsedData.data,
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
          curriculum: curriculumCourse
            ? {
                courseDescription: curriculumCourse.courseDescription,
                prerequisites: curriculumCourse.prerequisites,
                corequisites: curriculumCourse.corequisites,
                instructors: curriculumCourse.instructors,
                program: curriculumCourse.curriculum?.program,
              }
            : null,
          academicYear,
          semester,
          yearLevel,
        },
      ),
      instructors: {
        connect: instructorIds.map((id) => ({ id })),
      },
    },
    include: {
      instructors: { select: { id: true, name: true } },
      curriculum: { select: { id: true, name: true } },
      courses: { select: { courseCode: true, title: true } },
    },
  });

  return syllabus;
}

async function updateDraft(id, data, options = {}) {
  const parsedData = Syllabus.partial().safeParse(data);
  if (!parsedData.success) {
    throw parsedData.error;
  }

  const userId = options.userId ?? data.userId;

  const existing = await prisma.syllabus.findUnique({
    where: { id },
    include: { template: true, instructors: { select: { id: true } } },
  });

  if (!existing) throw new AppError("Syllabus not found.", 404);

  // STAFF finalize their print queue in place: they are never the assigned
  // instructor, and queue records are APPROVED. Program scope is still the
  // same one that gates viewing (canViewSyllabus).
  const isStaffEditor = options.user?.role === "STAFF";

  if (isStaffEditor) {
    if (!(await canViewSyllabus(existing, options.user))) {
      throw new AppError("Not authorized to edit this syllabus.", 403);
    }
  } else {
    const isAssigned =
      existing.creatorId === userId ||
      existing.instructors.some((i) => i.id === userId) ||
      (await isAssignedToSyllabus(existing, userId));
    if (!isAssigned) {
      throw new AppError("Not authorized to edit this syllabus.", 403);
    }
  }

  if (!isStaffEditor &&
      existing.status !== SyllabusStatus.DRAFT &&
      existing.status !== SyllabusStatus.REVISION) {
    throw new AppError("Only drafts or revisions can be edited.", 400);
  }

  if (parsedData.data.contents) {
    if (existing.selectedProgramOutcomes) {
      parsedData.data.contents = prefillSelectedProgramOutcomesInContents(
        parsedData.data.contents,
        existing.template.structure,
        existing.selectedProgramOutcomes,
        existing.template.lockedFields,
      );
    }
    parsedData.data.contents = normalizeCurriculumPoCoContents(
      parsedData.data.contents,
      existing.template.structure,
    );
    validateTemplateData(existing.template.structure, parsedData.data.contents);
  }

  const providedKeys = new Set(Object.keys(data));

  const updated = await prisma.syllabus.update({
    where: { id },
    data: {
      ...Object.fromEntries(
        Object.entries(parsedData.data ?? {}).filter(([key]) =>
          providedKeys.has(key),
        ),
      ),
    },
    include: {
      template: true,
      courses: true,
      instructors: { select: { id: true, name: true } },
      curriculum: { select: { id: true, name: true } },
    },
  });

  return updated;
}

/**
 * Checks placement assignment for a syllabus. The syllabus instructor snapshot can go stale.
 * The curriculum placement instructor set is the source of truth, for any academic year.
 */
async function isAssignedToSyllabus(syllabus, userId) {
  if (syllabus.instructors?.some((i) => i.id === userId)) return true;
  if (!syllabus.courseId || !syllabus.curriculumId) return false;
  const placement = await prisma.curriculumCourse.findFirst({
    where: {
      courseId: syllabus.courseId,
      curriculumId: syllabus.curriculumId,
      instructors: { some: { id: userId } },
    },
    select: { id: true },
  });
  return Boolean(placement);
}

async function canViewSyllabus(syllabus, user) {
  if (!user) return false;
  if (user.role === "ADMIN") return true;

  if (user.role === "PC" || user.role === "STAFF") {
    const scope = await programScopeService.getUserProgramScope(user);
    if (scope.type === "all") return true; // dean staff review every program

    // An unassigned chair sees nothing. Scope is admin-set, so an empty
    // program assignment is a configuration gap, not a teaching fallback.
    if (!scope.programIds.size) return false;

    const programId =
      syllabus.curriculum?.programId ??
      (syllabus.curriculumId
        ? (await prisma.curriculum.findUnique({
            where: { id: syllabus.curriculumId },
            select: { programId: true },
          }))?.programId
        : undefined);
    if (programId && scope.programIds.has(programId)) return true;

    // Outside their assigned programs, but the reviewer may still teach it.
    return isAssignedToSyllabus(syllabus, user.id);
  }

  if (syllabus.creatorId === user.id) return true;
  return isAssignedToSyllabus(syllabus, user.id);
}

async function findSyllabusById(id, user) {
  const syllabus = await prisma.syllabus.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      checkedAt: true,
      isPublic: true,
      publicShareToken: true,
      academicYear: true,
      semester: true,
      yearLevel: true,
      selectedProgramOutcomes: true,
      contents: true,
      creatorId: true,
      courseId: true,
      curriculumId: true,
      courses: {
        select: {
          courseCode: true,
          title: true,
          units: true,
        },
      },
      curriculum: {
        select: {
          id: true,
          name: true,
          program: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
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

  return {
    id: syllabus.id,
    status: syllabus.status,
    checkedAt: syllabus.checkedAt,
    isPublic: Boolean(syllabus.isPublic),
    publicShareToken: syllabus.publicShareToken,
    academicYear: syllabus.academicYear,
    semester: syllabus.semester,
    yearLevel: syllabus.yearLevel,
    selectedProgramOutcomes: syllabus.selectedProgramOutcomes ?? [],
    courses: syllabus.courses,
    curriculum: syllabus.curriculum,
    template: {
      id: syllabus.template.id,
      structure: syllabus.template.structure,
    },
    creator: syllabus.creator,
    instructors: syllabus.instructors,
    contents: syllabus.contents ?? {},
    programs: syllabus.curriculum?.program
      ? [syllabus.curriculum.program]
      : [],
  };
}

async function generateSyllabusPdfPreview(id, contents, user) {
  if (!contents || typeof contents !== "object") {
    throw new AppError("Invalid syllabus contents.", 400);
  }

  const syllabus = await prisma.syllabus.findUnique({
    where: { id },
    select: {
      creatorId: true,
      courseId: true,
      curriculumId: true,
      instructors: { select: { id: true } },
      templateId: true,
      selectedProgramOutcomes: true,
      template: {
        select: {
          structure: true,
          lockedFields: true,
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
  if (syllabus.selectedProgramOutcomes) {
    effectiveContents = prefillSelectedProgramOutcomesInContents(
      effectiveContents,
      syllabus.template.structure,
      syllabus.selectedProgramOutcomes,
      syllabus.template.lockedFields,
    );
  }

  effectiveContents = fillEmptyWithPlaceholders(
    effectiveContents,
    syllabus.template.structure,
  );

  const { buffer } = await templateService.generateTemplateDocument(
    syllabus.templateId,
    normalizeCurriculumPoCoContents(effectiveContents, syllabus.template.structure),
  );

  return {
    buffer: await convertDocxBufferToPdf(buffer),
    filename: `${syllabus.courses.courseCode || "syllabus"}-preview.pdf`,
  };
}

async function deleteSyllabus({ ids }) {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new AppError("Syllabus IDs must be a non-empty array.", 400);
  }

  // Activity logs cascade-delete via the FK's ON DELETE CASCADE, so a single
  // deleteMany is enough. Rows whose syllabus is missing are simply skipped.
  const deleted = await prisma.syllabus.deleteMany({
    where: {
      id: {
        in: ids,
      },
    },
  });

  return deleted;
}


async function createDraftFromRepository({ sourceRepositoryId, ...data }, options = {}) {
  if (!sourceRepositoryId) {
    throw new AppError("sourceRepositoryId is required.", 400);
  }

  const source = await prisma.syllabus.findUnique({
    where: { id: sourceRepositoryId },
    include: {
      courses: { select: { courseCode: true, title: true, units: true } },
      curriculum: { select: { id: true, name: true } },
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
  const curriculumId = data.curriculumId || source.curriculumId;
  const settings = await settingsService.getSettings();
  const academicYear = data.academicYear || settings.academicYear || `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`;
  const templateId = data.templateId || source.templateId;

  if (!courseId || !curriculumId) {
    throw new AppError("courseId and curriculumId are required.", 400);
  }

  const existing = await prisma.syllabus.findFirst({
    where: {
      courseId,
      curriculumId,
      academicYear,
      OR: [{ archived: null }, { archived: false }],
    },
  });
  if (existing) {
    throw new AppError("A syllabus already exists for this course, curriculum, and academic year.", 409);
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

  const curriculumCourse = await getCurriculumCourse(curriculumId, courseId);
  await programScopeService.assertCanCreateForPlacement({
    actor: options.actor,
    placement: curriculumCourse,
  });
  assertPlacementTermIsActive(curriculumCourse, settings);

  const assignedInstructorIds = curriculumCourse?.instructors?.map((i) => i.id) ?? [];
  const instructorIds = assignedInstructorIds.length ? assignedInstructorIds : [creatorId];
  const semester = curriculumCourse?.semester || data.semester || source.semester || "1st Semester";
  const yearLevel = curriculumCourse?.yearLevel?.[0] || data.yearLevel || source.yearLevel || 1;

  let baseContents = source.contents || {};
  if (typeof baseContents !== "object" || Array.isArray(baseContents)) {
    baseContents = {};
  }

  const templateDefaults = applyStoredDefaultsToContents(
    initializeSyllabusContent(template.structure),
    template.structure,
    template.lockedFields
  );
  const prefilledContents = { ...templateDefaults, ...baseContents };

  const { findProgramOutcomesInLockedFields } = require("../templates");
  const availablePOs = findProgramOutcomesInLockedFields(template.lockedFields);
  const resolvedPOs = resolveSelectedProgramOutcomes(
    data.selectedProgramOutcomes,
    source.selectedProgramOutcomes,
    availablePOs,
  );

  const contentsWithPo = prefillSelectedProgramOutcomesInContents(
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
      curriculum: curriculumCourse
        ? {
            courseDescription: curriculumCourse.courseDescription,
            prerequisites: curriculumCourse.prerequisites,
            corequisites: curriculumCourse.corequisites,
            program: curriculumCourse.curriculum.program,
            instructors: curriculumCourse.instructors,
          }
        : undefined,
      academicYear,
      semester,
      yearLevel,
    }
  );

  let revisedContents = finalContents;
  if (data.instruction || data.autoGenerateRevision) {
    try {
      const aiService = require("../ai");
      const revisionResult = await aiService.generateSyllabusSuggestion({
        syllabusId: null,
        courseId,
        courseDescription: curriculumCourse?.courseDescription || course.title,
        yearLevel,
        selectedPO: resolvedPOs,
        currentContents: finalContents,
        instruction: data.instruction || "Revise this syllabus for the new academic year, updating dates and improving clarity while preserving structure.",
        isRevision: true,
        oldSyllabusContents: source.contents,
        revisionSourceId: source.id,
        mode: "full",
      });
      const aiContents = revisionResult?.suggestion ?? revisionResult?.contents ?? revisionResult;
      if (aiContents && typeof aiContents === "object" && !Array.isArray(aiContents)) {
        const hasContentKeys = Object.keys(aiContents).some((k) => k in finalContents || k.includes("course"));
        if (hasContentKeys) {
          revisedContents = aiContents;
        } else if (aiContents.contents && typeof aiContents.contents === "object") {
          revisedContents = aiContents.contents;
        }
      }
    } catch (aiErr) {
      console.warn("[Revise] AI revision generation failed, returning pre-filled draft:", aiErr?.message || aiErr);
    }
  }

  const syllabus = await prisma.syllabus.create({
    data: {
      ...parsedDataSafe(data, { courseId, curriculumId, academicYear, templateId }),
      academicYear,
      semester,
      yearLevel,
      creatorId,
      contents: revisedContents,
      selectedProgramOutcomes: resolvedPOs,
      status: SyllabusStatus.DRAFT,
      templateId,
      courseId,
      curriculumId,
      instructors: { connect: instructorIds.map((id) => ({ id })) },
    },
    include: {
      instructors: { select: { id: true, name: true } },
      curriculum: { select: { id: true, name: true } },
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
    "curriculumId",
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

async function reviseSyllabus({ id, sourceRepositoryId, instruction, creatorId, actor }) {
  if (id && sourceRepositoryId) {
    const existing = await prisma.syllabus.findUnique({
      where: { id },
      include: { template: true },
    });
    if (!existing) throw new AppError("Syllabus to revise not found", 404);
    const source = await prisma.syllabus.findUnique({
      where: { id: sourceRepositoryId },
    });
    if (!source) throw new AppError("Source repository syllabus not found", 404);
    if (source.archived !== true && source.status !== SyllabusStatus.APPROVED) {
      throw new AppError("Source is not an approved repository entry", 400);
    }

    try {
      const aiService = require("../ai");
      const result = await aiService.generateSyllabusSuggestion({
        syllabusId: id,
        currentContents: existing.contents,
        instruction: instruction || "Revise this syllabus based on the approved repository version.",
        isRevision: true,
        oldSyllabusContents: source.contents,
        revisionSourceId: source.id,
        mode: "full",
      });
      const aiRevContents = result?.suggestion ?? result?.contents ?? result;
      if (aiRevContents && typeof aiRevContents === "object") {
        const updated = await prisma.syllabus.update({
          where: { id },
          data: { contents: aiRevContents },
          include: {
            instructors: { select: { id: true, name: true } },
            curriculum: { select: { id: true, name: true } },
            courses: { select: { courseCode: true, title: true } },
          },
        });
        return { ...updated, isRevision: true, revisionBaseIncluded: true };
      }
      return existing;
    } catch (e) {
      throw new AppError(e.message || "Revision failed", 500);
    }
  }

  return createDraftFromRepository(
    { sourceRepositoryId: sourceRepositoryId || id, instruction },
    { creatorId, actor }
  );
}

module.exports = {
  listSyllabus,
  createDraft,
  createDraftFromRepository,
  reviseSyllabus,
  updateDraft,
  findSyllabusById,
  generateSyllabusPdfPreview,
  deleteSyllabus,
  canViewSyllabus,
};
