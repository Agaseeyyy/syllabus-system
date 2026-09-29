const { AppError } = require("../../shared/utils/AppError");
const { prisma } = require("../../shared/lib/db");
const {
  getUserProgramScope,
  placementScopeFilter,
} = require("../../shared/lib/program-scope");
const { ROLES, ASSIGNABLE_ROLES } = require("../../shared/constants/roles");
const {
  DEFAULT_ORDER_BY,
  parseSort,
  clampPage,
  buildCourseFilters,
} = require("./courses.query");

const PLACEMENT_SELECT = {
  select: {
    id: true,
    curriculumId: true,
    courseId: true,
    yearLevel: true,
    semester: true,
    courseDescription: true,
    prerequisites: true,
    corequisites: true,
    curriculum: { select: { id: true, name: true } },
    instructors: { select: { id: true, name: true, email: true } },
  },
};

const CLASSES_SELECT = { select: { type: true, hours: true } };

/**
 * A course placement carries another program's term, level, prerequisites and
 * teaching roster, so a reviewer may only read the mappings inside their own
 * program. One fragment is applied twice — as a `some` on the course rows and
 * as a filter on the mappings nested in them — so the list and the rows it
 * returns agree, and a course placed only elsewhere drops out entirely.
 *
 * @returns {{where: Object, placement: Object, include: Object}} Parts for a
 *   scoped course query. Unbounded for an admin or a teacher.
 */
function scopedCourseRead(scope) {
  const placementFilter = placementScopeFilter(scope);
  const placement = placementFilter
    ? { ...PLACEMENT_SELECT, where: placementFilter }
    : PLACEMENT_SELECT;

  return {
    where: placementFilter ? { curriculum: { some: placementFilter } } : {},
    placement,
    include: { classes: CLASSES_SELECT, curriculum: placement },
  };
}

const COURSE_SELECT = (placement) => ({
  id: true,
  courseCode: true,
  title: true,
  units: true,
  classes: CLASSES_SELECT,
  curriculum: placement,
  createdAt: true,
});

/**
 * The course catalog. Search, filtering, sorting and pagination run in the
 * database.
 *
 * Pagination is opt-in: with no `page`/`pageSize` the answer is the bare array
 * it has always been, which is what every non-catalog consumer reads. Only the
 * catalog pays for a page and its counts.
 *
 * @param {{actor: Object, query?: Object}} input `query` is the request query
 *   string: `q`, `curriculumId`, `mine`, `sort`, `page`, `pageSize`.
 */
async function findCourses({ actor, query = {} }) {
  const { where, placement } = scopedCourseRead(await getUserProgramScope(actor));

  const filters = buildCourseFilters({
    q: query.q,
    curriculumId: query.curriculumId,
    // `mine` is a flag the caller resolves from its own session: only "1" asks
    // for the placements naming the actor, so no role rules live here.
    instructorId: query.mine === "1" ? actor.id : undefined,
  });
  const scope = filters.length ? { AND: [where, ...filters] } : where;
  const parsed = parseSort(query.sort);
  const orderBy = parsed ? { [parsed.column]: parsed.direction } : DEFAULT_ORDER_BY;
  const select = COURSE_SELECT(placement);

  if (query.page === undefined && query.pageSize === undefined) {
    return prisma.courses.findMany({ where: scope, select, orderBy });
  }

  const { skip, limit } = clampPage(query);
  // The unassigned tile counts within the same scope, so a teacher's page shows
  // their own placement-free courses rather than the whole catalog's.
  const placementless = { AND: [scope, { curriculum: { none: {} } }] };

  const [courses, total, unassigned] = await Promise.all([
    prisma.courses.findMany({ where: scope, select, orderBy, skip, take: limit }),
    prisma.courses.count({ where: scope }),
    prisma.courses.count({ where: placementless }),
  ]);

  return {
    courses,
    total,
    page: Math.floor(skip / limit) + 1,
    pageSize: limit,
    stats: { unassigned },
  };
}

/**
 * The full catalog as scalars only, for the drawer's course and prerequisite
 * pickers. Those must list every option even when the table shows one page, so
 * they read this instead of the page in hand.
 */
async function findCourseOptions({ actor }) {
  const { where } = scopedCourseRead(await getUserProgramScope(actor));

  return prisma.courses.findMany({
    where,
    select: { id: true, courseCode: true, title: true },
    orderBy: { courseCode: "asc" },
  });
}

