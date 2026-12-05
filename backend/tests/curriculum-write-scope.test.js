"use strict";

// Program scope on the program-plan and course endpoints. Run:
// node --test tests/curriculum-write-scope.test.js
//
// The plan is the program itself: there is only one per program. A Program
// Chair may rewrite only their own program's plan. Rewriting a course's
// placements is authoritative only for rows the caller owns: another program's
// placement of the same course survives, and so do the instructor links of a
// placement whose payload says nothing about assignments.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));
const { ROLES } = require(path.resolve(__dirname, "..", "src", "shared", "constants", "roles"));

const BSIT = "program-bsit";
const BSCS = "program-bscs";

const CHAIR = { id: "pc-bsit", role: ROLES.PC };
const ADMIN = { id: "admin-1", role: ROLES.ADMIN };
const TEACHER = { id: "teacher-1", role: ROLES.INSTRUCTOR };
const OUTSIDER = { id: "teacher-9", role: ROLES.INSTRUCTOR };

const COURSES_SERVICE = ["src", "modules", "courses", "courses.service.js"];
const PROGRAM_PLAN_SERVICE = ["src", "modules", "courses", "program-plan.service.js"];

function sharedCoursePlacements() {
  return [
    {
      id: "placement-bsit",
      programId: BSIT,
      courseId: "course-1",
      yearLevel: [2],
      semester: "1st Semester",
      courseDescription: null,
      prerequisites: null,
      corequisites: null,
      course: { courseCode: "CS101", title: "Intro" },
      program: { id: BSIT, name: "BSIT 2024" },
      instructors: [{ id: TEACHER.id }],
    },
    {
      id: "placement-bscs",
      programId: BSCS,
      courseId: "course-1",
      yearLevel: [2],
      semester: "1st Semester",
      courseDescription: null,
      prerequisites: null,
      corequisites: null,
      course: { courseCode: "CS101", title: "Intro" },
      program: { id: BSCS, name: "BSCS 2024" },
      instructors: [{ id: OUTSIDER.id }],
    },
  ];
}

