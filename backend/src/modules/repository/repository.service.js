const { AppError } = require("../../shared/utils/AppError");
const { prisma } = require("../../shared/lib/db");
const {
  templateService,
  fillEmptyWithPlaceholders,
  normalizeCurriculumPoCoContents,
} = require("../templates");
const syllabusService = require("../syllabus");
const { convertDocxBufferToPdf } = require("../../shared/lib/document-converter");
const programScopeService = require("../../shared/lib/program-scope");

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

// The repository is intentionally cross-program: every INSTRUCTOR, PC and
// STAFF can browse archived syllabi from all programs (routes already gate
// the role set). Program scoping is deliberately NOT applied here — the
// review queue and the approve action keep their strict per-program scope.

async function getRepositoryFacets(actor = null) {
  // kept for a stable call signature; the repository is unscoped
  await programScopeService.getUserProgramScope(actor);

  const [years, programs, instructors] = await Promise.all([
    prisma.syllabus.findMany({
      where: { archived: true },
      select: { academicYear: true },
      distinct: ["academicYear"],
    }),
    prisma.program.findMany({
      where: {
        curricula: {
          some: {
            syllabi: {
              some: { archived: true },
            },
          },
        },
      },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.user.findMany({
      where: {
        OR: [
          {
            assignedSyllabi: {
              some: { archived: true },
            },
          },
          {
            createdSyllabi: {
              some: { archived: true },
            },
          },
        ],
      },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  return {
    academicYears: [
      "All Years",
      ...years
        .map((y) => y.academicYear)
        .filter(Boolean)
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true })),
    ],
    programs: ["All Programs", ...programs.map((p) => p.name).filter(Boolean)],
    instructors: ["All Instructors", ...instructors.map((i) => i.name).filter(Boolean)],
  };
}

async function listRepository(params = {}) {
  const page = Math.max(1, parseInt(params.page, 10) || 1);
  const limit = Math.max(1, Math.min(100, parseInt(params.limit, 10) || 12));
  const skip = (page - 1) * limit;

  const where = {
    archived: true,
  };

  const andConditions = [];

  if (params.excludeId) {
    andConditions.push({ id: { not: params.excludeId } });
  }

  if (params.courseCode && params.courseCode.trim()) {
    andConditions.push({
      courses: {
        courseCode: { equals: params.courseCode.trim(), mode: "insensitive" },
      },
    });
  }

  if (params.search && params.search.trim()) {
    const s = params.search.trim();
    andConditions.push({
      OR: [
        { courses: { courseCode: { contains: s, mode: "insensitive" } } },
        { courses: { title: { contains: s, mode: "insensitive" } } },
        { academicYear: { contains: s, mode: "insensitive" } },
        { instructors: { some: { name: { contains: s, mode: "insensitive" } } } },
      ],
    });
  }

  if (params.academicYear && params.academicYear !== "All Years") {
    andConditions.push({ academicYear: params.academicYear });
  }

  if (params.program && params.program !== "All Programs") {
    andConditions.push({
      curriculum: {
        program: {
          OR: [{ name: params.program }, { id: params.program }],
        },
      },
    });
  }

  if (params.instructor && params.instructor !== "All Instructors") {
    andConditions.push({
      instructors: {
        some: {
          OR: [{ name: params.instructor }, { id: params.instructor }],
        },
      },
    });
  }

  if (andConditions.length > 0) {
    where.AND = andConditions;
  }

  const orderBy = params.sortBy === "oldest" ? { createdAt: "asc" } : { createdAt: "desc" };

  const isPaginated = params.paginate !== "false" && params.paginate !== false;

  const [total, rawItems] = await Promise.all([
    prisma.syllabus.count({ where }),
    prisma.syllabus.findMany({
      select: REPOSITORY_SELECT,
      where,
      orderBy,
      ...(isPaginated ? { skip, take: limit } : {}),
    }),
  ]);

  const items = rawItems.map((item) => ({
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

  const totalPages = isPaginated ? Math.ceil(total / limit) : 1;
  const hasMore = isPaginated ? page < totalPages : false;

  return {
    items,
    total,
    page: isPaginated ? page : 1,
    limit: isPaginated ? limit : total,
    totalPages,
    hasMore,
  };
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

  if (!repository) throw new AppError("Syllabus not found in repository.", 404);

  return {
    repositoryId: repository.id,
    semester: repository.semester,
    archived: repository.archived,
    academicYear: repository.academicYear,
    yearLevel: repository.yearLevel,
    course: repository.courses,
    instructors: repository.instructors,
    programs: repository.curriculum?.program ? [repository.curriculum.program] : [],
    contents: repository.contents,
  };
}

async function previewRepositoryById(id) {
  const repository = await prisma.syllabus.findUnique({
    where: { id },
    select: {
      ...REPOSITORY_SELECT,
      id: true, status: true, archived: true, courseId: true, curriculumId: true,
      academicYear: true, semester: true, yearLevel: true,
      standardsSnapshot: true, choiceSelections: true, selectedProgramOutcomes: true,
      templateId: true,
      template: {
        select: {
          structure: true,
        },
      },
      contents: true,
    },
  });

  if (!repository) throw new AppError("Syllabus not found in repository.", 404);

  const { resolveSyllabusStandards } = require("../syllabus");
  const standards = await resolveSyllabusStandards(repository);
  const effectiveContents = fillEmptyWithPlaceholders(
    standards.contents,
    repository.template?.structure,
  );

  const { buffer } = await templateService.generateTemplateDocument(
    repository.templateId,
    normalizeCurriculumPoCoContents(effectiveContents, repository.template?.structure),
    { usePlaceholders: true },
  );

  return {
    course: repository.courses,
    instructors: repository.instructors,
    programs: repository.curriculum?.program ? [repository.curriculum.program] : [],
    buffer: await convertDocxBufferToPdf(buffer),
    filename: `${repository.courses.courseCode || "syllabus"}-preview.pdf`,
  };
}

async function exportRepository({ format, id }) {
  const repository = await prisma.syllabus.findUnique({
    where: { id },
    select: {
      id: true, status: true, archived: true, courseId: true, curriculumId: true,
      academicYear: true, semester: true, yearLevel: true,
      standardsSnapshot: true, choiceSelections: true, selectedProgramOutcomes: true,
      templateId: true,
      template: {
        select: {
          structure: true,
        },
      },
      contents: true,
    },
  });

  if (!repository) throw new AppError("Syllabus not found in repository.", 404);

  const { resolveSyllabusStandards } = require("../syllabus");
  const standards = await resolveSyllabusStandards(repository);
  const effectiveContents = fillEmptyWithPlaceholders(
    standards.contents,
    repository.template?.structure,
  );

  const { buffer } = await templateService.generateTemplateDocument(
    repository.templateId,
    normalizeCurriculumPoCoContents(effectiveContents, repository.template?.structure),
    { usePlaceholders: true },
  );

  if (format === "pdf") {
    return await convertDocxBufferToPdf(buffer);
  }
  return buffer;
}

async function addToArchive(ids = [], userId) {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new AppError("No IDs were provided.", 400);
  }
  if (!userId) throw new AppError("Authentication required.", 401);

  const syllabi = await prisma.syllabus.findMany({
    where: { id: { in: ids } },
    select: { id: true, creatorId: true },
  });
  for (const syllabus of syllabi) {
    syllabusService.assertSyllabusOwner(syllabus, userId);
  }

  const syllabus = await prisma.syllabus.updateMany({
    where: {
      id: {
        in: [...ids],
      },
      creatorId: userId,
    },
    data: {
      archived: true,
    },
  });
  return syllabus;
}

const UNARCHIVED = { OR: [{ archived: null }, { archived: false }] };

function buildTermScope({ academicYear, semester }) {
  return {
    academicYear,
    ...(semester ? { semester } : {}),
    ...UNARCHIVED,
  };
}

// `client` lets the settings module run this inside its term-change
// transaction. Defaults to the shared prisma instance.
async function archiveTermSyllabi({ academicYear, semester, client = prisma }) {
  if (!academicYear) return 0;
  const { count } = await client.syllabus.updateMany({
    where: buildTermScope({ academicYear, semester }),
    data: { archived: true },
  });
  return count;
}

async function countTermSyllabi({ academicYear, semester, client = prisma }) {
  if (!academicYear) return 0;
  return client.syllabus.count({ where: buildTermScope({ academicYear, semester }) });
}

async function deleteRepository(id, actor) {
  return syllabusService.deleteSyllabus({ ids: [id], actor, allowArchived: true });
}

module.exports = {
  getRepositoryFacets,
  listRepository,
  findRepositoryById,
  previewRepositoryById,
  exportRepository,
  addToArchive,
  archiveTermSyllabi,
  countTermSyllabi,
  deleteRepository,
};
