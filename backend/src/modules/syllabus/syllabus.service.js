const { AppError } = require("../../shared/utils/AppError");
const { prisma } = require("../../shared/lib/db");
const settingsService = require("../settings/settings.service");
const {
  initializeSyllabusContent,
  validateTemplateData,
  prefillSelectedProgramOutcomesInContents,
  applyCourseMetadataToContents,
} = require("../templates/structure");
const {
  normalizeCurriculumPoCoContents,
} = require("../templates/structure/rendering");
const { convertDocxBufferToPdf } = require("../../shared/lib/document-converter");
const { SyllabusStatus } = require("../../shared/lib/db/generated/prisma");
const { Syllabus } = require("@syllabus-system/shared");
const templateService = require("../templates/template.service");

async function listSyllabus({ userId, role, courseId, curriculumId, academicYear }) {
  const canViewAll = role === "STAFF" || role === "PC";

  const syllabus = await prisma.syllabus.findMany({
    select: {
      id: true,
      status: true,
      updatedAt: true,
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
        },
      },
    },
    where: {
      AND: [
        canViewAll
          ? {}
          : {
              OR: [
                { creatorId: userId },
                { instructors: { some: { id: userId } } },
              ],
            },
        { OR: [{ archived: null }, { archived: false }] },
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

async function createDraft(data, options = {}) {
  const parsedData = Syllabus.safeParse(data);
  if (!parsedData.success) {
    throw parsedData.error;
  }

  const creatorId = options.creatorId ?? parsedData.data.creatorId;
  const { courseId, curriculumId } = parsedData.data;

  const settings = await settingsService.get();
  const academicYear = parsedData.data.academicYear || settings.academicYear;

  const existing = await prisma.syllabus.findUnique({
    where: {
      courseId_curriculumId_academicYear: {
        courseId,
        curriculumId,
        academicYear,
      },
    },
    include: {
      instructors: { select: { id: true } },
      courses: { select: { courseCode: true, title: true } },
      curriculum: { select: { id: true, name: true } },
    },
  });

  if (existing) {
    return {
      ...existing,
      alreadyExists: true,
    };
  }

  const template = await prisma.template.findFirst({
    where: { id: parsedData.data.templateId },
  });
  if (!template) throw new AppError("Template not found", 404);
  if (!template.structure)
    throw new AppError("Template has no structure extracted", 400);

  const course = await prisma.courses.findUnique({
    where: { id: courseId },
    select: {
      courseCode: true,
      title: true,
      units: true,
    },
  });
  if (!course) throw new AppError("Course not found", 404);

  const curriculumCourse = await prisma.curriculumCourse.findUnique({
    where: {
      curriculumId_courseId: { curriculumId, courseId },
    },
    select: {
      semester: true,
      yearLevel: true,
      courseDescription: true,
      prerequisites: true,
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

  const { findProgramOutcomesInLockedFields } = require("../templates/utils/parse-program-outcomes");
  const availablePOs = findProgramOutcomesInLockedFields(template.lockedFields);
  const selectedIds = new Set(
    (parsedData.data.selectedProgramOutcomes ?? [])
      .map((po) => (typeof po === "string" ? po : po?.id))
      .filter(Boolean),
  );
  const resolvedPOs = selectedIds.size > 0
    ? availablePOs.filter((po) => selectedIds.has(po.id))
    : parsedData.data.selectedProgramOutcomes ?? [];

  const contentsWithPo = prefillSelectedProgramOutcomesInContents(
    buildContent,
    template.structure,
    resolvedPOs,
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
          },
          curriculum: curriculumCourse
            ? {
                courseDescription: curriculumCourse.courseDescription,
                prerequisites: curriculumCourse.prerequisites,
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

function applyStoredDefaultsToContents(contents, structure, lockedFields) {
  const next = { ...contents };
  const variableNames = new Set(
    (structure?.variables ?? []).map((variable) => variable?.name),
  );
  const loopNames = new Set(
    (structure?.loops ?? []).map((loop) => loop?.name),
  );

  for (const [key, value] of Object.entries(lockedFields ?? {})) {
    if (variableNames.has(key) && next[key] === "") {
      next[key] = value;
      continue;
    }

    if (loopNames.has(key) && Array.isArray(value)) {
      next[key] = value;
    }
  }

  return next;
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

  if (!existing) throw new AppError("Syllabus not found", 404);

  const isAssigned =
    existing.creatorId === userId ||
    existing.instructors.some((i) => i.id === userId);
  if (!isAssigned) {
    throw new AppError("Not authorized to edit this syllabus", 403);
  }

  if (existing.status !== SyllabusStatus.DRAFT &&
      existing.status !== SyllabusStatus.REVISION) {
    throw new AppError("Can only edit drafts or revisions", 400);
  }

  if (parsedData.data.contents) {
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

function canViewSyllabus(syllabus, user) {
  if (!user) return false;
  if (user.role === "ADMIN" || user.role === "PC" || user.role === "STAFF") {
    return true;
  }
  return (
    syllabus.creatorId === user.id ||
    syllabus.instructors.some((i) => i.id === user.id)
  );
}

async function findSyllabusById(id, user) {
  const syllabus = await prisma.syllabus.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      academicYear: true,
      semester: true,
      yearLevel: true,
      selectedProgramOutcomes: true,
      contents: true,
      creatorId: true,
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
        },
      },
    },
  });

  if (!syllabus) throw new AppError("Syllabus not found", 404);
  if (!canViewSyllabus(syllabus, user)) {
    throw new AppError("Not authorized to view this syllabus", 403);
  }

  return {
    id: syllabus.id,
    status: syllabus.status,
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
    throw new AppError("Invalid syllabus contents", 400);
  }

  const syllabus = await prisma.syllabus.findUnique({
    where: { id },
    select: {
      creatorId: true,
      instructors: { select: { id: true } },
      templateId: true,
      template: {
        select: {
          structure: true,
        },
      },
      courses: {
        select: {
          courseCode: true,
        },
      },
    },
  });

  if (!syllabus) throw new AppError("Syllabus not found", 404);
  if (!canViewSyllabus(syllabus, user)) {
    throw new AppError("Not authorized to view this syllabus", 403);
  }

  const { buffer } = await templateService.generateTemplateDocument(
    syllabus.templateId,
    normalizeCurriculumPoCoContents(contents, syllabus.template.structure),
  );

  return {
    buffer: await convertDocxBufferToPdf(buffer),
    filename: `${syllabus.courses.courseCode || "syllabus"}-preview.pdf`,
  };
}

async function deleteSyllabus({ ids }) {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new AppError("Syllabus ids must be a non-empty array", 400);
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

module.exports = {
  listSyllabus,
  createDraft,
  updateDraft,
  findSyllabusById,
  generateSyllabusPdfPreview,
  deleteSyllabus,
  canViewSyllabus,
};