function makeStub({
  userPrograms = new Map([[CHAIR.id, BSIT]]),
  programs = new Map([
    [BSIT, { id: BSIT, name: "BSIT 2024" }],
    [BSCS, { id: BSCS, name: "BSCS 2024" }],
  ]),
  placements = sharedCoursePlacements(),
  teachers = new Map([
    [TEACHER.id, ROLES.INSTRUCTOR],
    [OUTSIDER.id, ROLES.INSTRUCTOR],
    ["teacher-2", ROLES.INSTRUCTOR],
    ["pc-other", ROLES.PC],
    ["admin-2", ROLES.ADMIN],
    ["staff-dean", ROLES.STAFF],
  ]),
} = {}) {
  const calls = {
    programUpdates: [],
    placementDeletes: [],
    placementCreates: [],
    placementUpdates: [],
    courseListQueries: [],
    catalogCreates: [],
    courseDeletes: [],
    courseUpdates: [],
    syllabusUpdates: [],
    userRoleLookups: [],
  };

  const prisma = {
    user: {
      findUnique: async ({ where }) => ({ programId: userPrograms.get(where.id) ?? null }),
      findMany: async ({ where }) => {
        calls.userRoleLookups.push(where);
        const requested = where?.id?.in ?? [];
        return requested
          .filter((id) => teachers.has(id))
          .filter(
            (id) => where?.role?.in === undefined || where.role.in.includes(teachers.get(id)),
          )
          .map((id) => ({ id }));
      },
    },
    program: {
      findUnique: async ({ where }) => programs.get(where.id) ?? null,
      findFirst: async ({ where }) =>
        [...programs.values()].find(
          (program) =>
            program.id === where?.id &&
            (where?.id?.in === undefined ||
              (Array.isArray(where.id.in) ? where.id.in : [where.id.in]).includes(program.id)),
        ) ?? null,
      findMany: async (args) => {
        const requested = args?.where?.id?.in;
        return requested
          ? [...programs.values()].filter((program) => requested.includes(program.id))
          : [...programs.values()];
      },
    },
    programCourseCatalog: {
      createMany: async ({ data }) => {
        calls.catalogCreates.push(...data);
        return { count: data.length };
      },
    },
    programCourse: {
      findMany: async ({ where } = {}) => {
        if (!where) return placements;
        return placements.filter(
          (placement) =>
            (!where.courseId || where.courseId === placement.courseId) &&
            (!where.programId || where.programId === placement.programId),
        );
      },
      findUnique: async ({ where }) => {
        const { programId, courseId } = where?.programId_courseId ?? {};
        return (
          placements.find(
            (placement) => placement.programId === programId && placement.courseId === courseId,
          ) ?? null
        );
      },
      findFirst: async ({ where } = {}) =>
        placements.find(
          (placement) =>
            (!where?.courseId || where.courseId === placement.courseId) &&
            (!where?.programId || where.programId === placement.programId),
        ) ?? null,
      count: async ({ where } = {}) =>
        placements.filter((placement) => placement.programId === where?.programId).length,
      createMany: async ({ data }) => {
        calls.placementCreates.push(...data);
        return { count: data.length };
      },
      deleteMany: async (args) => {
        calls.placementDeletes.push(args.where);
        return { count: 0 };
      },
      create: async ({ data }) => {
        calls.placementCreates.push(data);
        return { id: "placement-new", ...data };
      },
      update: async (args) => {
        calls.placementUpdates.push(args);
        const placement = placements.find((row) => row.id === args.where.id);
        if (placement) Object.assign(placement, args.data);
        return { id: args.where.id };
      },
    },
    courses: {
      findUnique: async () => ({
        id: "course-1",
        courseCode: "CS101",
        title: "Intro",
        units: 3,
        classes: [{ type: "LECTURE", hours: 3 }],
      }),
      findFirst: async () => null,
      findMany: async (args) => {
        calls.courseListQueries.push(args ?? {});
        return [];
      },
      count: async () => 0,
      create: async ({ data }) => ({ id: "course-new", ...data }),
      update: async (args) => {
        calls.courseUpdates.push(args);
        return { id: args.where.id };
      },
      delete: async (args) => {
        calls.courseDeletes.push(args.where.id);
        return { id: args.where.id };
      },
    },
    syllabus: {
      findMany: async () => [{ id: "syllabus-1" }],
      findUnique: async () => null,
      update: async (args) => {
        calls.syllabusUpdates.push(args);
        return { id: args.where.id };
      },
    },
    $transaction: async (fn) => fn(prisma),
  };

  return { prisma, calls };
}

function withStub(stub, fn) {
  const original = dbModule.prisma;
  dbModule.prisma = stub.prisma;
  return Promise.resolve(fn()).finally(() => {
    dbModule.prisma = original;
  });
}

function fresh(relativeParts) {
  const target = path.resolve(__dirname, "..", ...relativeParts);
  delete require.cache[require.resolve(target)];
  delete require.cache[
    require.resolve(path.resolve(__dirname, "..", "src", "shared", "lib", "program-scope.js"))
  ];
  return require(target);
}

async function rejectedWith(promise, message, status) {
  await assert.rejects(promise, (error) => {
    assert.equal(error.message, message);
    assert.equal(error.status, status);
    return true;
  });
}

// --- one plan per program ------------------------------------------------------

async function savePlan(stub, actor, courses) {
  const service = fresh(PROGRAM_PLAN_SERVICE);
  return service.updateProgramPlan(BSIT, { courses }, actor);
}

test("a chair may rewrite their own program's plan", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await savePlan(stub, CHAIR, [
      { courseId: "c-1", yearLevel: [2], semester: "1st Semester" },
    ]);
    assert.equal(stub.calls.placementDeletes.length, 1);
    assert.equal(stub.calls.placementCreates.length, 1);
    assert.equal(stub.calls.placementCreates[0].programId, BSIT);
  });
});

test("a chair may not rewrite another program's plan", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(PROGRAM_PLAN_SERVICE);
    await rejectedWith(
      service.updateProgramPlan(
        BSCS,
        { courses: [{ courseId: "c-1", yearLevel: [1], semester: "1st Semester" }] },
        CHAIR,
      ),
      "You can only manage records in your own program.",
      403,
    );
    assert.equal(stub.calls.placementDeletes.length, 0);
  });
});

