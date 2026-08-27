const { AppError } = require("../../shared/utils/AppError");
const { prisma } = require("../../shared/lib/db");
const templateService = require("../templates/template.service");
const syllabusService = require("../syllabus/syllabus.service");
const { convertDocxBufferToPdf } = require("../../shared/lib/document-converter");
const {
  fillEmptyWithPlaceholders,
} = require("../templates/utils/build-placeholder-contents");
const {
  normalizeCurriculumPoCoContents,
} = require("../templates/structure/rendering");

const REPOSITORY_SELECT = {
  id: true,
  createdAt: true,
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
};

async function listRepository() {
  const repository = await prisma.syllabus.findMany({
    select: REPOSITORY_SELECT,
    where: {
      archived: true,
    },
  });

  return repository.map((item) => ({
    id: item.id,
    createdAt: item.createdAt,
    courseCode: item.courses.courseCode,
    title: item.courses.title,
    semester: item.semester,
    academicYear: item.academicYear,
    archived: item.archived,
    instructors: item.instructors,
    programs: item.curriculum?.program ? [item.curriculum.program] : [],
  }));
}

async function findRepositoryById(id) {
  const repository = await prisma.syllabus.findUnique({
    where: { id },
    select: {
      ...REPOSITORY_SELECT,
      contents: true,
      yearLevel: true,
    },
  });

  if (!repository) throw new AppError("Syllabus not found in repository", 404);

  return {
    repositoryId: repository.id,
    semester: repository.semester,
    archived: repository.archived,
    academicYear: repository.academicYear,
    yearLevel: repository.yearLevel,
    course: repository.courses,
    instructors: repository.instructors,
    programs: repository.curriculum?.program
      ? [repository.curriculum.program]
      : [],
    contents: repository.contents,
  };
}

async function previewRepositoryById(id) {
  const repository = await prisma.syllabus.findUnique({
    where: { id },
    select: {
      ...REPOSITORY_SELECT,
      templateId: true,
      template: {
        select: {
          structure: true,
        },
      },
      contents: true,
    },
  });

  if (!repository) throw new AppError("Syllabus not found in repository", 404);

  const effectiveContents = fillEmptyWithPlaceholders(
    repository.contents ?? {},
    repository.template?.structure,
  );

  const { buffer } = await templateService.generateTemplateDocument(
    repository.templateId,
    normalizeCurriculumPoCoContents(
      effectiveContents,
      repository.template?.structure,
    ),
    { usePlaceholders: true },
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
      template: {
        select: {
          structure: true,
        },
      },
      contents: true,
    },
  });

  if (!repository) throw new AppError("Syllabus not found in repository", 404);

  const effectiveContents = fillEmptyWithPlaceholders(
    repository.contents ?? {},
    repository.template?.structure,
  );

  const { buffer } = await templateService.generateTemplateDocument(
    repository.templateId,
    normalizeCurriculumPoCoContents(
      effectiveContents,
      repository.template?.structure,
    ),
    { usePlaceholders: true },
  );

  if (format === "pdf") {
    return await convertDocxBufferToPdf(buffer);
  }
  return buffer;
}

async function addToArchive(ids = []) {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new AppError("No ids provided", 400);
  }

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