/**
 * The teacher's own view of the courses they teach. A placement carries its
 * program's term, level, prerequisites and roster, and a course is often seated
 * in more than one program, so the condition that picks the rows is applied a
 * second time to the placements nested in them — selecting rows alone would hand
 * a teacher the sibling programs' placements, including the other rosters' names.
 */
async function findCoursesAsLookup({ instructorId }) {
  const namedByCaller = { instructors: { some: { id: instructorId } } };

  const courses = await prisma.courses.findMany({
    select: {
      id: true,
      courseCode: true,
      title: true,
      units: true,
      classes: CLASSES_SELECT,
      curriculum: { ...PLACEMENT_SELECT, where: namedByCaller },
    },
    where: { curriculum: { some: namedByCaller } },
  });

  return { courses };
}

function normalizeCurriculumEntries(entries) {
  if (!entries) return [];
  if (!Array.isArray(entries)) {
    throw new AppError("curriculumEntries must be an array.", 400);
  }
  return entries.map((entry, index) => {
    if (!entry.curriculumId) {
      throw new AppError(
        `curriculumEntries[${index}].curriculumId is required.`,
        400,
      );
    }
    if (!entry.semester) {
      throw new AppError(
        `curriculumEntries[${index}].semester is required.`,
        400,
      );
    }
    const yearLevel = Array.isArray(entry.yearLevel)
      ? entry.yearLevel
      : entry.yearLevel !== undefined && entry.yearLevel !== null
        ? [Number(entry.yearLevel)]
        : [];
    if (yearLevel.length === 0) {
      throw new AppError(
        `curriculumEntries[${index}].yearLevel must include at least one value.`,
        400,
      );
    }
    return {
      curriculumId: entry.curriculumId,
      yearLevel: yearLevel.map((n) => Number(n)),
      semester: String(entry.semester),
      courseDescription: entry.courseDescription || null,
      prerequisites: entry.prerequisites || null,
      corequisites: entry.corequisites || null,
      // Three states, because the rewrite of a placement decides with them:
      // an array replaces the instructor links (empty means clear them), and
      // null means the caller never addressed assignments, so the existing
      // links stay. The course drawer posts placements without this field on
      // every save, so treating an absent field as "clear them" would
      // unassign every teacher on every save.
      instructorIds: Array.isArray(entry.instructorIds)
        ? entry.instructorIds
        : Array.isArray(entry.instructors)
          ? entry.instructors.map((i) => (typeof i === "string" ? i : i.id)).filter(Boolean)
          : null,
    };
  });
}

/**
 * Whether this actor may change a placement row that already exists.
 *
 * A placement belongs to the program owning its curriculum, so a Program Chair
 * or dean staff reaches only their own program's rows. An instructor's reach is
 * the rows naming them. Admins reach every row, which is what repairing a
 * curriculum needs.
 */
function mayRewritePlacement(placement, actor, scope) {
  if (actor?.role === ROLES.ADMIN) return true;
  if (actor?.role === ROLES.INSTRUCTOR) {
    return placement.instructors.some((instructor) => instructor.id === actor.id);
  }
  if (scope.type === "all") return true; // dean staff are roleless and cross-program
  return scope.programIds.has(placement.curriculum?.programId);
}

/**
 * Whether this actor decides where the course sits in the curriculum: its year
 * level, semester and prerequisites. That is a program decision, so it belongs
 * to the program owning the curriculum and to admins. An instructor who is
 * linked in the row may still rewrite it — a course can be taught for a program
 * that is not theirs — but their reach stops at the description they author.
 */
function maySetPlacementSchedule(placement, actor, scope) {
  if (actor?.role === ROLES.INSTRUCTOR) return false;
  return mayRewritePlacement(placement, actor, scope);
}

/**
 * The instructor links a newly created placement row should carry.
 *
 * An instructor joins a curriculum only by naming themselves, so a row they
 * create has to carry their own link even when the payload forgot it — without
 * that, an instructor could seat a course in another program's structure with no
 * teacher owning it. Submitted ids are kept and the actor's id is added, which
 * is the rule the create route already applies.
 */
function getPlacementInstructors(entry, actor) {
  const instructorIds = new Set(entry.instructorIds ?? []);
  if (actor?.role === ROLES.INSTRUCTOR && actor.id) instructorIds.add(actor.id);
  return [...instructorIds];
}

