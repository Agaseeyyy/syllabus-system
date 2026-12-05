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

const PLACEMENT_SELECT = {
  select: {
    id: true,
    programId: true,
    courseId: true,
    yearLevel: true,
    semester: true,
    courseDescription: true,
    prerequisites: true,
    corequisites: true,
    program: { select: { id: true, name: true } },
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
    where: placementFilter ? { programCourses: { some: placementFilter } } : {},
    placement,
    include: { classes: CLASSES_SELECT, programCourses: placement },
  };
}

const COURSE_SELECT = (placement) => ({
  id: true,
  courseCode: true,
  title: true,
  units: true,
  classes: CLASSES_SELECT,
  programCourses: placement,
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
 *   string: `q`, `programId`, `mine`, `sort`, `page`, `pageSize`.
 */
async function attachSyllabusLocks(courses) {
  if (courses.length === 0) return courses;

  const locks = await prisma.syllabus.findMany({
    where: {
      courseId: { in: courses.map((course) => course.id) },
      status: { in: ["PENDING", "APPROVED"] },
    },
    select: { id: true, courseId: true, status: true },
    orderBy: { updatedAt: "desc" },
  });
  const byCourse = new Map();
  for (const lock of locks) {
    if (!byCourse.has(lock.courseId)) {
      byCourse.set(lock.courseId, { id: lock.id, status: lock.status });
    }
  }

  return courses.map((course) => ({
    ...course,
    syllabusLock: byCourse.get(course.id) ?? null,
  }));
}

async function findCourses({ actor, query = {} }) {
  // This page is the chair's program catalog: a course belongs to the program
  // through ProgramCourseCatalog, not through the current placement. A full
  // sync may delete the placement, but the course stays on this page.
  const programScope = await getUserProgramScope(actor);
  const { placement } = scopedCourseRead(programScope);
  const membershipFilter = placementScopeFilter(programScope);
  const catalogWhere = membershipFilter
    ? { programCatalog: { some: membershipFilter } }
    : {};

  const conditions = buildCourseFilters({
    q: query.q,
    programId: query.programId,
    // `mine` is a flag the caller resolves from its own session: only "1" asks
    // for the placements naming the actor, so no role rules live here.
    instructorId: query.mine === "1" ? actor.id : undefined,
  });
  const scope = conditions.length ? { AND: [catalogWhere, ...conditions] } : catalogWhere;
  const parsed = parseSort(query.sort);
  const orderBy = parsed ? { [parsed.column]: parsed.direction } : DEFAULT_ORDER_BY;
  const select = COURSE_SELECT(placement);

  if (query.page === undefined && query.pageSize === undefined) {
    const courses = await prisma.courses.findMany({ where: scope, select, orderBy });
    return attachSyllabusLocks(courses);
  }

  const { skip, limit } = clampPage(query);
  // The unassigned tile counts catalog courses with no placement in the
  // caller's programs, not merely no placement anywhere.
  const placementless = {
    AND: [
      catalogWhere,
      { programCourses: { none: membershipFilter ?? {} } },
    ].filter((condition) => Object.keys(condition).length > 0),
  };

  const [courses, total, unassigned] = await Promise.all([
    prisma.courses.findMany({ where: scope, select, orderBy, skip, take: limit }),
    prisma.courses.count({ where: scope }),
    prisma.courses.count({ where: placementless }),
  ]);

  return {
    courses: await attachSyllabusLocks(courses),
    total,
    page: Math.floor(skip / limit) + 1,
    pageSize: limit,
    stats: { unassigned },
  };
}

/**
 * The program catalog as scalars, for the drawer's course and prerequisite
 * pickers. A Program Chair sees their program's membership, which includes
 * courses whose placement was removed; admin and staff see the whole catalog.
 * The plan editors still enforce program scope on write.
 */
async function findCourseOptions({ actor }) {
  const scope = await getUserProgramScope(actor);
  const membershipFilter = placementScopeFilter(scope);

  return prisma.courses.findMany({
    where: membershipFilter
      ? { programCatalog: { some: membershipFilter } }
      : {},
    select: { id: true, courseCode: true, title: true, siasCourseCode: true },
    orderBy: { courseCode: "asc" },
  });
}

/**
 * The teacher's own view of the courses they teach. The program roster is
 * the only source of assignment. A placement carries its program's term, level,
 * prerequisites and roster, and a course is often seated in more than one
 * program, so the condition that picks the rows is applied a second time to the
 * placements nested in them — selecting rows alone would hand a teacher the
 * sibling programs' placements, including the other rosters' names.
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
      programCourses: { ...PLACEMENT_SELECT, where: namedByCaller },
    },
    where: { programCourses: { some: namedByCaller } },
  });

  return { courses };
}

function normalizeProgramEntries(entries) {
  if (!entries) return [];
  if (!Array.isArray(entries)) {
    throw new AppError("programEntries must be an array.", 400);
  }
  return entries.map((entry, index) => {
    if (!entry.programId) {
      throw new AppError(
        `programEntries[${index}].programId is required.`,
        400,
      );
    }
    if (!entry.semester) {
      throw new AppError(
        `programEntries[${index}].semester is required.`,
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
        `programEntries[${index}].yearLevel must include at least one value.`,
        400,
      );
    }
    return {
      programId: entry.programId,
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
 * A placement belongs to its program, so a Program Chair
 * or dean staff reaches only their own program's rows. An instructor's reach is
 * the rows naming them. Admins reach every row, which is what repairing a
 * program plan needs.
 */
function mayRewritePlacement(placement, actor, scope) {
  if (actor?.role === ROLES.ADMIN) return true;
  if (actor?.role === ROLES.INSTRUCTOR) {
    return placement.instructors.some((instructor) => instructor.id === actor.id);
  }
  if (scope.type === "all") return true; // dean staff are roleless and cross-program
  return scope.programIds.has(placement.programId);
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
  return scope.programIds.has(placement.programId);
}

function placementLabel(placement) {
  return placement.program?.name ?? "This placement";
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
 * An instructor joins a program plan only by naming themselves, so a row they
 * create has to carry their own link even when the payload forgot it — without
 * that, an instructor could seat a course in another program with no
 * teacher owning it. Submitted ids are kept and the actor's id is added, which
 * is the rule the create route already applies.
 */
function getPlacementInstructors(entry, actor) {
  const instructorIds = new Set(entry.instructorIds ?? []);
  if (actor?.role === ROLES.INSTRUCTOR && actor.id) instructorIds.add(actor.id);
  return [...instructorIds];
}

/**
 * Reject placing a course into a program plan the actor may not author. Checked
 * only for programs the course is not already in: a row that exists but is not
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
async function assertMayPlaceInNewPrograms({ actor, programIds }) {
  if (programIds.length === 0) return;
  if (actor?.role === ROLES.ADMIN || actor?.role === ROLES.INSTRUCTOR) return;

  const scope = await getUserProgramScope(actor);
  if (scope.type === "all") return; // dean staff place courses across programs
  if (scope.unscoped) {
    throw new AppError(
      "Your account is not assigned to a program. An administrator must set it first.",
      403,
    );
  }

  const uniqueIds = [...new Set(programIds)];
  const targetPrograms = await prisma.program.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true },
  });
  if (targetPrograms.length !== uniqueIds.length) {
    throw new AppError("One of the selected programs no longer exists.", 400);
  }

  const foreign = targetPrograms.filter((program) => !scope.programIds.has(program.id));
  if (foreign.length > 0) {
    throw new AppError(
      "You can only place a course in a program plan of your own program.",
      403,
    );
  }
}

async function createPlacement({ courseId, entry, actor }) {
  const instructorIds = getPlacementInstructors(entry, actor);
  return prisma.programCourse.create({
    data: {
      courseId,
      programId: entry.programId,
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

/**
 * "Create" is also the attach path: when the exact course already exists, add
 * the caller's program membership and placement instead of rejecting the
 * request. The course row, its units/classes, and other programs' placements
 * are never changed.
 */
async function attachExistingCourse({ course, programEntries, catalogOnly, actor }) {
  const notices = [];
  if (programEntries.length === 0) return notices;

  await prisma.programCourseCatalog.createMany({
    data: programEntries.map((entry) => ({
      programId: entry.programId,
      courseId: course.id,
    })),
    skipDuplicates: true,
  });

  if (catalogOnly) return notices;

  for (const entry of programEntries) {
    const existing = await prisma.programCourse.findUnique({
      where: {
        programId_courseId: {
          programId: entry.programId,
          courseId: course.id,
        },
      },
      select: { id: true },
    });
    if (existing) {
      notices.push(
        `${entry.programId} already has a placement for ${course.courseCode}; it was not changed.`,
      );
      continue;
    }
    await createPlacement({ courseId: course.id, entry, actor });
  }

  return notices;
}

async function createCourse(payload, actor) {
  const {
    courseCode,
    title,
    units,
    programEntries: rawEntries,
    classes,
    catalogOnly = false,
  } = payload;

  if (!courseCode || !title || units === undefined) {
    throw new AppError("courseCode, title, and units are required.", 400);
  }

  const trimmedCode = courseCode.trim();
  const trimmedTitle = title.trim();
  const programEntries = normalizeProgramEntries(rawEntries);

  await assertMayPlaceInNewPrograms({
    actor,
    programIds: programEntries.map((entry) => entry.programId),
  });

  // A code can belong to only one course. The exact code + title match is the
  // attach path: the existing course joins the caller's program. Any other
  // collision is rejected so manual creation cannot add a second code row.
  const existingByCode = await prisma.courses.findFirst({
    where: { courseCode: { equals: trimmedCode, mode: "insensitive" } },
    select: { id: true, courseCode: true, title: true },
  });

  if (existingByCode) {
    const sameTitle =
      String(existingByCode.title ?? "").trim().toLowerCase() ===
      trimmedTitle.toLowerCase();

    if (!sameTitle) {
      throw new AppError(
        `Course code "${trimmedCode}" is already used by "${existingByCode.title}". Use a different code.`,
        409,
      );
    }

    const notices = await attachExistingCourse({
      course: existingByCode,
      programEntries,
      catalogOnly,
      actor,
    });
    const courseRead = scopedCourseRead(await getUserProgramScope(actor));
    return {
      course: await prisma.courses.findUnique({
        where: { id: existingByCode.id },
        include: courseRead.include,
      }),
      attached: true,
      notices,
    };
  }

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

  if (!catalogOnly) {
    for (const entry of programEntries) {
      await createPlacement({ courseId: course.id, entry, actor });
    }
  }

  if (programEntries.length > 0) {
    await prisma.programCourseCatalog.createMany({
      data: programEntries.map((entry) => ({
        programId: entry.programId,
        courseId: course.id,
      })),
      skipDuplicates: true,
    });
  }

  const courseRead = scopedCourseRead(await getUserProgramScope(actor));

  return {
    course: await prisma.courses.findUnique({
      where: { id: course.id },
      include: courseRead.include,
    }),
    attached: false,
    notices: [],
  };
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
  const entries = normalizeProgramEntries(rawEntries);
  const scope = await getUserProgramScope(actor);

  const existingPlacements = await prisma.programCourse.findMany({
    where: { courseId },
    select: {
      id: true,
      programId: true,
      yearLevel: true,
      semester: true,
      courseDescription: true,
      prerequisites: true,
      corequisites: true,
      instructors: { select: { id: true } },
      program: { select: { id: true, name: true } },
    },
  });
  const existingByProgram = new Map(
    existingPlacements.map((placement) => [placement.programId, placement]),
  );

  await assertMayPlaceInNewPrograms({
    actor,
    programIds: entries
      .map((entry) => entry.programId)
      .filter((programId) => !existingByProgram.has(programId)),
  });

  // A submitted placement also enrolls the course in that program's catalog,
  // even if the placement is later removed.
  if (entries.length > 0) {
    await prisma.programCourseCatalog.createMany({
      data: entries.map((entry) => ({
        programId: entry.programId,
        courseId,
      })),
      skipDuplicates: true,
    });
  }

  const notices = [];
  const submittedProgramIds = new Set(
    entries.map((entry) => entry.programId),
  );
  const removable = [];

  for (const placement of existingPlacements) {
    if (submittedProgramIds.has(placement.programId)) continue;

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
    await prisma.programCourse.deleteMany({
      where: { id: { in: removable.map((placement) => placement.id) } },
    });
  }

  for (const entry of entries) {
    const placement = existingByProgram.get(entry.programId);

    if (!placement) {
      const instructorIds = getPlacementInstructors(entry, actor);
      await prisma.programCourse.create({
        data: {
          courseId,
          programId: entry.programId,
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
    await prisma.programCourse.update({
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
    programEntries: rawEntries,
    classes,
  } = data;

  if (data.courseCode !== undefined) {
    const nextCode = String(data.courseCode).trim();
    const codeChanged =
      nextCode.toLowerCase() !== String(existing.courseCode).trim().toLowerCase();

    if (codeChanged) {
      const conflict = await prisma.courses.findFirst({
        where: {
          id: { not: courseId },
          courseCode: { equals: nextCode, mode: "insensitive" },
        },
        select: { id: true, title: true },
      });

      if (conflict) {
        throw new AppError(
          `Course code "${nextCode}" is already used by "${conflict.title}". Choose a different code.`,
          409,
        );
      }
    }
  }

  const updatedPayload = {};

  for (const key of ["courseCode", "title", "units"]) {
    if (data[key] !== undefined) {
      if (key === "units") {
        updatedPayload[key] = Number(data[key]);
      } else if (key === "courseCode") {
        updatedPayload[key] = String(data[key]).trim();
      } else {
        updatedPayload[key] = data[key];
      }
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

  const lockedSyllabus = await prisma.syllabus.findFirst({
    where: { courseId, status: { in: ["PENDING", "APPROVED"] } },
    select: { id: true, status: true },
  });

  if (lockedSyllabus) {
    throw new AppError(
      "This course has a submitted or approved syllabus. It cannot be edited until that syllabus is revised or archived.",
      409,
    );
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

  const placements = await prisma.programCourse.findMany({
    where: { courseId },
    select: { id: true, programId: true },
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
      (placement) => !scope.programIds.has(placement.programId),
    );
    if (foreign.length > 0) {
      throw new AppError(
        "This course is also placed in another program plan. Only an administrator can remove it.",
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
async function syncPlacementInstructorsToSyllabi({ courseId, programId, instructorIds }) {
  const syncedSyllabi = await prisma.syllabus.findMany({
    where: {
      courseId,
      programId,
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

async function assignInstructors({ courseId, programId, instructorIds, actor }) {
  if (actor?.role !== ROLES.PC && actor?.role !== ROLES.ADMIN) {
    throw new AppError("Only a Program Chair can assign instructors to a course.", 403);
  }
  if (!programId) {
    throw new AppError("programId is required.", 400);
  }
  if (!Array.isArray(instructorIds)) {
    throw new AppError("instructorIds must be an array.", 400);
  }

  const placement = await prisma.programCourse.findUnique({
    where: {
      programId_courseId: { programId, courseId },
    },
    select: {
      id: true,
      programId: true,
      semester: true,
      instructors: { select: { id: true } },
      course: { select: { courseCode: true, title: true } },
      program: { select: { id: true, name: true } },
    },
  });

  if (!placement) {
    throw new AppError(
      "This course is not part of the specified program plan.",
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
    program: { select: { id: true, name: true } },
  };

  // The chair/admin roster editor replaces the full set; instructors cannot
  // add themselves or colleagues through this endpoint.
  const updatedPlacement = await prisma.programCourse.update({
    where: { id: placement.id },
    data: {
      instructors: {
        set: instructorIds.map((id) => ({ id })),
      },
    },
    include: rosterInclude,
  });

  await syncPlacementInstructorsToSyllabi({ courseId, programId, instructorIds });

  const addedInstructorIds = instructorIds.filter((id) => !currentSet.has(id));

  return {
    placement: updatedPlacement,
    addedInstructorIds,
    courseCode: placement.course.courseCode,
    courseTitle: placement.course.title,
    programName: placement.program.name,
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
