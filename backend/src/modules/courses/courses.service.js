const { AppError } = require("../../shared/utils/AppError");
const { prisma } = require("../../shared/lib/db");
const {
  getUserProgramScope,
  placementScopeFilter,
} = require("../../shared/lib/program-scope");
const { ROLES, ASSIGNABLE_ROLES } = require("../../shared/constants/roles");
const { normalizeSemester } = require("../../shared/utils/academic-term");
const {
  DEFAULT_ORDER_BY,
  parseSort,
  clampPage,
  buildCourseFilters,
} = require("./courses.query");
const {
  findTermAssignmentsForInstructor,
} = require("../sias");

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
async function findCoursesAsLookup({ instructorId, academicYear, semester }) {
  // A term load, when it exists, names the courses and the programs this
  // teacher actually teaches this term. The curriculum roster is the fallback
  // for terms that have not been synced yet, so an unsynced term behaves
  // exactly as before.
  if (academicYear && semester) {
    const termRows = await findTermAssignmentsForInstructor({
      instructorId,
      academicYear,
      semester,
    });

    if (termRows.length > 0) {
      const scopeByCourse = new Map();
      for (const row of termRows) {
        const scope = scopeByCourse.get(row.courseId) ?? {
          curriculumIds: new Set(),
          programIds: new Set(),
          yearLevels: new Set(),
        };
        if (row.curriculumId) scope.curriculumIds.add(row.curriculumId);
        if (row.programId) scope.programIds.add(row.programId);
        if (row.yearLevel) scope.yearLevels.add(row.yearLevel);
        scopeByCourse.set(row.courseId, scope);
      }

      const courses = await prisma.courses.findMany({
        where: { id: { in: [...scopeByCourse.keys()] } },
        select: {
          id: true,
          courseCode: true,
          title: true,
          units: true,
          classes: CLASSES_SELECT,
          curriculum: {
            select: {
              id: true,
              curriculumId: true,
              yearLevel: true,
              semester: true,
              courseDescription: true,
              prerequisites: true,
              corequisites: true,
              curriculum: { select: { id: true, name: true, programId: true } },
            },
          },
        },
      });

      return {
        courses: courses
          .map((course) => {
            const scope = scopeByCourse.get(course.id);
            return {
              ...course,
              curriculum: course.curriculum.filter((placement) => {
                if (scope.curriculumIds.has(placement.curriculumId)) return true;
                if (scope.programIds.has(placement.curriculum?.programId)) {
                  // The same course can sit at two year levels in one
                  // program. Keep the wizard on the level SIAS reported.
                  if (scope.yearLevels.size === 0) return true;
                  return (placement.yearLevel ?? []).some((year) =>
                    scope.yearLevels.has(year),
                  );
                }
                // A term row with neither mapping still names the course; do
                // not hide its placements from the wizard.
                return scope.curriculumIds.size === 0 && scope.programIds.size === 0;
              }),
            };
          })
          .filter((course) => course.curriculum.length > 0),
      };
    }
  }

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
 * Why a save on this row will be refused, or null when the caller may write it.
 * Reads the same predicates as mayRewritePlacement, so authority stays
 * single-sourced and this only explains the answer the server already gives.
 */
function placementWriteBlocker(placement, actor, scope) {
  if (mayRewritePlacement(placement, actor, scope)) return null;
  if (actor?.role === ROLES.INSTRUCTOR) {
    return "You are not assigned to this placement.";
  }
  return "This placement belongs to another program.";
}

/**
 * Whether this row appears in the caller's own course read. Mirrors
 * scopedCourseRead: a Program Chair only ever sees placements inside their
 * program, so a row outside that scope was never in their form to remove.
 */
function maySeePlacement(placement, scope) {
  if (scope.type === "all") return true;
  return scope.programIds.has(placement.curriculum?.programId);
}

function placementLabel(placement) {
  return placement.curriculum?.name ?? "This placement";
}

/**
 * Whether the submitted entry tries to change where the course sits: its year
 * level, semester and requisites. The form prefills every placement it can see
 * and submits them all, so a blocked write is only an omission worth reporting
 * when the values actually differ. Comparisons are tolerant: a formatting
 * difference is not a decision the caller lost.
 */
function placementScheduleDiffers(placement, entry) {
  return (
    !sameNumberList(placement.yearLevel, entry.yearLevel) ||
    normalizeSemester(placement.semester) !== normalizeSemester(entry.semester) ||
    !sameCodeList(placement.prerequisites, entry.prerequisites) ||
    !sameCodeList(placement.corequisites, entry.corequisites)
  );
}

function placementDiffers(placement, entry) {
  return (
    placementScheduleDiffers(placement, entry) ||
    String(placement.courseDescription ?? "").trim() !==
      String(entry.courseDescription ?? "").trim()
  );
}

function sameNumberList(left, right) {
  const sorted = (value) =>
    (Array.isArray(value) ? value : []).map(Number).sort((a, b) => a - b);
  const a = sorted(left);
  const b = sorted(right);
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function sameCodeList(left, right) {
  const codes = (value) =>
    String(value ?? "")
      .split(",")
      .map((code) => code.trim())
      .filter(Boolean)
      .sort();
  return codes(left).join(",") === codes(right).join(",");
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
 * add, and mayRewritePlacement, which stops them touching a row that does not
 * name them.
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
      // Manual CRUD is the fallback/backfill path. It takes ownership from SIAS
      // until a forced sync clears this flag again.
      manualOverride: true,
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
 *
 * Leaving a row alone is silent work the caller asked for, so every write this
 * function drops is reported back as a notice for the save response.
 */
async function rewritePlacements({ courseId, rawEntries, actor }) {
  const entries = normalizeCurriculumEntries(rawEntries);
  const scope = await getUserProgramScope(actor);

  const existingPlacements = await prisma.curriculumCourse.findMany({
    where: { courseId },
    select: {
      id: true,
      curriculumId: true,
      yearLevel: true,
      semester: true,
      courseDescription: true,
      prerequisites: true,
      corequisites: true,
      instructors: { select: { id: true } },
      curriculum: { select: { programId: true, name: true } },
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

  const notices = [];
  const submittedCurriculumIds = new Set(
    entries.map((entry) => entry.curriculumId),
  );
  const removable = [];

  for (const placement of existingPlacements) {
    if (submittedCurriculumIds.has(placement.curriculumId)) continue;

    if (mayRewritePlacement(placement, actor, scope)) {
      removable.push(placement);
      continue;
    }
    // A row outside the caller's read scope was never in their form, so keeping
    // it is not a removal they asked for and did not get.
    if (!maySeePlacement(placement, scope)) continue;
    notices.push(
      `${placementLabel(placement)} — kept. ${placementWriteBlocker(placement, actor, scope)}`,
    );
  }

  if (removable.length > 0) {
    await prisma.curriculumCourse.deleteMany({
      where: { id: { in: removable.map((placement) => placement.id) } },
    });
  }

  for (const entry of entries) {
    const placement = existingByCurriculum.get(entry.curriculumId);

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

    const blocker = placementWriteBlocker(placement, actor, scope);
    if (blocker) {
      if (placementDiffers(placement, entry)) {
        notices.push(`${placementLabel(placement)} — not saved. ${blocker}`);
      }
      continue;
    }

    // Past the blocker above the whole row is the caller's, schedule included.
    await prisma.curriculumCourse.update({
      where: { id: placement.id },
      data: {
        yearLevel: entry.yearLevel,
        semester: entry.semester,
        prerequisites: entry.prerequisites,
        corequisites: entry.corequisites,
        courseDescription: entry.courseDescription,
        ...(entry.instructorIds
          ? { instructors: { set: entry.instructorIds.map((id) => ({ id })) } }
          : {}),
      },
    });
  }

  return notices;
}

function effectiveClassComponents(components = []) {
  return (Array.isArray(components) ? components : [])
    .filter((component) => Number(component.hours) > 0)
    .map(
      (component) =>
        `${String(component.type).trim().toUpperCase()}:${Number(component.hours)}`,
    )
    .sort();
}

function classComponentsChanged(next, current) {
  const before = effectiveClassComponents(current);
  const after = effectiveClassComponents(next);
  return (
    before.length !== after.length ||
    after.some((component, index) => component !== before[index])
  );
}

async function updateCourse({ courseId, data, actor }) {
  const existing = await prisma.courses.findUnique({
    where: { id: courseId },
    include: { classes: CLASSES_SELECT },
  });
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
  // Only changes to SIAS-owned fields take the course out of SIAS management.
  // Placements, prerequisites, and co-requisites are always manual data and
  // do not affect course ownership.
  const courseChanged =
    (data.courseCode !== undefined &&
      String(data.courseCode).trim() !== String(existing.courseCode).trim()) ||
    (data.title !== undefined &&
      String(data.title).trim() !== String(existing.title).trim()) ||
    (data.units !== undefined && Number(data.units) !== Number(existing.units)) ||
    (Array.isArray(classes) &&
      classComponentsChanged(classes, existing.classes));

  if (courseChanged) {
    updatedPayload.manualOverride = true;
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

  let notices = [];
  if (rawEntries !== undefined) {
    notices = await rewritePlacements({ courseId, rawEntries, actor });
  }

  const courseRead = scopedCourseRead(await getUserProgramScope(actor));

  const course = await prisma.courses.update({
    where: { id: courseId },
    data: updatedPayload,
    include: courseRead.include,
  });

  return { course, notices };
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

/**
 * Copy a placement's instructor roster onto every unarchived syllabus of that
 * placement, so the snapshot the UI shows matches the current teachers.
 *
 * Relation writes do not work in `updateMany`, so each row is updated by id.
 * `instructorIds` is always the placement's full roster after the change.
 */
async function syncPlacementInstructorsToSyllabi({ courseId, curriculumId, instructorIds }) {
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
}

async function assignInstructors({ courseId, curriculumId, instructorIds, actor }) {
  if (actor?.role !== ROLES.PC && actor?.role !== ROLES.ADMIN) {
    throw new AppError("Only a Program Chair can assign instructors to a course.", 403);
  }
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

  // A Program Chair may only assign instructors within their program; admins
  // may repair any placement.
  const scope = await getUserProgramScope(actor);
  if (!mayRewritePlacement(placement, actor, scope)) {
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

  const currentInstructorIds = placement.instructors.map((instructor) => instructor.id);
  const currentSet = new Set(currentInstructorIds);
  const rosterInclude = {
    instructors: { select: { id: true, name: true, email: true } },
    curriculum: { select: { id: true, name: true } },
  };

  // The chair/admin roster editor replaces the full set; instructors cannot
  // add themselves or colleagues through this endpoint.
  const updatedPlacement = await prisma.curriculumCourse.update({
    where: { id: placement.id },
    data: {
      instructors: {
        set: instructorIds.map((id) => ({ id })),
      },
    },
    include: rosterInclude,
  });

  await syncPlacementInstructorsToSyllabi({ courseId, curriculumId, instructorIds });

  const addedInstructorIds = instructorIds.filter((id) => !currentSet.has(id));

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