/**
 * Reject placing a course into a curriculum the actor may not author. Checked
 * only for curricula the course is not already in: a row that exists but is not
 * the caller's is skipped rather than refused, because the course drawer
 * prefills the whole placement set and a shared course arrives with rows from
 * programs the caller cannot see.
 *
 * An instructor is exempt, which is the cross-listing rule rather than an
 * oversight: they teach courses a program never seated for them. What contains
 * them is getPlacementInstructors, which forces their own link into any row they
 * add, and maySetPlacementSchedule, which stops them re-deciding a seat that
 * already exists.
 */
async function assertMayPlaceInNewCurricula({ actor, curriculumIds }) {
  if (curriculumIds.length === 0) return;
  if (actor?.role === ROLES.ADMIN || actor?.role === ROLES.INSTRUCTOR) return;

  const scope = await getUserProgramScope(actor);
  if (scope.type === "all") return; // dean staff place courses across programs
  if (scope.unscoped) {
    throw new AppError(
      "Your account is not assigned to a program. An administrator must set it first.",
      403,
    );
  }

  const uniqueIds = [...new Set(curriculumIds)];
  const curricula = await prisma.curriculum.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true, programId: true },
  });
  if (curricula.length !== uniqueIds.length) {
    throw new AppError("One of the selected curricula no longer exists.", 400);
  }

  const foreign = curricula.filter((curriculum) => !scope.programIds.has(curriculum.programId));
  if (foreign.length > 0) {
    throw new AppError(
      "You can only place a course in a curriculum of your own program.",
      403,
    );
  }
}

async function createCourse(payload, actor) {
  const {
    courseCode,
    title,
    units,
    curriculumEntries: rawEntries,
    classes,
  } = payload;

  if (!courseCode || !title || units === undefined) {
    throw new AppError("courseCode, title, and units are required.", 400);
  }

  const trimmedCode = courseCode.trim();
  const trimmedTitle = title.trim();

  // Allow duplicate course code alone, but NOT the same code AND title combination
  const duplicate = await prisma.courses.findFirst({
    where: {
      courseCode: { equals: trimmedCode, mode: "insensitive" },
      title: { equals: trimmedTitle, mode: "insensitive" },
    },
  });

  if (duplicate) {
    throw new AppError(
      `A course with code "${trimmedCode}" and title "${trimmedTitle}" already exists.`,
      409,
    );
  }

  const curriculumEntries = normalizeCurriculumEntries(rawEntries);

  await assertMayPlaceInNewCurricula({
    actor,
    curriculumIds: curriculumEntries.map((entry) => entry.curriculumId),
  });

  const course = await prisma.courses.create({
    data: {
      courseCode: trimmedCode,
      title: trimmedTitle,
      units: Number(units),
      ...(Array.isArray(classes) && classes.length > 0
        ? {
            classes: {
              createMany: {
                data: classes.map((c) => ({ type: c.type, hours: Number(c.hours) })),
              },
            },
          }
        : {}),
    },
  });

  for (const entry of curriculumEntries) {
    const instructorIds = getPlacementInstructors(entry, actor);
    await prisma.curriculumCourse.create({
      data: {
        courseId: course.id,
        curriculumId: entry.curriculumId,
        yearLevel: entry.yearLevel,
        semester: entry.semester,
        courseDescription: entry.courseDescription,
        prerequisites: entry.prerequisites,
        corequisites: entry.corequisites,
        ...(instructorIds.length > 0
          ? {
              instructors: {
                connect: instructorIds.map((id) => ({ id })),
              },
            }
          : {}),
      },
    });
  }

  const courseRead = scopedCourseRead(await getUserProgramScope(actor));

  return prisma.courses.findUnique({
    where: { id: course.id },
    include: courseRead.include,
  });
}

/**
 * Applies a course's submitted placement set, row by row.
 *
 * The rewrite used to delete every placement of the course and recreate the
 * submitted ones, which made an omission destructive: a Program Chair editing a
 * shared course removed the row belonging to another program, and an instructor
 * editing one placement unplaced the course from all the others. Only the rows
 * the caller owns are authoritative now — an entry they may not touch is left as
 * it is, and a row they did not submit is removed only if it was theirs to
 * remove.
 *
 * Assignments live on the join row, so an entry that says nothing about them
 * keeps the links it is replacing; only a supplied array changes them.
 */
