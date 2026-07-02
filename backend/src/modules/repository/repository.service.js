const { AppError } = require("../../utils/app-error.utils");
const { prisma } = require("../../config/db");
const templateService = require("../templates/template.service");
const syllabusService = require("../syllabus/syllabus.service");
const { convertDocxBufferToPdf } = require("../../utils/document-converter.utils");
async function listRepository() {
  const repository = await prisma.syllabus.findMany({
    select: {
      id: true,
      semester: true,
      archived: true,
      deprecated: true,
      academicYear: true,
      courses: {
        select: {
          courseCode: true,
          title: true,
          instructors: {
            select: {
              id: true,
              name: true,
              image: true,
              email: true,
              title: true,
            },
          },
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
    instructors: item.courses.instructors,
    programs: item.courses.programs,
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
      courses: {
        select: {
          courseCode: true,
          title: true,
          instructors: {
            select: {
              id: true,
              name: true,
              image: true,
              email: true,
              title: true,
            },
          },
          programs: {
            select: {
              id: true,
              name: true,
            },
          },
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
    instructors: repository.courses.instructors,
    programs: repository.courses.programs,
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
      courses: {
        select: {
          courseCode: true,
          title: true,
          instructors: {
            select: {
              id: true,
              name: true,
              image: true,
              email: true,
              title: true,
            },
          },
          programs: {
            select: {
              id: true,
              name: true,
            },
          },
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

module.exports = {
  listRepository,
  findRepositoryById,
  previewRepositoryById,
  exportRepository,
  addToArchive,
};
