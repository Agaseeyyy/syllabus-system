const { AppError } = require("../../utils/AppError");
const { prisma } = require("../../config/db");
const templateService = require("../templates/template.service");
const syllabusService = require("../syllabus/syllabus.service");
const { convertDocxBufferToPdf } = require("../../utils/document-converter");
async function listRepository() {
  const repository = await prisma.syllabus.findMany({
    select: {
      id: true,
      semester: true,
      archived: true,
      deprecated: true,
      academicYear: true,
      instructors: {
        select: {
          id: true,
          name: true,
          image: true,
          email: true,
          title: true,
        },
      },
      courses: {
        select: {
          courseCode: true,
          title: true,
        },
      },
      curriculum: {
        select: {
          id: true,
          name: true,
          program: { select: { id: true, name: true } },
        },
      },
    },
    where: {
      OR: [{ archived: true }, { deprecated: true }],
    },
  });

  return repository.map((item) => ({
    id: item.id,
    courseCode: item.courses.courseCode,
    title: item.courses.title,
    semester: item.semester,
    academicYear: item.academicYear,
    archived: item.archived,
    deprecated: item.deprecated,
    instructors: item.instructors,
    programs: item.curriculum?.program ? [item.curriculum.program] : [],
  }));
}

async function findRepositoryById(id) {
  const repository = await prisma.syllabus.findUnique({
    where: { id },
    select: {
      id: true,
      semester: true,
      archived: true,
      academicYear: true,
      instructors: {
        select: {
          id: true,
          name: true,
          image: true,
          email: true,
          title: true,
        },
      },
      courses: {
        select: {
          courseCode: true,
          title: true,
        },
      },
      curriculum: {
        select: {
          id: true,
          name: true,
          program: { select: { id: true, name: true } },
        },
      },
    },
  });

  if (!repository) throw new AppError("Syllabus not found in repository", 404);

  return {
    repositoryId: repository.id,
    semester: repository.semester,
    archived: repository.archived,
    academicYear: repository.academicYear,
    course: repository.courses,
    instructors: repository.instructors,
    programs: repository.curriculum?.program
      ? [repository.curriculum.program]
      : [],
  };
}

async function previewRepositoryById(id) {
  const repository = await prisma.syllabus.findUnique({
    where: { id },
    select: {
      id: true,
      semester: true,
      archived: true,
      academicYear: true,
      instructors: {
        select: {
          id: true,
          name: true,
          image: true,
          email: true,
          title: true,
        },
      },
      courses: {
        select: {
          courseCode: true,
          title: true,
        },
      },
      curriculum: {
        select: {
          id: true,
          name: true,
          program: { select: { id: true, name: true } },
        },
      },
      templateId: true,
      contents: true,
    },
  });

  if (!repository) throw new AppError("Syllabus not found in repository", 404);
  const { buffer } = await templateService.generateTemplateDocument(
    repository.templateId,
    repository.contents,
  );

  return {
    course: repository.courses,
    instructors: repository.instructors,
    programs: repository.curriculum?.program
      ? [repository.curriculum.program]
      : [],
    buffer: await convertDocxBufferToPdf(buffer),
    filename: `${repository.courses.courseCode || "syllabus"}-preview.pdf`,
  };
}

async function exportRepository({ format, id }) {
  const repository = await prisma.syllabus.findUnique({
    where: { id },
    select: {
      templateId: true,
      contents: true,
    },
  });

  if (!repository) throw new AppError("Syllabus not found in repository", 404);

  const { buffer } = await templateService.generateTemplateDocument(
    repository.templateId,
    repository.contents,
  );

  if (format === "pdf") {
    return await convertDocxBufferToPdf(buffer);
  }
  return buffer;
}

async function addToArchive(ids = []) {
  const syllabus = await prisma.syllabus.updateMany({
    where: {
      id: {
        in: [...ids],
      },
    },
    data: {
      archived: true,
    },
  });
  return syllabus;
}

async function deleteRepository(id) {
  return syllabusService.deleteSyllabus({ ids: [id] });
}

module.exports = {
  listRepository,
  findRepositoryById,
  previewRepositoryById,
  exportRepository,
  addToArchive,
  deleteRepository,
};