async function rewritePlacements({ courseId, rawEntries, actor }) {
  const entries = normalizeCurriculumEntries(rawEntries);
  const scope = await getUserProgramScope(actor);

  const existingPlacements = await prisma.curriculumCourse.findMany({
    where: { courseId },
    select: {
      id: true,
      curriculumId: true,
      instructors: { select: { id: true } },
      curriculum: { select: { programId: true } },
    },
  });
  const existingByCurriculum = new Map(
    existingPlacements.map((placement) => [placement.curriculumId, placement]),
  );

  await assertMayPlaceInNewCurricula({
    actor,
    curriculumIds: entries
      .map((entry) => entry.curriculumId)
      .filter((curriculumId) => !existingByCurriculum.has(curriculumId)),
  });

  const submittedCurriculumIds = new Set(
    entries.map((entry) => entry.curriculumId),
  );
  const removable = existingPlacements.filter(
    (placement) =>
      !submittedCurriculumIds.has(placement.curriculumId) &&
      mayRewritePlacement(placement, actor, scope),
  );
  if (removable.length > 0) {
    await prisma.curriculumCourse.deleteMany({
      where: { id: { in: removable.map((placement) => placement.id) } },
    });
  }

  for (const entry of entries) {
    const placement = existingByCurriculum.get(entry.curriculumId);
    if (placement && !mayRewritePlacement(placement, actor, scope)) continue;

    if (!placement) {
      const instructorIds = getPlacementInstructors(entry, actor);
      await prisma.curriculumCourse.create({
        data: {
          courseId,
          curriculumId: entry.curriculumId,
          yearLevel: entry.yearLevel,
          semester: entry.semester,
          courseDescription: entry.courseDescription,
          prerequisites: entry.prerequisites,
          corequisites: entry.corequisites,
          ...(instructorIds.length > 0
            ? {
                instructors: {
                  connect: instructorIds.map((id) => ({ id })),
                },
              }
            : {}),
        },
      });
      continue;
    }

    await prisma.curriculumCourse.update({
      where: { id: placement.id },
      data: {
        ...(maySetPlacementSchedule(placement, actor, scope)
          ? {
              yearLevel: entry.yearLevel,
              semester: entry.semester,
              prerequisites: entry.prerequisites,
              corequisites: entry.corequisites,
            }
          : {}),
        courseDescription: entry.courseDescription,
        ...(entry.instructorIds
          ? { instructors: { set: entry.instructorIds.map((id) => ({ id })) } }
          : {}),
      },
    });
  }
}

async function updateCourse({ courseId, data, actor }) {
  const existing = await prisma.courses.findUnique({ where: { id: courseId } });
  if (!existing) {
    throw new AppError("Course not found", 404);
  }

  const {
    curriculumEntries: rawEntries,
    classes,
  } = data;

  if (data.courseCode !== undefined || data.title !== undefined) {
    const checkCode = (data.courseCode !== undefined ? data.courseCode : existing.courseCode).trim();
    const checkTitle = (data.title !== undefined ? data.title : existing.title).trim();

    const duplicate = await prisma.courses.findFirst({
      where: {
        id: { not: courseId },
        courseCode: { equals: checkCode, mode: "insensitive" },
        title: { equals: checkTitle, mode: "insensitive" },
      },
    });

    if (duplicate) {
      throw new AppError(
        `A course with code "${checkCode}" and title "${checkTitle}" already exists.`,
        409,
      );
    }
  }

  const updatedPayload = {};

  for (const key of ["courseCode", "title", "units"]) {
    if (data[key] !== undefined) {
      updatedPayload[key] = key === "units" ? Number(data[key]) : data[key];
    }
  }

  if (Array.isArray(classes)) {
    if (classes.length === 0) {
      throw new AppError("At least one class component is required.", 400);
    }
    updatedPayload.classes = {
      deleteMany: {},
      create: classes.map((c) => ({ type: c.type, hours: Number(c.hours) })),
    };
  }

  if (rawEntries !== undefined) {
    await rewritePlacements({ courseId, rawEntries, actor });
  }

  const courseRead = scopedCourseRead(await getUserProgramScope(actor));

  return prisma.courses.update({
    where: { id: courseId },
    data: updatedPayload,
    include: courseRead.include,
  });
}

/**
 * Delete a course and every placement, syllabus and class row hanging off it.
 *
 * The cascade crosses programs, so the reach has to be wider than one placement:
 * an admin may remove a shared course, and a reviewer only while *every* program
 * that seated it is theirs. A course placed nowhere belongs to no program, so
 * only an admin can clear it. An instructor teaches a course; they never decide
 * that it stops existing.
 */