test("an unassigned chair is told to get a program", async () => {
  const stub = makeStub({ userPrograms: new Map() });

  await withStub(stub, async () => {
    await rejectedWith(
      savePlan(stub, CHAIR, []),
      "Your account is not assigned to a program. An administrator must set it first.",
      403,
    );
  });
});

test("an admin may rewrite any program's plan", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(PROGRAM_PLAN_SERVICE);
    await service.updateProgramPlan(
      BSCS,
      { courses: [{ courseId: "c-1", yearLevel: [1], semester: "1st Semester" }] },
      ADMIN,
    );
    assert.equal(stub.calls.placementCreates[0].programId, BSCS);
  });
});

test("an instructor is program-unscoped, like the other cross-program roles", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await savePlan(stub, TEACHER, []);
    assert.equal(stub.calls.placementDeletes.length, 1);
  });
});

// --- course placement writes ---------------------------------------------------

function entry(programId, instructorIds) {
  return {
    programId,
    yearLevel: [2],
    semester: "1st Semester",
    ...(instructorIds === undefined ? {} : { instructorIds }),
  };
}

async function saveEntries(stub, { actor, programEntries }) {
  const service = fresh(COURSES_SERVICE);
  return service.updateCourse({
    courseId: "course-1",
    data: { programEntries },
    actor,
  });
}

test("a chair editing a shared course leaves the other program's placement alone", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await saveEntries(stub, {
      actor: CHAIR,
      programEntries: [entry(BSIT), entry(BSCS)],
    });

    assert.deepEqual(
      stub.calls.placementUpdates.map((call) => call.where.id),
      ["placement-bsit"],
    );
    assert.equal(stub.calls.placementDeletes.length, 0);
  });
});

test("an admin submitting only their own placement removes the rest", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await saveEntries(stub, { actor: ADMIN, programEntries: [entry(BSIT)] });
    assert.deepEqual(stub.calls.placementDeletes, [{ id: { in: ["placement-bscs"] } }]);
  });
});

test("an instructor rewrites only the placements naming them", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await saveEntries(stub, {
      actor: TEACHER,
      programEntries: [entry(BSIT), entry(BSCS)],
    });

    assert.deepEqual(
      stub.calls.placementUpdates.map((call) => call.where.id),
      ["placement-bsit"],
    );
    assert.equal(stub.calls.placementDeletes.length, 0);
  });
});

test("an instructor's new placement links them even when the payload forgets it", async () => {
  const stub = makeStub({ placements: [sharedCoursePlacements()[0]] });

  await withStub(stub, async () => {
    await saveEntries(stub, {
      actor: TEACHER,
      programEntries: [entry(BSIT), entry(BSCS)],
    });

    const created = stub.calls.placementCreates[0];
    assert.equal(created.programId, BSCS);
    assert.deepEqual(created.instructors, { connect: [{ id: TEACHER.id }] });
  });
});

test("omitting instructorIds keeps the links the row already had", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await saveEntries(stub, { actor: CHAIR, programEntries: [entry(BSIT)] });
    assert.equal(stub.calls.placementUpdates[0].data.instructors, undefined);
  });
});

test("an explicit empty instructorIds clears the links", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await saveEntries(stub, {
      actor: CHAIR,
      programEntries: [entry(BSIT, [])],
    });
    assert.deepEqual(stub.calls.placementUpdates[0].data.instructors, { set: [] });
  });
});

test("an explicit instructorIds replaces the links", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await saveEntries(stub, {
      actor: CHAIR,
      programEntries: [entry(BSIT, ["teacher-2"])],
    });
    assert.deepEqual(stub.calls.placementUpdates[0].data.instructors, {
      set: [{ id: "teacher-2" }],
    });
  });
});

