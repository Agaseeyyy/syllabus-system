const { AppError } = require("../../utils/app-error.utils");
const { prisma } = require("../../config/db");
const {
  initializeSyllabusContent,
  validateTemplateData,
  prefillSelectedProgramOutcomesInContents,
  applyCourseMetadataToContents,
} = require("../templates/structure");
const {
  normalizeCurriculumPoCoContents,
} = require("../templates/structure/rendering");
const { convertDocxBufferToPdf } = require("../../utils/document-converter.utils");
const { SyllabusStatus } = require("../../config/generated/prisma");
const { Syllabus } = require("@syllabus-system/shared");
const templateService = require("../templates/template.service");

async function listSyllabus({ userId }) {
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
          courseCode: true,
          title: true,
          units: true,
          courseDescription: true,

          programs: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
    },
    where: {
      courses: {
        instructors: {
          some: {
            id: userId,
          },
        },
      },
      OR: [{ archived: null }, { archived: false }],
    },
  });
  return syllabus.map((item) => {
    return {
      id: item.id,
      status: item.status,
      updatedAt: item.updatedAt,
      academicYear: item.academicYear,
      semester: item.semester,
      yearLevel: item.yearLevel,
      courses: {
        courseCode: item.courses.courseCode,
        title: item.courses.title,
        units: item.courses.units,
      },
      programs: item.courses.programs,
    };
  });
}

async function createDraft(data) {
  const parsedData = Syllabus.safeParse(data);
  if (!parsedData.success) {
    throw parsedData.error;
  }

  const template = await prisma.template.findFirst({
    where: {
      id: parsedData.data.templateId,
    },
  });

  if (!template) throw new AppError("Template not found", 404);
  if (!template.structure)
    throw new AppError("Template has no structure extracted", 400);

  const buildContent = applyStoredDefaultsToContents(
    initializeSyllabusContent(template.structure),
    template.structure,
    template.lockedFields,
  );
  const contentsWithPo = prefillSelectedProgramOutcomesInContents(
    buildContent,
    template.structure,
    parsedData.data.selectedProgramOutcomes,
  );

  const course = await prisma.courses.findUnique({
    where: { id: parsedData.data.courseId },
    select: {
      courseCode: true,
      title: true,
      units: true,
      courseDescription: true,
      programs: {
        select: {
          name: true,
        },
      },
      instructors: {
        select: {
          name: true,
          email: true,
          title: true,
        },
      },
    },
  });

  if (!course) throw new AppError("Course not found", 404);

  const syllabus = await prisma.syllabus.create({
    data: {
      ...parsedData.data,
      contents: applyCourseMetadataToContents(
        contentsWithPo,
        template.structure,
        {
          course,
          academicYear: parsedData.data.academicYear,
          semester: parsedData.data.semester,
          yearLevel: parsedData.data.yearLevel,
        },
      ),
    },
  });

  return syllabus;
}

function applyStoredDefaultsToContents(contents, structure, lockedFields) {
  const next = { ...contents };
  const variableNames = new Set(
    (structure?.variables ?? []).map((variable) => variable?.name),
  );
  const loopNames = new Set((structure?.loops ?? []).map((loop) => loop?.name));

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

async function updateDraft(id, data) {
  const parsedData = Syllabus.partial().safeParse(data);
  if (!parsedData.success) {
    throw parsedData.error;
  }

  const existing = await prisma.syllabus.findUnique({
    where: { id },
    include: {
      template: true,
    },
  });

  if (!existing) throw new AppError("Syllabus not found", 404);
  if (existing.status !== SyllabusStatus.DRAFT)
    throw new AppError("Can only edit drafts", 400);

  if (parsedData.data.contents) {
    parsedData.data.contents = normalizeCurriculumPoCoContents(
      parsedData.data.contents,
      existing.template.structure,
    );
    validateTemplateData(existing.template.structure, parsedData.data.contents);
  }

  const updated = await prisma.syllabus.update({
    where: { id },
    data: {
      ...parsedData.data,
    },
    include: {
      template: true,
      courses: true,
    },
  });

  return updated;
}

async function findSyllabusById(id) {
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
      courses: {
        select: {
          courseCode: true,
          title: true,
          units: true,
          courseDescription: true,
          programs: {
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
    },
  });

  if (!syllabus) throw new AppError("Syllabus not found", 404);

  return {
    id: syllabus.id,
    status: syllabus.status,
    academicYear: syllabus.academicYear,
    semester: syllabus.semester,
    yearLevel: syllabus.yearLevel,
    selectedProgramOutcomes: syllabus.selectedProgramOutcomes ?? [],
    courses: syllabus.courses,
    template: {
      id: syllabus.template.id,
      structure: syllabus.template.structure,
    },
    contents: syllabus.contents ?? {},
  };
}

async function generateSyllabusPdfPreview(id, contents) {
  if (!contents || typeof contents !== "object") {
    throw new AppError("Invalid syllabus contents", 400);
  }

  const syllabus = await prisma.syllabus.findUnique({
    where: { id },
    select: {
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
  const deleted = await prisma.syllabus.deleteMany({
    where: {
      id: {
        in: [...ids],
      },
    },
  });

  if (deleted.count === 0)
    throw new AppError("No syllabus found to delete", 404);

  return deleted;
}

module.exports = {
  listSyllabus,
  createDraft,
  updateDraft,
  findSyllabusById,
  generateSyllabusPdfPreview,
  deleteSyllabus,
};