async function deleteCourse({ courseId, actor }) {
  const existing = await prisma.courses.findUnique({ where: { id: courseId } });
  if (!existing) {
    throw new AppError("Course not found.", 404);
  }

  if (actor?.role === ROLES.ADMIN) {
    return prisma.courses.delete({ where: { id: courseId } });
  }

  const placements = await prisma.curriculumCourse.findMany({
    where: { courseId },
    select: { id: true, curriculum: { select: { programId: true } } },
  });

  if (actor?.role === ROLES.INSTRUCTOR || placements.length === 0) {
    throw new AppError("Only an administrator can remove this course.", 403);
  }

  const scope = await getUserProgramScope(actor);
  // A cross-program reviewer (dean staff) owns no single program, so every
  // placement counts as theirs and only the instructor/no-placement gates above
  // can stop the delete.
  if (scope.type !== "all") {
    const foreign = placements.filter(
      (placement) => !scope.programIds.has(placement.curriculum?.programId),
    );
    if (foreign.length > 0) {
      throw new AppError(
        "This course is also placed in a curriculum outside your program. Only an administrator can remove it.",
        403,
      );
    }
  }

  return prisma.courses.delete({ where: { id: courseId } });
}

async function assignInstructors({ courseId, curriculumId, instructorIds, actor }) {
  if (!curriculumId) {
    throw new AppError("curriculumId is required.", 400);
  }
  if (!Array.isArray(instructorIds)) {
    throw new AppError("instructorIds must be an array.", 400);
  }

  const placement = await prisma.curriculumCourse.findUnique({
    where: {
      curriculumId_courseId: { curriculumId, courseId },
    },
    select: {
      id: true,
      semester: true,
      instructors: { select: { id: true } },
      course: { select: { courseCode: true, title: true } },
      curriculum: { select: { programId: true, name: true } },
    },
  });

  if (!placement) {
    throw new AppError(
      "This course is not part of the specified curriculum.",
      404,
    );
  }

  // The roster is the program's decision, so the same rule that governs a
  // placement rewrite governs this narrower write: an admin anywhere, a teacher
  // only on a row naming them, a reviewer only inside their own program.
  const scope = await getUserProgramScope(actor);
  if (!mayRewritePlacement(placement, actor, scope)) {
    if (actor?.role === ROLES.INSTRUCTOR) {
      throw new AppError("You are not assigned to this course placement.", 403);
    }
    if (scope.unscoped) {
      throw new AppError(
        "Your account is not assigned to a program. An administrator must set it first.",
        403,
      );
    }
    throw new AppError(
      "You can only assign instructors to a course in your own program.",
      403,
    );
  }

  // The link is a many-to-many write by id, which would happily connect a dean's
  // staff account or an id that does not exist. Those are the same people the
  // picker was allowed to offer, so the accepted set is checked against it.
  if (instructorIds.length > 0) {
    const uniqueIds = [...new Set(instructorIds)];
    const teachers = await prisma.user.findMany({
      where: { id: { in: uniqueIds }, role: { in: ASSIGNABLE_ROLES } },
      select: { id: true },
    });
    if (teachers.length !== uniqueIds.length) {
      throw new AppError(
        "One or more of the selected instructors cannot be assigned to a course.",
        400,
      );
    }
  }

  const updatedPlacement = await prisma.curriculumCourse.update({
    where: { id: placement.id },
    data: {
      instructors: {
        set: instructorIds.map((id) => ({ id })),
      },
    },
    include: {
      instructors: { select: { id: true, name: true, email: true } },
      curriculum: { select: { id: true, name: true } },
    },
  });

  // Copy the new instructor set to every unarchived syllabus of this placement. The UI shows the snapshot.
  // Relation writes do not work in updateMany. Update each row.
  const syncedSyllabi = await prisma.syllabus.findMany({
    where: {
      courseId,
      curriculumId,
      OR: [{ archived: null }, { archived: false }],
    },
    select: { id: true },
  });
  await Promise.all(
    syncedSyllabi.map((syllabus) =>
      prisma.syllabus.update({
        where: { id: syllabus.id },
        data: {
          instructors: {
            set: instructorIds.map((id) => ({ id })),
          },
        },
      }),
    ),
  );

  const previousInstructorIds = new Set(placement.instructors.map((i) => i.id));
  const addedInstructorIds = instructorIds.filter((id) => !previousInstructorIds.has(id));

  return {
    placement: updatedPlacement,
    addedInstructorIds,
    courseCode: placement.course.courseCode,
    courseTitle: placement.course.title,
    curriculumName: placement.curriculum.name,
    semester: placement.semester,
  };
}

module.exports = {
  findCourses,
  findCourseOptions,
  findCoursesAsLookup,
  createCourse,
  updateCourse,
  deleteCourse,
  assignInstructors,
};