test("creating an existing code and title attaches it to the chair's program", async () => {
  const existing = {
    id: "course-existing",
    courseCode: "TEST1",
    title: "Test Course",
    units: 3,
    classes: [{ type: "LECTURE", hours: 3 }],
  };
  const stub = makeStub();
  stub.prisma.courses.findFirst = async () => existing;
  stub.prisma.courses.findUnique = async () => existing;

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    const result = await service.createCourse(
      {
        courseCode: "TEST1",
        title: "Test Course",
        units: 3,
        programEntries: [entry(BSIT)],
      },
      CHAIR,
    );

    assert.equal(result.attached, true);
    assert.equal(result.course.id, "course-existing");
    assert.deepEqual(stub.calls.catalogCreates, [
      { programId: BSIT, courseId: "course-existing" },
    ]);
    assert.equal(stub.calls.placementCreates.length, 1);
    assert.equal(stub.calls.placementCreates[0].programId, BSIT);
  });
});

test("attaching an already placed course does not duplicate the placement", async () => {
  const existing = {
    id: "course-existing",
    programId: BSIT,
    courseId: "course-existing",
    yearLevel: [2],
    semester: "1st Semester",
    courseDescription: null,
    prerequisites: null,
    corequisites: null,
    course: { courseCode: "TEST1", title: "Test Course" },
    program: { id: BSIT, name: "BSIT 2024" },
    instructors: [],
  };
  const stub = makeStub({ placements: [existing] });
  stub.prisma.courses.findFirst = async () => ({
    id: "course-existing",
    courseCode: "TEST1",
    title: "Test Course",
  });
  stub.prisma.courses.findUnique = async () => existing;

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    const result = await service.createCourse(
      {
        courseCode: "TEST1",
        title: "Test Course",
        units: 3,
        programEntries: [entry(BSIT)],
      },
      CHAIR,
    );

    assert.equal(result.attached, true);
    assert.equal(stub.calls.placementCreates.length, 0);
    assert.match(result.notices.join(" "), /already has a placement/);
  });
});

test("a catalog-only attach adds membership without a placement", async () => {
  const existing = {
    id: "course-existing",
    courseCode: "TEST1",
    title: "Test Course",
    units: 3,
    classes: [],
  };
  const stub = makeStub();
  stub.prisma.courses.findFirst = async () => existing;
  stub.prisma.courses.findUnique = async () => existing;

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    const result = await service.createCourse(
      {
        courseCode: "TEST1",
        title: "Test Course",
        units: 3,
        catalogOnly: true,
        programEntries: [entry(BSIT)],
      },
      CHAIR,
    );

    assert.equal(result.attached, true);
    assert.equal(stub.calls.placementCreates.length, 0);
    assert.deepEqual(stub.calls.catalogCreates, [
      { programId: BSIT, courseId: "course-existing" },
    ]);
  });
});

test("a manual roster set by programId replaces the roster and syncs syllabi", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.assignInstructors({
      courseId: "course-1",
      programId: BSIT,
      instructorIds: [TEACHER.id],
      actor: CHAIR,
    });

    assert.deepEqual(stub.calls.placementUpdates[0].data.instructors, {
      set: [{ id: TEACHER.id }],
    });
    assert.deepEqual(stub.calls.syllabusUpdates[0].data.instructors, {
      set: [{ id: TEACHER.id }],
    });
  });
});

test("an instructor cannot assign instructors", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await rejectedWith(
      service.assignInstructors({
        courseId: "course-1",
        programId: BSIT,
        instructorIds: [TEACHER.id],
        actor: TEACHER,
      }),
      "Only a Program Chair can assign instructors to a course.",
      403,
    );
    assert.equal(stub.calls.syllabusUpdates.length, 0);
  });
});

// --- course list/read scope ----------------------------------------------------

async function firstCourseListQuery(actor) {
  const stub = makeStub();
  return withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.findCourses({ actor });
    return stub.calls.courseListQueries[0];
  });
}

test("a chair's course list carries only their program's catalog", async () => {
  const query = await firstCourseListQuery(CHAIR);
  const inOwnProgram = { programId: { in: [BSIT] } };

  assert.deepEqual(query.where, { programCatalog: { some: inOwnProgram } });
  assert.deepEqual(query.select.programCourses.where, inOwnProgram);
});

test("an admin's course list carries no program filter", async () => {
  const query = await firstCourseListQuery(ADMIN);
  assert.deepEqual(query.where, {});
  assert.equal(query.select.programCourses.where, undefined);
});

