const { AppError } = require("../../shared/utils/AppError");
const { prisma } = require("../../shared/lib/db");
const { ROLES } = require("../../shared/constants/roles");
const {
  getUserProgramScope,
  programScopeFilter,
  assertCanWriteProgram,
} = require("../../shared/lib/program-scope");
const {
  parseSort,
  clampPage,
  buildProgramPlanFilters,
} = require("./program-plan.query");

// A mapped course as the plan editor needs it. The paginated catalog carries
// these so opening a row does not join against the whole course table.
const PROGRAM_COURSE_SELECT = {
  select: {
    id: true,
    programId: true,
    courseId: true,
    yearLevel: true,
    semester: true,
    courseDescription: true,
    prerequisites: true,
    corequisites: true,
    course: { select: { courseCode: true, title: true, units: true } },
  },
};

function normalizeProgramCourses(courses) {
  if (!Array.isArray(courses)) return [];

  const byCourse = new Map();
  courses.forEach((entry, index) => {
    if (!entry.courseId) {
      throw new AppError(`courses[${index}].courseId is required.`, 400);
    }
    if (!entry.semester) {
      throw new AppError(`courses[${index}].semester is required.`, 400);
    }

    const yearLevel = Array.isArray(entry.yearLevel)
      ? entry.yearLevel
      : entry.yearLevel !== undefined && entry.yearLevel !== null
        ? [Number(entry.yearLevel)]
        : [];

    if (yearLevel.length === 0) {
      throw new AppError(
        `courses[${index}].yearLevel must include at least one value.`,
        400,
      );
    }

    byCourse.set(entry.courseId, {
      courseId: entry.courseId,
      yearLevel: yearLevel.map((n) => Number(n)),
      semester: String(entry.semester),
      courseDescription: entry.courseDescription || null,
      prerequisites: entry.prerequisites || null,
      corequisites: entry.corequisites || null,
    });
  });

  return [...byCourse.values()];
}

/**
 * The program-plan catalog. A plan is the program itself, so this is a scoped
 * list of programs with their placement counts (and their rows on a paged read).
 *
 * Pagination is opt-in: with no `page`/`pageSize` the answer is the bare array
 * the pickers have always read. Only the catalog page pays for a page and its
 * rows' placements.
 */
async function listProgramPlans(actor, query = {}) {
  const scope = programScopeFilter(await getUserProgramScope(actor)) || {};
  const filters = buildProgramPlanFilters({
    q: query.q,
    programId: query.programId,
  });

  // Instructors are program-unscoped, so narrow their one picker read to the
  // programs whose placements name them. PC/STAFF/ADMIN keep their scope.
  const placementFilter =
    actor?.role === ROLES.INSTRUCTOR
      ? {
          programCourses: {
            some: { instructors: { some: { id: actor.id } } },
          },
        }
      : null;

  const conditions = [scope, placementFilter, ...filters].filter(
    (condition) => condition && Object.keys(condition).length > 0,
  );
  const where =
    conditions.length === 0
      ? {}
      : conditions.length === 1
        ? conditions[0]
        : { AND: conditions };

  const countSelect = { _count: { select: { programCourses: true } } };

  if (query.page === undefined && query.pageSize === undefined) {
    return prisma.program.findMany({
      where,
      orderBy: { name: "asc" },
      select: { id: true, name: true, ...countSelect },
    });
  }

  const { skip, limit } = clampPage(query);
  const [programs, total] = await Promise.all([
    prisma.program.findMany({
      where,
      orderBy: parseSort(query.sort),
      select: {
        id: true,
        name: true,
        ...countSelect,
        programCourses: PROGRAM_COURSE_SELECT,
      },
      skip,
      take: limit,
    }),
    prisma.program.count({ where }),
  ]);

  return {
    programs,
    total,
    page: Math.floor(skip / limit) + 1,
    pageSize: limit,
  };
}

async function getProgramPlan(programId, actor) {
  // Same reach as the list, so opening a plan by id cannot recover a row the
  // caller's own list already hides. A program outside their scope reads as
  // missing rather than forbidden.
  const where = {
    id: programId,
    ...(programScopeFilter(await getUserProgramScope(actor)) || {}),
  };
  const existing = await prisma.program.findFirst({
    where,
    select: {
      id: true,
      name: true,
      programCourses: PROGRAM_COURSE_SELECT,
    },
  });

  if (!existing) {
    throw new AppError(`Program plan not found: ${programId}.`, 404);
  }

  return existing;
}

async function updateProgramPlan(programId, { courses }, actor) {
  const existing = await prisma.program.findUnique({ where: { id: programId } });
  if (!existing) {
    throw new AppError(`Program plan not found: ${programId}.`, 404);
  }

  // The row being edited has to belong to the caller's program; checking the
  // submitted id alone would let a chair rewrite another program's plan.
  await assertCanWriteProgram({ actor, programId });

  const normalizedCourses = normalizeProgramCourses(courses);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.programCourse.findMany({
      where: { programId },
      select: { id: true, courseId: true },
    });
    const existingByCourse = new Map(
      existing.map((placement) => [placement.courseId, placement]),
    );
    const keep = new Set(normalizedCourses.map((entry) => entry.courseId));
    const removeIds = existing
      .filter((placement) => !keep.has(placement.courseId))
      .map((placement) => placement.id);

    if (removeIds.length > 0) {
      await tx.programCourse.deleteMany({ where: { id: { in: removeIds } } });
    }

    // Update in place. Deleting and recreating would drop the roster links
    // attached to a placement, even when the course stays in the plan.
    for (const entry of normalizedCourses) {
      const data = {
        yearLevel: entry.yearLevel,
        semester: entry.semester,
        courseDescription: entry.courseDescription,
        prerequisites: entry.prerequisites,
        corequisites: entry.corequisites,
      };
      const placement = existingByCourse.get(entry.courseId);
      if (placement) {
        await tx.programCourse.update({
          where: { id: placement.id },
          data,
        });
      } else {
        await tx.programCourse.create({
          data: { programId, courseId: entry.courseId, ...data },
        });
      }
    }

    // The program catalog keeps the course even if the chair removes the
    // placement later, or a sync stops offering it.
    if (normalizedCourses.length > 0) {
      await tx.programCourseCatalog.createMany({
        data: normalizedCourses.map((entry) => ({
          programId,
          courseId: entry.courseId,
        })),
        skipDuplicates: true,
      });
    }

    return tx.program.findUnique({
      where: { id: programId },
      select: {
        id: true,
        name: true,
        programCourses: PROGRAM_COURSE_SELECT,
      },
    });
  });
}

async function listPrograms(actor) {
  // Feeds the plan page's program select, so it offers exactly the programs the
  // caller may manage.
  const where = programScopeFilter(await getUserProgramScope(actor)) || {};

  return prisma.program.findMany({
    where,
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

module.exports = {
  listPrograms,
  updateProgramPlan,
  listProgramPlans,
  getProgramPlan,
};