async function firstLookupQuery(instructorId) {
  const stub = makeStub();
  return withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.findCoursesAsLookup({ instructorId });
    return stub.calls.courseListQueries[0];
  });
}

test("a teacher's lookup carries only the placements naming them", async () => {
  const query = await firstLookupQuery(TEACHER.id);
  const namingTeacher = { instructors: { some: { id: TEACHER.id } } };

  assert.deepEqual(query.where, { programCourses: { some: namingTeacher } });
  assert.deepEqual(query.select.programCourses.where, namingTeacher);
  assert.ok(query.select.programCourses.select.instructors);
});

// --- delete and ownership ------------------------------------------------------

test("a chair may delete a course only their own program seated", async () => {
  const stub = makeStub({ placements: [sharedCoursePlacements()[0]] });

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.deleteCourse({ courseId: "course-1", actor: CHAIR });
    assert.deepEqual(stub.calls.courseDeletes, ["course-1"]);
  });
});

test("a chair may not delete a course another program also seated", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await rejectedWith(
      service.deleteCourse({ courseId: "course-1", actor: CHAIR }),
      "This course is also placed in another program plan. Only an administrator can remove it.",
      403,
    );
    assert.equal(stub.calls.courseDeletes.length, 0);
  });
});

test("a placement-only save does not mark the course manual", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await saveEntries(stub, { actor: CHAIR, programEntries: [entry(BSIT)] });
    assert.equal(stub.calls.courseUpdates.length, 1);
    assert.equal("manualOverride" in stub.calls.courseUpdates[0].data, false);
  });
});

test("manual create rejects an existing code with a different title", async () => {
  const existing = {
    id: "course-existing",
    courseCode: "TEST1",
    title: "Test Course",
    units: 3,
  };
  const stub = makeStub();
  stub.prisma.courses.findFirst = async () => existing;

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await rejectedWith(
      service.createCourse(
        { courseCode: "TEST1", title: "Another Course", units: 3 },
        CHAIR,
      ),
      'Course code "TEST1" is already used by "Test Course". Use a different code.',
      409,
    );
  });
});

test("manual update rejects changing a course code to an existing code", async () => {
  const stub = makeStub();
  stub.prisma.courses.findFirst = async () => ({
    id: "course-2",
    title: "Other Course",
  });

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await rejectedWith(
      service.updateCourse({
        courseId: "course-1",
        data: { courseCode: "CS102" },
        actor: CHAIR,
      }),
      'Course code "CS102" is already used by "Other Course". Choose a different code.',
      409,
    );
    assert.equal(stub.calls.courseUpdates.length, 0);
  });
});

test("manual metadata update freezes submitted syllabi before changing the course", async () => {
  const stub = makeStub();
  stub.prisma.syllabus.findMany = async () => [
    {
      id: "syllabus-1",
      status: "PENDING",
      academicYear: "2026-2027",
      semester: "1st Semester",
    },
  ];
  stub.prisma.syllabus.findUnique = async () => ({
    id: "syllabus-1",
    contents: { courseTitle: "", courseCode: "", creditUnits: "" },
    academicYear: "2026-2027",
    semester: "1st Semester",
    yearLevel: 2,
    courseId: "course-1",
    programId: BSIT,
    courses: { title: "Intro", courseCode: "CS101", units: 3 },
    program: { name: "BSIT 2024" },
    template: {
      structure: {
        variables: [
          { name: "courseTitle", binding: "course_title" },
          { name: "courseCode", binding: "course_code" },
          { name: "creditUnits", binding: "credit_units" },
        ],
      },
    },
  });

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    const result = await service.updateCourse({
      courseId: "course-1",
      data: { title: "Updated Intro" },
      actor: CHAIR,
    });

    assert.equal(result.protectedSyllabi.length, 1);
    assert.deepEqual(stub.calls.syllabusUpdates[0].data.contents, {
      courseTitle: "Intro",
      courseCode: "CS101",
      creditUnits: "3",
    });
    assert.equal(stub.calls.courseUpdates[0].data.title, "Updated Intro");
  });
});
